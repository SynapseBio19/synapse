# SPDX-License-Identifier: AGPL-3.0-or-later
"""The browser session: loaded records, the active pipeline and the module results."""

from __future__ import annotations

import itertools
import os
import tempfile
from dataclasses import dataclass, field
from typing import Any, Optional

from core import api
from core.alphabets import INVALID, classify_sequence
from core.models import AnalysisResult, SequenceRecord
from core.pipeline import SynapsePipeline, create_pipeline
from core.report import to_jsonable

from .dispatch import register
from .views import result_view

MAX_PROFILE_POINTS = 2000
MAX_ORFS_SHOWN = 500
MAX_TEXT_WINDOW = 20_000
PASTED_HEADER = ">pasted-sequence\n"

_upload_counter = itertools.count(1)


def new_variant_set() -> dict:
    """An empty variant workspace (the terminal's `working`, `metadata`, `sample_names`, `last_filter_result`)."""
    return {"variants": [], "metadata": [], "samples": [], "filtered": None, "log": []}


@dataclass
class Session:
    records: list[SequenceRecord] = field(default_factory=list)
    sources: list[dict] = field(default_factory=list)  # {"filename", "text"} per load
    selected_index: Optional[int] = None
    pipeline: Optional[SynapsePipeline] = None
    # The latest result per module for the selected record, by result id; older ones are dropped so the
    # wasm heap does not keep every run of the session. The pipeline keeps its own copy (store_result).
    results: dict[str, AnalysisResult] = field(default_factory=dict)
    params: dict[str, dict] = field(default_factory=dict)
    # Lists a module derives from its result for the page (the digest's gel bands and Type IIS cuts), by result id
    # and field name; `page` reads them like fields of the result and they go when their result goes.
    extras: dict[str, dict[str, list]] = field(default_factory=dict)
    # ORFs of the last ORF run for the selected record, as JSON-safe dicts with keys.
    orf_run: Optional[str] = None
    orfs: list[dict] = field(default_factory=list)
    raw_orfs: dict[str, dict] = field(default_factory=dict)
    selected_orf_key: Optional[str] = None
    counter: int = 0
    # Types declared by the user for AMBIGUOUS records, by record index.
    declared: dict[int, str] = field(default_factory=dict)
    # The Variants workspace: it belongs to the session, not to a record, so a record switch keeps it. `log` holds the
    # state-changing calls (`{op, args}`, JSON-safe) that rebuild it on restore (modules_variant.py).
    variant_set: dict = field(default_factory=new_variant_set)
    # Counts every record selection (`_select_record` builds a new pipeline each time). A variant step is logged with
    # the epoch it ran in, so a replay maps and stores only what the live pipeline of the same epoch still holds.
    selection_epoch: int = 0
    # The NCBI BLAST jobs of the session (modules_blast.py): `{rid, program, database, query_name, query_sha256,
    # submitted_at, rtoe, state, next_check_at, message, parameters, source}`, JSON-safe, in submission order. They
    # belong to the session, not to a record, and are saved and restored with it.
    blast_jobs: list = field(default_factory=list)


session = Session()

# Called by `reset`: the modules that keep a "current result" outside the session clear it here.
RESET_HOOKS: list = []


def reset() -> None:
    """Start over with an empty session."""
    global session
    session = Session()
    for hook in RESET_HOOKS:
        hook()


def _require_record() -> SequenceRecord:
    if session.selected_index is None:
        raise ValueError("No record is selected. Load a sequence and select a record first.")
    return session.records[session.selected_index]


def _record_info(index: int, record: SequenceRecord) -> dict:
    source = record.source_path or ""
    invalid: list = []
    invalid_count = 0
    if record.type_evidence == INVALID:
        found = classify_sequence(record.sequence, record.declared_type).invalid_symbols
        invalid = [[position, symbol] for position, symbol in found[:20]]
        invalid_count = len(found)
    return {
        "index": index,
        "identifier": record.identifier,
        "description": record.description,
        "length": record.length,
        "topology": record.topology,
        "alphabet": record.alphabet or "",
        "type_evidence": record.type_evidence,
        "type_reasons": list(record.type_reasons),
        "invalid_symbols": invalid,
        "invalid_symbol_count": invalid_count,
        "sha256": record.sequence_sha256,
        "source_name": os.path.basename(source.replace("\\", "/")),
    }


