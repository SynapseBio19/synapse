# SPDX-License-Identifier: AGPL-3.0-or-later
"""The BLAST module bridge (analysis worker): the terminal's BLAST menu, NCBI remote searches only.

A search is submitted with `blast_submit`, asked for its status with `blast_status` (one request per call) and
collected with `blast_collect`; the page's job loop (web/src/app/state/blast.svelte.ts) does all the waiting in
JavaScript, so Python never sleeps here: every `NCBIBlastClient` is built with `min_request_interval=0` and the
collection with `max_wait=0`, which makes the engine's own polling loop return or raise at once. Requests go through
the installed transport (net_transport.py) to the relay, which keeps NCBI's limits; a relay answer 429 with
`Retry-After` becomes `{"retry_after": seconds}`. Local BLAST+ and the database manager are terminal only.

The jobs of the session (`session.blast_jobs`) are saved with the session (`session_state()["blast_jobs"]`) and
restored with it. A job holds what is needed to collect its result again after a reload: the program, database and
parameters, the query's name and SHA-256 and where the query came from (`source`); the query sequence is rebuilt from
that source when its SHA-256 still matches, and otherwise the engine recovers it from NCBI's XML.

Inventory: docs/superpowers/plans/2026-12-03-web-04-inventory.md, section BLAST.
"""

from __future__ import annotations

import hashlib
import math
import re
import urllib.error
from dataclasses import asdict
from datetime import datetime
from typing import Any, Optional

from analyses._blast.display import evidence_score_text, hit_texts, hsp_line
from analyses._blast.config import DATABASES, NCBI_BLAST_URL, NCBI_MIN_POLL_INTERVAL_SECONDS, PROGRAMS
from analyses._blast.info import NO_HITS_AVAILABLE
from analyses._blast.models import BlastAnalysisError, BlastParameters, BlastQuery, BlastRun
from analyses._blast.ncbi import STATUS_RETRIES, _is_transient_ncbi_error, status_ended_message
from analyses.blast import (
    BLAST_LIMITATION, COMPARE_NEEDS_SECOND_RUN, INFERRED_TAXONOMY_NOTE, INFERRED_TAXONOMY_QUALIFIER, NO_HITS_NOTE,
    NO_TAXONOMY_NOTE, REMOTE_CONFIRM_QUESTION, REMOTE_PRIVACY_NOTICE, RESUME_NOTICE, RESUME_QUESTION,
    NCBIBlastClient, _evalue_text, _utc_now, alignment_text, build_evidence_profile, build_orf_query, build_query,
    check_program_query_type, compare_blast_runs, hit_to_dict, infer_sequence_type, programs_for_query_type,
    rank_hits, run_self_test_checks, taxonomy_overview, taxonomy_source,
)
from core import api
from core.models import AnalysisResult
from core.report import to_jsonable

from . import net_transport
from . import session as _session
from .dispatch import register
from .modules_rna import _reshape
from .views import result_view

NO_RELAY = "NCBI BLAST is not available in this web app yet: no relay is configured."
NO_CONSENT = "Nothing was sent. The query must be confirmed first. " + REMOTE_PRIVACY_NOTICE
NO_RESUME_CONSENT = "Nothing was sent. Contacting NCBI for the request must be confirmed first."
BAD_RID = "A request ID may contain only letters, digits, hyphens and underscores."
NO_RESULT = "No BLAST result with id {id}."
UNKNOWN_RID = "This session has no BLAST search with request ID {rid}. Nothing was sent."
STATES = ("WAITING", "DONE", "ERROR", "STOPPED")
DEFAULT_RETRY_AFTER = 60
# How many ranked hits and profile entries the view carries before the page reads the rest with `page`.
SHOWN = 20
PARAMETER_KEYS = ("evalue", "max_target_seqs", "word_size")
EXPORT_FORMATS = ("json", "csv", "txt")

# What the page's job loop may need again: the query and parameters of a submission, by RID, while the worker lives.
_submitted: dict[str, dict[str, Any]] = {}
# The run before the current one, for "Compare BLAST Runs" (the terminal's `comparison_run`).
_runs: dict[str, Any] = {}


def _forget() -> None:
    _submitted.clear()
    _runs.clear()


_session.RESET_HOOKS.append(_forget)


def _stamp() -> str:
    return datetime.now().strftime("%Y%m%d_%H%M%S")


def _relay_configured() -> bool:
    return net_transport.endpoint_for(NCBI_BLAST_URL) is not None