def _has_header(text: str) -> bool:
    lines = text.splitlines()
    return any(line.startswith(">") or line.startswith("LOCUS") for line in lines)


def _load(filename: str, text: str) -> list[dict]:
    """Load one text, append its records to the session, return their infos."""
    name = os.path.basename(str(filename).replace("\\", "/")) or "upload"
    if not _has_header(text):
        text = PASTED_HEADER + text
    folder = os.path.join(tempfile.gettempdir(), "synapse-uploads")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"{next(_upload_counter)}-{name}")
    with open(path, "w", encoding="utf-8", newline="") as out:
        out.write(text)
    try:
        records = api.load_records(path)
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
    infos = []
    for record in records:
        record.source_path = name
        session.records.append(record)
        infos.append(_record_info(len(session.records) - 1, record))
    session.sources.append({"filename": name, "text": text})
    return infos


@register("load_text")
def load_text(filename: str, text: str) -> dict:
    return {"records": _load(filename, text)}


def _select_record(index: int) -> dict:
    if not isinstance(index, int) or isinstance(index, bool) or not 0 <= index < len(session.records):
        raise ValueError(f"No record with index {index}.")
    record = session.records[index]
    sequence = record.sequence
    if record.alphabet == "RNA":
        # Like the terminal: nucleotide analyses work in the DNA alphabet.
        sequence = sequence.replace("U", "T")
    pipeline = create_pipeline(sequence, record.description or record.identifier,
                               index, record.topology)
    pipeline.attach_record(record)
    session.selection_epoch += 1
    session.selected_index = index
    session.pipeline = pipeline
    session.results = {}
    session.extras = {}
    session.orf_run = None
    session.orfs = []
    session.raw_orfs = {}
    session.selected_orf_key = None
    return _record_info(index, record)


@register("select_record")
def select_record(index: int) -> dict:
    return _select_record(index)


@register("list_records")
def list_records() -> dict:
    """The records the engine holds now; the page re-syncs from this after a cancel."""
    return {
        "records": [_record_info(i, record) for i, record in enumerate(session.records)],
        "selected_record": session.selected_index,
    }


@register("declare_type")
def declare_type(index: int, declared: str) -> dict:
    """Declare DNA, RNA or PROTEIN for a record whose type is ambiguous (as the terminal does)."""
    if not isinstance(index, int) or isinstance(index, bool) or not 0 <= index < len(session.records):
        raise ValueError(f"No record with index {index}.")
    candidate = session.records[index].with_declared_type(declared)
    if candidate.type_evidence == INVALID:
        raise ValueError(f"Not possible: {candidate.type_reasons[0]}.")
    session.records[index] = candidate
    session.declared[index] = declared
    return _record_info(index, candidate)


def _new_result_id(module: str) -> str:
    session.counter += 1
    return f"{module}-{session.counter}"


def _keep_result(module: str, result: AnalysisResult) -> str:
    """Hold `result` as the module's only result; return its new id."""
    result_id = _new_result_id(module)
    prefix = f"{module}-"
    session.results = {key: value for key, value in session.results.items() if not key.startswith(prefix)}
    session.results[result_id] = result
    session.extras = {key: value for key, value in session.extras.items() if key in session.results}
    return result_id


def _keep_text(module: str, text: str, description: str = "") -> dict:
    """Hold a long `text` in the worker as the field `text` of a result of `module` (the newest of its module only)
    and return `{"text_result_id", "text": {"total", "first"}}`: the page reads the rest through `text_window`, so the
    reply never carries the whole text (a session report is 85 MB on a genome). The result is not stored in the
    pipeline, so no report counts it."""
    record = session.records[session.selected_index] if session.selected_index is not None else None
    result = AnalysisResult(module=module, data={"text": text},
                            input_sequence_sha256=record.sequence_sha256 if record else None,
                            input_description=description)
    result_id = _keep_result(module, result)
    return {"text_result_id": result_id, "text": {"total": len(text), "first": text[:MAX_TEXT_WINDOW]}}


def _trim_pipeline(module: str) -> None:
    """Keep only the newest stored result of `module` in the pipeline (the bridge owns this; store_result is
    unchanged), so repeated runs on one record do not pile up in the wasm heap."""
    stored = session.pipeline.results.get(module)
    if stored and len(stored) > 1:
        session.pipeline.results[module] = [stored[-1]]


def _store(result: AnalysisResult) -> None:
    """Store `result` in the pipeline (as the terminal does) and keep only the newest one of its module."""
    session.pipeline.store_result(result)
    _trim_pipeline(result.module)


def _decimate(profile: list, value_key: str) -> dict:
    total = len(profile)
    if total <= MAX_PROFILE_POINTS:
        picks = range(total)
    else:
        step = (total - 1) / (MAX_PROFILE_POINTS - 1)
        picks = [round(i * step) for i in range(MAX_PROFILE_POINTS)]
    points = [[profile[i]["start_1_based"], profile[i][value_key]] for i in picks]
    return {"points": points, "total_windows": total, "shown": len(points)}


@register("run_overview")
def run_overview(profile_window: int = 100, profile_step: int = 1) -> dict:
    record = _require_record()
    result = api.sequence_overview(record, profile_window=profile_window, profile_step=profile_step)
    _store(result)
    result_id = _keep_result("overview", result)
    session.params["overview"] = {"profile_window": profile_window, "profile_step": profile_step}
    data = dict(result.data)
    data["gc_profile"] = _decimate(data.get("gc_profile") or [], "gc_content")
    data["complexity_profile"] = _decimate(data.get("complexity_profile") or [], "complexity")
    return result_view(result, result_id, data)


def _orf_key(orf: dict) -> str:
    return f"{orf['strand']}{orf['frame']}:{orf['start']}-{orf['stop']}"


@register("run_orfs")
def run_orfs(**find_orfs_kwargs: Any) -> dict:
    record = _require_record()
    result = api.find_orfs(record, **find_orfs_kwargs)
    _store(result)
    result_id = _keep_result("orfs", result)
    session.params["orfs"] = dict(find_orfs_kwargs)
    raw = result.data.get("orfs", [])
    data = to_jsonable(result.data)
    orfs = data.get("orfs", [])
    for orf in orfs:
        orf["key"] = _orf_key(orf)
    session.orf_run = result_id
    session.orfs = orfs
    session.raw_orfs = {orf["key"]: raw_orf for orf, raw_orf in zip(orfs, raw)}
    _clear_selected_orf()  # a new search replaces the ORF list; select again
    data["orf_total"] = len(orfs)
    data["orfs"] = orfs[:MAX_ORFS_SHOWN]
    return result_view(result, result_id, data)


@register("genetic_codes")
def genetic_codes() -> dict:
    """Read-only: the NCBI genetic codes and the ORF search options with the engine's defaults."""
    import inspect

    from analyses import orf as O
    from core.seqtools import available_genetic_codes

    signature = inspect.signature(api.find_orfs).parameters
    return {
        "genetic_codes": [{"id": code.table_id, "name": code.name} for code in available_genetic_codes()],
        # The engine's own list of accepted policies (analyses/_orf/codes.py, start_codons_for and
        # initiation_codons): the named START_CODON_POLICIES plus "table_starts".
        "start_codon_policies": list(O.START_CODON_POLICIES) + ["table_starts"],
        "rankings": list(O.ORF_RANKING_MODES),
        # api.find_orfs passes None as "the module default" for these four.
        "defaults": {
            "genetic_code": signature["genetic_code"].default,
            "start_codon_policy": O.DEFAULT_START_CODON_POLICY,
            "min_length": O.DEFAULT_MIN_ORF_LENGTH,
            "nested": O.DEFAULT_REPORT_NESTED,
            "include_partial": signature["include_partial"].default,
            "ranking": O.DEFAULT_RANKING,
        },
    }