def _require_relay() -> None:
    if not _relay_configured():
        raise ValueError(NO_RELAY)


def _clean_rid(rid: Any) -> str:
    text = str(rid).strip() if isinstance(rid, str) else ""
    if not text:
        raise ValueError("A request ID is required to resume a search.")
    if not re.fullmatch(r"[A-Za-z0-9_-]+", text):
        raise ValueError(BAD_RID)
    return text


def _known_rid(rid: Any) -> str:
    """A request ID the session knows (submitted or resumed with consent here, or restored): only those are sent."""
    text = _clean_rid(rid)
    if _job_of(text) is None:
        raise ValueError(UNKNOWN_RID.format(rid=text))
    return text


def _retry_after(error: BaseException) -> Optional[int]:
    """The seconds a relay asks to wait (answer 429 with `Retry-After`), else None."""
    cause = error.__cause__
    if not isinstance(cause, urllib.error.HTTPError) or cause.code != 429:
        return None
    try:
        seconds = math.ceil(float(str(cause.headers.get("Retry-After", "")).strip()))
    except (TypeError, ValueError):
        return DEFAULT_RETRY_AFTER
    return max(1, seconds)


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------------------------------------------
# The query of a search
# ---------------------------------------------------------------------------------------------------------------

def _whole(value: Any, name: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValueError(f"{name} must be a whole number.")
    return value


def _query_of(source: Any) -> BlastQuery:
    """The BLAST query the terminal builds for "Selected Synapse Sequence": the selected ORF, or a record."""
    if not isinstance(source, dict) or len(source) != 1:
        raise ValueError('source must be {"record": index} or {"selected_orf": true}.')
    try:
        if source.get("selected_orf") is True:
            _session._require_record()
            context = _session.session.pipeline.context
            if context.selected_orf is None:
                raise ValueError("No ORF is selected.")
            return build_orf_query(context.selected_orf, sequence_name=context.header, parent_sequence=context.sequence)
        if "record" in source:
            index = _whole(source["record"], "record")
            if not 0 <= index < len(_session.session.records):
                raise ValueError(f"No record with index {index}.")
            record = _session.session.records[index]
            sequence_type = infer_sequence_type(record.sequence, record.declared_type)
            return build_query(record.sequence, name=record.description or record.identifier,
                               sequence_type=sequence_type, source="Selected Synapse Sequence")
    except BlastAnalysisError as exc:
        raise ValueError(str(exc)) from exc
    raise ValueError('source must be {"record": index} or {"selected_orf": true}.')


def _parameters_of(program: Any, database: Any, parameters: Any) -> BlastParameters:
    """The engine's parameters (`BlastParameters.normalized`), from the few the page offers for a remote search."""
    given = {} if parameters is None else parameters
    if not isinstance(given, dict) or not set(given) <= set(PARAMETER_KEYS):
        raise ValueError(f"parameters may contain only: {', '.join(PARAMETER_KEYS)}.")
    defaults = BlastParameters()
    evalue = given.get("evalue", defaults.evalue)
    if isinstance(evalue, bool) or not isinstance(evalue, (int, float)):
        raise ValueError("E-value must be a number.")
    max_hits = _whole(given.get("max_target_seqs", defaults.max_target_seqs), "max_target_seqs")
    word_size = given.get("word_size", defaults.word_size)
    if word_size is not None:
        if _whole(word_size, "word_size") < 1:
            raise ValueError("Word size must be at least 1.")
    if not isinstance(program, str) or not isinstance(database, str):
        raise ValueError("program and database must be text.")
    try:
        return BlastParameters(program=program, database=database, evalue=float(evalue), max_target_seqs=max_hits,
                               word_size=word_size).normalized()
    except BlastAnalysisError as exc:
        raise ValueError(str(exc)) from exc


def _parameter_record(parameters: BlastParameters) -> dict:
    return {"evalue": parameters.evalue, "max_target_seqs": parameters.max_target_seqs,
            "word_size": parameters.word_size}


@register("blast_options")
def blast_options() -> dict:
    """The engine's tables for the search form, the fixed phrases of its screens and whether a relay is configured.

    `programs` and `remote_databases` are the engine's `PROGRAMS` and `DATABASES` (remote databases only; the local
    catalog is terminal only); `defaults` are the fields of `BlastParameters()`; `status_retries` and
    `poll_interval` are the engine's `STATUS_RETRIES` and `NCBI_MIN_POLL_INTERVAL_SECONDS`, which the page's job loop
    keeps; `texts` are the phrases the terminal prints (info.py)."""
    defaults = BlastParameters()
    return {
        "programs": [{"name": name, **info} for name, info in PROGRAMS.items()],
        "remote_databases": [{"name": name, **info} for name, info in DATABASES.items()],
        "defaults": {key: getattr(defaults, key) for key in PARAMETER_KEYS},
        "relay_configured": _relay_configured(),
        "status_retries": STATUS_RETRIES,
        "poll_interval": NCBI_MIN_POLL_INTERVAL_SECONDS,
        "texts": {
            "privacy_notice": REMOTE_PRIVACY_NOTICE, "confirm_question": REMOTE_CONFIRM_QUESTION,
            "resume_notice": RESUME_NOTICE, "resume_question": RESUME_QUESTION, "limitation": BLAST_LIMITATION,
            "no_hits": NO_HITS_NOTE, "compare_needs_second_run": COMPARE_NEEDS_SECOND_RUN,
            "no_taxonomy": NO_TAXONOMY_NOTE, "inferred_qualifier": INFERRED_TAXONOMY_QUALIFIER,
            "inferred_taxonomy": INFERRED_TAXONOMY_NOTE, "no_relay": NO_RELAY, "no_hits_available": NO_HITS_AVAILABLE,
        },
    }


@register("blast_query")
def blast_query(source: dict) -> dict:
    """The query a search would send for `source` (its name, type, length and SHA-256) and the programs that accept
    it (`programs_for_query_type`), so the page offers only those. Nothing is sent."""
    query = _query_of(source)
    return {
        "name": query.name, "sequence_type": query.sequence_type, "length": query.length, "source": query.source,
        "sha256": _sha256(query.sequence), "notes": list(query.notes),
        "compatible_programs": programs_for_query_type(query.sequence_type),
    }


# ---------------------------------------------------------------------------------------------------------------
# The search: submit, status, collect
# ---------------------------------------------------------------------------------------------------------------

def _client(parameters: Optional[BlastParameters] = None) -> NCBIBlastClient:
    """A client that never waits: its own request throttle is off (the relay keeps NCBI's limits)."""
    if parameters is None:
        return NCBIBlastClient(min_request_interval=0)
    return NCBIBlastClient(tool=parameters.tool, email=parameters.email, min_request_interval=0)


def _job_of(rid: str) -> Optional[dict]:
    return next((job for job in _session.session.blast_jobs if job["rid"] == rid), None)


def _add_job(job: dict) -> None:
    jobs = [item for item in _session.session.blast_jobs if item["rid"] != job["rid"]]
    jobs.append(job)
    _session.session.blast_jobs = jobs


@register("blast_submit")
def blast_submit(source: dict, program: str, database: str, parameters: Optional[dict] = None,
                 consent: bool = False) -> dict:
    """Submit one search to NCBI through the relay (one request) and keep it as a job.

    Returns `{"rid", "rtoe", "submitted_at", "query_name", "query_sha256"}`, or `{"retry_after": seconds}` when the
    relay asks to wait (the search was not submitted). Nothing is sent without `consent=True`, and without a relay."""
    query = _query_of(source)
    normalized = _parameters_of(program, database, parameters)
    try:
        check_program_query_type(normalized.program, query)
    except BlastAnalysisError as exc:
        raise ValueError(str(exc)) from exc
    _require_relay()
    if consent is not True:
        raise ValueError(NO_CONSENT)
    submitted_at = _utc_now()
    try:
        rid, rtoe, _response = _client(normalized).submit(query, normalized)
    except BlastAnalysisError as exc:
        wait = _retry_after(exc)
        if wait is not None:
            return {"retry_after": wait}
        raise ValueError(str(exc)) from exc
    rtoe_seconds = None if rtoe is None else int(rtoe)
    sha = _sha256(query.sequence)
    _submitted[rid] = {"query": query, "parameters": normalized, "submitted_at": submitted_at}
    _add_job({
        "rid": rid, "program": normalized.program, "database": normalized.database, "query_name": query.name,
        "query_sha256": sha, "submitted_at": submitted_at, "rtoe": rtoe_seconds, "state": "WAITING",
        "next_check_at": None, "message": "", "parameters": _parameter_record(normalized), "source": dict(source),
    })
    return {"rid": rid, "rtoe": rtoe_seconds, "submitted_at": submitted_at, "query_name": query.name,
            "query_sha256": sha}


@register("blast_status")
def blast_status(rid: str) -> dict:
    """One status request for `rid` (never a wait): `{"status": "WAITING" | "READY" | "FAILED" | "UNKNOWN"}` (FAILED
    and UNKNOWN with the engine's `message`), `{"retry_after": seconds}` when the relay asks to wait, or
    `{"transient_error": message}` for a connection error, a timeout or an answer 429/5xx, which the loop may retry
    up to `status_retries` times in a row."""
    _require_relay()
    rid = _known_rid(rid)
    try:
        status, _response = _client().status(rid)
    except BlastAnalysisError as exc:
        wait = _retry_after(exc)
        if wait is not None:
            return {"retry_after": wait}
        if _is_transient_ncbi_error(exc):
            return {"transient_error": str(exc)}
        raise ValueError(str(exc)) from exc
    if status in ("FAILED", "UNKNOWN"):
        return {"status": status, "message": status_ended_message(rid, status)}
    return {"status": status}


def _recovered(rid: str, job: Optional[dict]) -> tuple[Optional[BlastQuery], Optional[BlastParameters], Optional[str]]:
    """The query, parameters and submission time to hand to `resume`: the worker's own record of the submission, else
    what a job says (a reload), else nothing (the engine then reads them from the XML)."""
    held = _submitted.get(rid)
    if held is not None:
        return held["query"], held["parameters"], held["submitted_at"]
    if not isinstance(job, dict):
        return None, None, None
    submitted_at = job.get("submitted_at") if isinstance(job.get("submitted_at"), str) else None
    parameters = None
    try:
        given = job.get("parameters") or {}
        parameters = _parameters_of(job.get("program"), job.get("database"), given)
    except ValueError:
        parameters = None
    query = None
    try:
        query = _query_of(job.get("source"))
        if _sha256(query.sequence) != job.get("query_sha256"):
            query = None  # the record or the ORF is not what was sent: the engine reads the query from the XML
    except ValueError:
        query = None
    if query is None:
        return None, parameters, submitted_at
    return query, parameters, submitted_at


def _pipeline_takes(job: Optional[dict]) -> bool:
    """The terminal stores a finished run in the pipeline of the selected sequence; so does the web app, unless the
    search was made for another record than the selected one."""
    session = _session.session
    if session.pipeline is None:
        return False
    source = (job or {}).get("source")
    if isinstance(source, dict) and "record" in source:
        return source["record"] == session.selected_index
    return True


def _shown_hit(hit: Any) -> dict:
    """A hit as the engine's `hit_to_dict` with the E-values as the terminal prints them (`_evalue_text`, three
    significant figures, `n/a` when absent): `best_evalue_text` and `evalue_text` in each HSP."""
    data = hit_to_dict(hit)
    texts = hit_texts(hit)
    data["best_evalue_text"] = texts["evalue"]
    data["best_identity_text"] = texts["identity"]
    data["best_coverage_text"] = texts["coverage"]
    data["best_bit_score_text"] = texts["bit_score"]
    for shown, hsp in zip(data["hsps"], hit.hsps):
        shown["evalue_text"] = _evalue_text(hsp.evalue)
        shown["line"] = hsp_line(hsp)
    return data


def _shown_evidence(item: Any) -> dict:
    """An evidence profile entry (`asdict`) with `evalue_text`, the E-value as the terminal prints it."""
    data = asdict(item)
    data["evalue_text"] = _evalue_text(item.evalue)
    data["evidence_score_text"] = evidence_score_text(item)
    return data


def _view_of(result: AnalysisResult, run: BlastRun) -> dict:
    ranked = [_shown_hit(hit) for hit in rank_hits(run.hits)]
    profile = [_shown_evidence(item) for item in build_evidence_profile(run)]
    result_id = _session._keep_result("blast", result)
    _session.session.extras[result_id] = {"ranked_hits": ranked, "evidence_profile": profile}
    data = _reshape(to_jsonable(run), lists=("hits",))
    data["summary"] = {"hit_count": run.hit_count, "significant_hit_count": run.significant_hit_count}
    data["ranked_hits"] = {"total": len(ranked), "first": to_jsonable(ranked[:SHOWN])}
    data["evidence_profile"] = {"total": len(profile), "first": to_jsonable(profile[:SHOWN])}
    return result_view(result, result_id, data)


@register("blast_collect")
def blast_collect(rid: str, job: Optional[dict] = None) -> dict:
    """Collect a finished search: the engine's `resume` (one status request, answered by the relay from its cache of
    terminal statuses, then the result XML), stored like the terminal's `store_blast_run`.

    `job` is the page's record of the search; with it the query and the parameters are known again after a reload.
    Returns the result view, `{"retry_after": seconds}` when the relay asks to wait, or `{"transient_error": message}`
    for a connection error, a timeout or an answer 429/5xx (the loop retries it like a status error)."""
    _require_relay()
    rid = _known_rid(rid)
    job = job if isinstance(job, dict) else _job_of(rid)
    query, parameters, submitted_at = _recovered(rid, job)
    try:
        run = _client(parameters).resume(rid, query=query, parameters=parameters, submitted_at=submitted_at,
                                         max_wait=0)
    except BlastAnalysisError as exc:
        wait = _retry_after(exc)
        if wait is not None:
            return {"retry_after": wait}
        if _is_transient_ncbi_error(exc):
            return {"transient_error": str(exc)}
        raise ValueError(str(exc)) from exc
    return _finish(run, rid, job)


def _finish(run: BlastRun, rid: str, job: Optional[dict]) -> dict:
    """Keep a collected run as the module's result (and the one before it for the comparison)."""
    session = _session.session
    previous = next((result.data for result in session.results.values() if result.module == "blast"), None)
    if previous is not None and previous.metadata.rid != run.metadata.rid:
        _runs["previous"] = previous
    if _pipeline_takes(job):
        # The terminal's store_blast_run: the parameters are the run's metadata, the limitation is the engine's.
        result = session.pipeline.store("blast", run, parameters=asdict(run.metadata), limitations=[BLAST_LIMITATION])
        _session._trim_pipeline("blast")
    else:
        result = AnalysisResult(module="blast", data=run, parameters=asdict(run.metadata),
                                limitations=[BLAST_LIMITATION])
    stored = _job_of(rid)
    if stored is not None:
        stored["state"] = "DONE"
        stored["message"] = ""
    return _view_of(result, run)


@register("blast_resume_rid")
def blast_resume_rid(rid: str, consent: bool = False) -> dict:
    """"Resume Search by Request ID": registers a job for a search submitted earlier, by its RID only (the query is
    not sent again; it is not known). Nothing is sent by this call; the page's job loop asks for the status and
    collects. Requires `consent=True` (the terminal's "Contact NCBI for request <RID>?") and a relay."""
    _require_relay()
    rid = _clean_rid(rid)
    if consent is not True:
        raise ValueError(NO_RESUME_CONSENT)
    job = {
        "rid": rid, "program": None, "database": None, "query_name": None, "query_sha256": None,
        "submitted_at": None, "rtoe": None, "state": "WAITING", "next_check_at": None, "message": "",
        "parameters": None, "source": None,
    }
    _add_job(job)
    return dict(job)


# ---------------------------------------------------------------------------------------------------------------
# Jobs
# ---------------------------------------------------------------------------------------------------------------

@register("blast_jobs")
def blast_jobs() -> list:
    """The session's jobs, in submission order."""
    return [dict(job) for job in _session.session.blast_jobs]


@register("blast_job_update")
def blast_job_update(rid: str, state: Optional[str] = None, next_check_at: Optional[int] = None,
                     message: Optional[str] = None) -> dict:
    """Record the job loop's progress: the job's `state` (WAITING, DONE, ERROR or STOPPED), when the next status
    request is due (`next_check_at`, a time in milliseconds the page chose) and the engine's `message` of an error."""
    job = _job_of(_clean_rid(rid))
    if job is None:
        raise ValueError(f"No BLAST job with request ID {rid}.")
    if state is not None:
        if state not in STATES:
            raise ValueError(f"state must be one of: {', '.join(STATES)}.")
        job["state"] = state
    if next_check_at is not None or state is not None:
        if next_check_at is not None and (isinstance(next_check_at, bool) or not isinstance(next_check_at, (int, float))):
            raise ValueError("next_check_at must be a number.")
        job["next_check_at"] = None if next_check_at is None else int(next_check_at)
    if message is not None:
        job["message"] = str(message)
    return dict(job)


@register("blast_job_remove")
def blast_job_remove(rid: str) -> dict:
    """Forget a job (its RID stays valid at NCBI for a limited time)."""
    rid = _clean_rid(rid)
    _session.session.blast_jobs = [job for job in _session.session.blast_jobs if job["rid"] != rid]
    _submitted.pop(rid, None)
    return {"removed": rid}


def _valid_job(job: Any) -> bool:
    return (
        isinstance(job, dict) and isinstance(job.get("rid"), str) and re.fullmatch(r"[A-Za-z0-9_-]+", job["rid"])
        is not None and job.get("state") in STATES
    )


def restored_jobs(saved: Any, warnings: list[str]) -> list:
    """The jobs of a saved session (`restore`); one that is damaged is dropped with a WARNING."""
    if saved is None:
        return []
    if not isinstance(saved, list):
        warnings.append("The saved BLAST searches could not be restored.")
        return []
    jobs = []
    for job in saved:
        if _valid_job(job):
            jobs.append(to_jsonable(job))
        else:
            warnings.append("A saved BLAST search could not be restored.")
    return jobs


# ---------------------------------------------------------------------------------------------------------------
# The result views
# ---------------------------------------------------------------------------------------------------------------

def _run(result_id: str) -> BlastRun:
    result = _session.session.results.get(result_id)
    if result is None or result.module != "blast" or not isinstance(result.data, BlastRun):
        raise ValueError(NO_RESULT.format(id=result_id))
    return result.data


@register("blast_hit")
def blast_hit(result_id: str, rank: int) -> dict:
    """The detail of one hit (the terminal's "Hit Detail & Alignment"): `rank` is 1-based in the ranked list (the
    order of `page(result_id, "ranked_hits", ...)`). The alignment of every HSP is the engine's `alignment_text`."""
    run = _run(result_id)
    _whole(rank, "rank")
    ranked = rank_hits(run.hits)
    if not 1 <= rank <= len(ranked):
        raise ValueError("Hit number is outside the result range.")
    hit = ranked[rank - 1]
    evidence = build_evidence_profile(run)[rank - 1]
    return {
        "rank": rank, "hit": to_jsonable(_shown_hit(hit)), "evidence": to_jsonable(_shown_evidence(evidence)),
        "taxonomy_source": taxonomy_source(hit),
        "alignments": [{"number": hsp.number, "text": alignment_text(hit, hsp_number=hsp.number)} for hsp in hit.hsps],
        "best_hsp_number": hit.best_hsp.number if hit.best_hsp else None,
    }


@register("blast_taxonomy")
def blast_taxonomy(result_id: str) -> dict:
    """The terminal's "Taxonomic Overview" (`analyses.blast.taxonomy_overview`); `groups` is most hits first."""
    overview = taxonomy_overview(_run(result_id).hits)
    return {
        "hits_analyzed": overview.hits_analyzed, "identified": overview.identified, "unknown": overview.unknown,
        "inferred": overview.inferred,
        "groups": [{"name": name, "hits": count} for name, count in overview.groups.items()],
    }


@register("blast_compare")
def blast_compare(result_id: str) -> dict:
    """The terminal's "Compare BLAST Runs": the run before the current one against it (`compare_blast_runs`), or
    `{"available": false}` while there is only one run."""
    run = _run(result_id)
    previous = _runs.get("previous")
    if previous is None:
        return {"available": False}
    comparison = compare_blast_runs(previous, run)
    data = to_jsonable(comparison)
    # The differences (A minus B, percentage points) with four decimals, as texts, for the table.
    data["differences"] = [
        {"accession": accession, "identity": f"{comparison.identity_differences[accession]:.4f}",
         "coverage": f"{comparison.coverage_differences[accession]:.4f}"}
        for accession in comparison.common_accessions
    ]
    return {"available": True, **data}


@register("blast_export")
def blast_export(result_id: str, fmt: str) -> dict:
    """The export of a result (`core.api.export_blast`, "json", "csv" or "txt") as a download:
    `{"filename", "text_result_id", "text": {"total", "first"}}`, the rest read through `text_window` (field `text`)."""
    run = _run(result_id)
    text = api.export_blast(run, fmt)  # refuses an unknown format with the engine's message
    return {"filename": f"synapse_blast_{_stamp()}.{fmt}", **_session._keep_text("blast_export", text)}


@register("blast_self_test")
def blast_self_test() -> dict:
    """Run BLAST Self-Test: the engine's own checks, in its order (none of them uses the network)."""
    results = run_self_test_checks()
    return {"tests": [{"name": item.name, "passed": item.passed, "detail": item.detail} for item in results],
            "passed": sum(1 for item in results if item.passed), "total": len(results)}