_ABSENT = object()


def _resolve_field(data: Any, path: str) -> Any:
    """The raw value at a dotted path of a result payload: dict keys, and list indexes as numbers
    (`"translation_frames.frames.0.codons"`). ValueError naming the path if absent.

    Walks the engine's own objects, so paging converts only the requested window (ruling R4); a node
    that is neither a dict nor a list (a dataclass, an object with `to_dict`) is converted on its own.
    """
    node = data
    for part in path.split("."):
        if not isinstance(node, (dict, list, tuple, str, int, float, bool)) and node is not None:
            node = to_jsonable(node)
        found = _ABSENT
        if isinstance(node, dict):
            found = node.get(part, _ABSENT)
            if found is _ABSENT:  # keys that are not strings, as to_jsonable names them
                found = next((value for key, value in node.items() if str(key) == part), _ABSENT)
        elif isinstance(node, (list, tuple)) and part.isdigit() and int(part) < len(node):
            found = node[int(part)]
        if found is _ABSENT:
            raise ValueError(f"Field cannot be paged: {path}")
        node = found
    return node


@register("page")
def page(result_id: str, field: str, offset: int, limit: int, fields: Optional[list[str]] = None) -> dict:
    """A window of any list-valued field of a module's current result (dotted paths allowed).

    `fields` projects each item (a dict) to those keys, for slim table rows.
    """
    if (
        not isinstance(offset, int) or isinstance(offset, bool)
        or not isinstance(limit, int) or isinstance(limit, bool)
        or offset < 0 or not 1 <= limit <= MAX_ORFS_SHOWN
    ):
        raise ValueError(f"offset must be >= 0 and limit between 1 and {MAX_ORFS_SHOWN}.")
    if fields is not None and (
        not isinstance(fields, list) or not fields or not all(isinstance(key, str) for key in fields)
    ):
        raise ValueError("fields must be a non-empty list of strings.")
    orf_list = field == "orfs" and result_id == session.orf_run
    if orf_list:
        items = session.orfs  # the ORF list carries its keys; unchanged since plan 1
    elif field in session.extras.get(result_id, {}):
        items = session.extras[result_id][field]
    else:
        items = _resolve_field(_result_data(result_id), field)
        if isinstance(items, (set, frozenset)):
            items = to_jsonable(items)  # to_jsonable gives a set its order
        if not isinstance(items, (list, tuple)):
            raise ValueError(f"Field cannot be paged: {field}")
    window = items[offset:offset + limit]
    if not orf_list:
        window = to_jsonable(list(window))  # only the window is converted (ruling R4)
    if fields is not None:
        projected = []
        for item in window:
            if not isinstance(item, dict):
                raise ValueError(f"Items of {field} cannot be projected to fields.")
            for key in fields:
                if key not in item:
                    raise ValueError(f"Unknown item field: {key}")
            projected.append({key: item[key] for key in fields})
        window = projected
    return {"items": window, "total": len(items)}


def _result_data(result_id: str) -> Any:
    result = session.results.get(result_id)
    if result is None:
        raise ValueError(f"No result with id {result_id}.")
    return result.data


@register("text_window")
def text_window(result_id: str, field: str, start: int, length: int) -> dict:
    """`length` characters of a text field of a module's current result (a sequence such as the RNA)
    from 0-based `start`, cut at its end; `length` is at most 20,000, so a long text is never sent whole."""
    for name, value in (("start", start), ("length", length)):
        if not isinstance(value, int) or isinstance(value, bool):
            raise ValueError(f"{name} must be a whole number.")
    text = _resolve_field(_result_data(result_id), field)
    if not isinstance(text, str):
        raise ValueError(f"Field is not a text: {field}")
    total = len(text)
    if start < 0 or start >= max(total, 1):
        raise ValueError(f"start must be between 0 and {max(total - 1, 0)}.")
    if not 1 <= length <= MAX_TEXT_WINDOW:
        raise ValueError(f"length must be between 1 and {MAX_TEXT_WINDOW:,}.")
    return {"start": start, "text": text[start:start + length], "total_length": total}


def _clear_selected_orf() -> None:
    session.selected_orf_key = None
    if session.pipeline is not None:
        session.pipeline.set_selected_orf(None)


def _selected_orf_view(key: str) -> dict:
    orf = next(item for item in session.orfs if item["key"] == key)
    return {
        "key": key,
        "rank": orf["rank"],
        "strand": orf["strand"],
        "frame": orf["frame"],
        "start": orf["start"],
        "stop": orf["stop"],
        "length": orf["length"],
        "protein_length": orf["protein_length"],
        "genetic_code": orf["genetic_code"],
        "status": orf["status"],
    }


@register("select_orf")
def select_orf(key: Optional[str]) -> Optional[dict]:
    if key is None:
        _clear_selected_orf()
        return None
    _require_record()
    raw = session.raw_orfs.get(key)
    if raw is None:
        raise ValueError(f"No ORF with key {key} in the current ORF search.")
    # The terminal passes the chosen ORF with the search parameters attached.
    result = session.results[session.orf_run]
    raw["search_parameters"] = dict(result.data.get("parameters", {}))
    session.pipeline.set_selected_orf(raw)
    session.selected_orf_key = key
    return _selected_orf_view(key)


@register("session_state")
def session_state() -> dict:
    return {
        "records": [dict(source) for source in session.sources],
        "selected_record": session.selected_index,
        "selected_orf_key": session.selected_orf_key,
        "params": to_jsonable(session.params),
        "declared": {str(index): declared for index, declared in session.declared.items()},
        "variant_set": {"log": list(session.variant_set["log"]), "epoch": session.selection_epoch},
        "blast_jobs": [dict(job) for job in session.blast_jobs],
    }


@register("restore")
def restore(state: dict) -> dict:
    reset()
    for source in state.get("records", []):
        _load(source["filename"], source["text"])
    warnings: list[str] = []
    for index, declared in (state.get("declared") or {}).items():
        try:
            declare_type(int(index), declared)
        except ValueError:
            warnings.append(f"The declared type of record {int(index) + 1} could not be restored.")
    params = state.get("params") or {}
    selected = state.get("selected_record")
    if selected is not None:
        _select_record(selected)
    key = state.get("selected_orf_key")
    selected_orf = None
    if key is not None:
        if selected is None:
            warnings.append("The selected ORF could not be restored: no record was selected.")
        else:
            run_orfs(**(params.get("orfs") or {}))
            try:
                selected_orf = select_orf(key)
            except ValueError:
                warnings.append(f"The selected ORF {key} was not found again with the stored parameters.")
    for module, module_params in params.items():
        session.params.setdefault(module, dict(module_params))
    # Last: the replay may map variants onto the selected record's pipeline. The saved epoch makes a step that ran
    # before a record switch replay as it ended up live (no mapping, no stored analysis on this pipeline).
    from . import modules_variant

    saved = state.get("variant_set")
    saved = saved if isinstance(saved, dict) else {}
    if isinstance(saved.get("epoch"), int) and not isinstance(saved.get("epoch"), bool):
        session.selection_epoch = saved["epoch"]
    warnings.extend(modules_variant.replay(saved.get("log")))
    from . import modules_blast

    session.blast_jobs = modules_blast.restored_jobs(state.get("blast_jobs"), warnings)
    return {
        # Taken after the declarations, so a declared type is part of the record infos.
        "records": [_record_info(index, record) for index, record in enumerate(session.records)],
        "selected_record": session.selected_index,
        "selected_orf": selected_orf,
        "warnings": warnings,
    }
