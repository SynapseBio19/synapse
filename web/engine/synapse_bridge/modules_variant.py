# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Variants module: the terminal's variant menu (ui/variant_analysis_menu.py `run_variant_analysis_ui`).

The terminal keeps a working set of variants between its menu choices; the bridge keeps the same set in
`session.variant_set` (`variants`, `metadata`, `samples`, `filtered`, `log`) and calls the engine in the terminal's
order: load (`parse_vcf_file` with a `skipped` list, then `synchronize_variant_fields`), add (`Variant`, synchronize),
normalize (`check_reference_alleles`, `normalize_variants`, synchronize, `set_mapped_variants`), filter, statistics,
cohort, compare, export, report, self-test. Every call returns the analysis of the working set as a ResultView
(`core.api.analyze_variants`, named as `run_mutation_variant_ui` names it) with the call's own fields beside it.
Inventory: docs/superpowers/plans/2026-12-02-web-03-inventory.md, section Variant.

The set belongs to the session, not to a record: a record switch keeps it, and the new record's pipeline has no mapped
variants (as the terminal's new sequence). `log` holds the calls that change the set (load, add, normalize, filter),
with their original arguments, so `restore` rebuilds the same set (`replay`).
"""

from __future__ import annotations

import dataclasses
import os
import tempfile
from typing import Any, Optional

from analyses import variant_analysis as V
from core import api
from core.models import AnalysisResult
from core.report import to_jsonable

from . import session as _session
from .dispatch import REGISTRY, register
from .modules_rna import _first
from .views import result_view

NO_VARIANTS = "No variants loaded."
GZ = "Unzip the .vcf.gz file first; the web app reads uncompressed VCF text."
NO_SEQUENCE = "No Synapse sequence loaded: variants are trimmed only (no REF check, no repeat shift)."
# The calls that change the set; `restore` replays exactly these.
REPLAYED = ("variants_load", "variants_add", "variants_normalize", "variants_filter")
EMPTY_VIEW = {"result_id": None, "module": "variant", "parameters": {}, "warnings": [], "limitations": [],
              "input_sha256": None, "input_description": None, "synapse_version": None, "python_version": None,
              "created_at": None, "data": None}
NUMBER_FIELDS = ("minimum_quality", "maximum_quality", "minimum_allele_frequency", "maximum_allele_frequency")
COUNT_FIELDS = ("minimum_allele_count", "maximum_allele_count")
FLAG_FIELDS = ("require_pass", "include_unknown_quality", "include_unknown_frequency")
SET_FIELDS = ("allowed_filter_statuses", "variant_types", "chromosomes", "genes", "consequences")

# The analysis the page works on now: its result id, the result object (so a result the session dropped, as a record
# switch does, is not current) and its view.
_current: dict[str, Any] = {}
# The epoch a replayed step ran in (None for a live call): see `_live`.
_replay_epoch: Optional[int] = None
_session.RESET_HOOKS.append(_current.clear)


def _live() -> bool:
    """True for a live call and for a replayed step that ran in the selection epoch that is current now: only then did
    the live pipeline get the step's analysis and mapping, and still holds them. A step that ran before a record
    switch (a different epoch) replays without them."""
    return _replay_epoch is None or _replay_epoch == _session.session.selection_epoch


def _workspace() -> dict:
    return _session.session.variant_set


def _require_variants() -> list:
    variants = _workspace()["variants"]
    if not variants:
        raise ValueError(NO_VARIANTS)
    return variants


def _name() -> str:
    # `run_mutation_variant_ui` passes f"Variant Analysis - {header}" (the pipeline's header); the terminal's own default
    # when no record is selected.
    pipeline = _session.session.pipeline
    return f"Variant Analysis - {pipeline.context.header}" if pipeline is not None else "Variant Analysis"


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _item(variant: Any, **extra: Any) -> dict:
    """A variant of a list as the page gets it: the engine's fields, `text` = `format_variant` (the terminal's line)."""
    return {**to_jsonable(variant), "text": V.format_variant(variant), **extra}


def _log(op: str, args: dict) -> None:
    """Appends the step to the replay log, which stays as short as its result needs: a load replaces the whole set, so
    it drops every earlier step; a filter only shows a view of the set, and any later step (another filter or a change
    of the set) drops that view, so an earlier filter step is dead and goes."""
    workspace = _workspace()
    step = {"op": op, "args": args, "epoch": _session.session.selection_epoch if _replay_epoch is None else _replay_epoch}
    log = workspace["log"] if op != "variants_load" else []
    while log and isinstance(log[-1], dict) and log[-1].get("op") == "variants_filter":
        log.pop()
    log.append(step)
    workspace["log"] = log


def _with(view: Optional[dict], **own: Any) -> dict:
    return {**(view or EMPTY_VIEW), **own}


def _analysis_view(result: AnalysisResult, result_id: str) -> dict:
    """The view of an analysis: `variants` (and the cohort's lists) as `{"total", "first"}`, served whole from
    `session.extras` for `page`; each item carries the terminal's one-line `text`."""
    shown = to_jsonable(result.data)
    items = [{**item, "text": V.format_variant(variant)} for item, variant in zip(shown["variants"], result.data.variants)]
    extras = {"variants": items}
    shown["variants"] = _first(items)
    cohort = shown.get("cohort_summary")
    if cohort:
        prevalence = [[key, count] for key, count in cohort["variant_prevalence"].items()]
        samples = cohort["sample_summaries"]
        extras["cohort_summary.variant_prevalence"] = prevalence
        extras["cohort_summary.sample_summaries"] = samples
        cohort["variant_prevalence"] = _first(prevalence)
        cohort["sample_summaries"] = _first(samples)
    _session.session.extras[result_id] = extras
    return result_view(result, result_id, shown)


def _commit(variants: list, *, metadata: Optional[list] = None, samples: Optional[list] = None) -> dict:
    """Analyze the new working set; only when that succeeded does it replace the old one (the terminal's `refresh_result`
    after a load, an added variant or a normalization). The filter view is dropped, as the terminal drops it."""
    result = api.analyze_variants(variants, name=_name()) if variants else None
    workspace = _workspace()
    workspace["variants"] = variants
    if metadata is not None:
        workspace["metadata"] = metadata
    if samples is not None:
        workspace["samples"] = samples
    workspace["filtered"] = None
    _current.clear()
    return _publish(result, variants, store=_live())


def _publish(result: Optional[AnalysisResult], variants: list, store: bool = True) -> Optional[dict]:
    if result is None:
        return None
    if store and _session.session.pipeline is not None:
        _session._store(result)  # the terminal stores its refreshed result in the pipeline, when there is one
    result_id = _session._keep_result("variant", result)
    view = _analysis_view(result, result_id)
    # `variants` is the working list the result analyzed: the result is current only for exactly that list.
    _current.update(result_id=result_id, result=result, view=view, variants=variants)
    return view


def _view() -> Optional[dict]:
    """The analysis of the working set: the current one, or a fresh one when the session dropped it (a record switch)."""
    variants = _workspace()["variants"]
    if not variants:
        return None
    if _current and _current["variants"] is variants:
        if _session.session.results.get(_current["result_id"]) is _current["result"]:
            return _current["view"]
        # A record switch dropped the result from the session: register the same result again (a new result id)
        # instead of analyzing again, which would grow the variants' `validation_warnings` in place once more. It is
        # not stored in the new pipeline, as the terminal's new sequence has no stored result.
        return _publish(_current["result"], variants, store=False)
    return _publish(api.analyze_variants(variants, name=_name()), variants)


def _parse(filename: Any, text: Any, split_multiallelic: bool, empty: str) -> tuple[list, list, list, list]:
    """(variants, metadata, samples, reference-only records) of an uploaded VCF text, through `parse_vcf_file` on a
    temporary file as `session._load` does for FASTA."""
    if not isinstance(filename, str) or not isinstance(text, str):
        raise ValueError("The VCF file name and text must be text.")
    if not isinstance(split_multiallelic, bool):
        raise ValueError("split_multiallelic must be true or false.")
    if filename.lower().endswith(".gz"):
        raise ValueError(GZ)
    if not text.strip():
        raise ValueError(empty)
    name = os.path.basename(filename.replace("\\", "/")) or "upload"
    folder = os.path.join(tempfile.gettempdir(), "synapse-uploads")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f"{next(_session._upload_counter)}-{name}")
    with open(path, "w", encoding="utf-8", newline="") as out:
        out.write(text)
    try:
        skipped: list[str] = []
        variants, metadata, samples = V.parse_vcf_file(path, split_multiallelic=split_multiallelic, skipped=skipped)
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
    return variants, metadata, samples, skipped


@register("variants_load")
def variants_load(filename: str, text: str, split_multiallelic: bool = True) -> dict:
    """Load VCF (choice 1): the text replaces the working set, its header lines and its samples."""
    parsed, metadata, samples, skipped = _parse(filename, text, split_multiallelic, "No VCF text supplied.")
    view = _commit(V.synchronize_variant_fields(parsed), metadata=metadata, samples=samples)
    # The mapping belonged to the set this load replaces (and the log no longer holds the steps that made it).
    pipeline = _session.session.pipeline
    if pipeline is not None and hasattr(pipeline.context, "mapped_variants"):
        pipeline.context.mapped_variants = None
    _log("variants_load", {"filename": filename, "text": text, "split_multiallelic": split_multiallelic})
    notes = []
    if skipped:
        notes.append(f"{len(skipped)} record(s) without an ALT allele (ALT '.', reference-only sites) are not variants "
                     "and were not loaded.")
    return _with(view, loaded=len(parsed), reference_only=len(skipped), notes=notes)


@register("variants_add")
def variants_add(chromosome: str, position: int, reference: str, alternative: str,
                 quality: Optional[float] = None) -> dict:
    """Add Variant Manually (choice 2): the terminal's `_prompt_variant` fields, `filter_status` UNFILTERED."""
    if not isinstance(position, int) or isinstance(position, bool):
        raise ValueError("Position must be an integer.")
    for name, value in (("Chromosome/contig", chromosome), ("Reference allele", reference),
                        ("Alternative allele", alternative)):
        if not isinstance(value, str):
            raise ValueError(f"{name} must be text.")
    if quality is not None and not _is_number(quality):
        raise ValueError("Quality must be a number or empty.")
    variant = V.Variant(chromosome=chromosome, position=position, reference=reference, alternative=alternative,
                        quality=None if quality is None else float(quality), filter_status="UNFILTERED")
    view = _commit(V.synchronize_variant_fields(list(_workspace()["variants"]) + [variant]))
    _log("variants_add", {"chromosome": chromosome, "position": position, "reference": reference,
                          "alternative": alternative, "quality": quality})
    return _with(view, added=V.format_variant(variant))


_SELECTED = object()  # `record` not given: the selected record (every live call, and a log written before `record`)


def _record_sequence(record: Any) -> str:
    """The sequence of record `record` as `_select_record` gives it to the pipeline (RNA read as DNA); "" for None."""
    if record is None:
        return ""
    records = _session.session.records
    if not isinstance(record, int) or isinstance(record, bool) or not 0 <= record < len(records):
        raise ValueError(f"No record with index {record}.")
    sequence = records[record].sequence
    return sequence.replace("U", "T") if records[record].alphabet == "RNA" else sequence


def _contig_map(contig: Optional[str], variants: list, notes: list[str], sequence: str) -> dict:
    """The terminal's `_prompt_contig_reference` with the answer given: the contig of the VCF mapped onto the record's
    sequence, or nothing (with the terminal's NOTE where it prints one)."""
    if not sequence:
        notes.append(NO_SEQUENCE)
        return {}
    if not contig:
        return {}
    if contig not in {v.chromosome for v in variants}:
        notes.append(f"Contig '{contig}' is not in the VCF; no mapping used.")
        return {}
    return {contig: sequence}


@register("variants_normalize")
def variants_normalize(contig: Optional[str] = None, record: Any = _SELECTED) -> dict:
    """Normalize Variants (choice 3): REF check and left-alignment against the selected record's pipeline sequence for
    the chosen contig of the VCF; without one the variants are only trimmed.

    The log keeps the record the step ran against (`record`, its index or None). A replay passes it back: the step then
    uses that record's sequence and maps the variants onto the pipeline only when it is the selected record and no
    record was selected since (the step's epoch is the current one), so the replayed state equals the live one after a
    later record switch, even one back to the same record (which drops the mapping with the old pipeline)."""
    variants = _require_variants()
    if contig is not None and not isinstance(contig, str):
        raise ValueError("contig must be text or empty.")
    selected = _session.session.selected_index
    if record is _SELECTED:
        record = selected
    pipeline = _session.session.pipeline
    live = record == selected and pipeline is not None and _live()
    sequence = pipeline.context.sequence if live else _record_sequence(record)
    notes: list[str] = []
    contig_map = _contig_map(contig, variants, notes, sequence)
    reference_check = None
    if contig_map:
        check = V.check_reference_alleles(variants, contig_map)
        reference_check = {key: check[key] for key in ("checked", "mismatched", "not_checked")}
    working = V.synchronize_variant_fields(V.normalize_variants(variants, contig_references=contig_map or {}))
    mapped = None
    if contig_map and live and hasattr(pipeline.context, "set_mapped_variants"):
        mapped = next(iter(contig_map))
        pipeline.context.set_mapped_variants(mapped, working)
        notes.append(f"The variants of {mapped} are kept for this sequence; later primer and guide designs on it are "
                     "checked against them.")
    view = _commit(working)
    _log("variants_normalize", {"contig": contig, "record": record})
    without = sum("REFERENCE_CONTIG_NOT_FOUND" in v.annotation.get("validation_flags", []) for v in working)
    return _with(view, reference_check=reference_check, with_reference=len(working) - without,
                 without_reference=without, mapped_contig=mapped, notes=notes)


def _criteria(criteria: Any) -> dict:
    """The `VariantFilter` fields of a filter dialog, checked field by field (an unknown key names itself)."""
    if not isinstance(criteria, dict):
        raise ValueError("criteria must be an object of filter fields.")
    known = {field.name for field in dataclasses.fields(V.VariantFilter)}
    for key, value in criteria.items():
        if key not in known:
            raise ValueError(f"Unknown filter field: {key}.")
        if key in NUMBER_FIELDS and value is not None and not _is_number(value):
            raise ValueError(f"{key} must be a number or empty.")
        if key in COUNT_FIELDS and value is not None and (not isinstance(value, int) or isinstance(value, bool)):
            raise ValueError(f"{key} must be a whole number or empty.")
        if key in FLAG_FIELDS and not isinstance(value, bool):
            raise ValueError(f"{key} must be true or false.")
        if key in SET_FIELDS and value is not None and (
                not isinstance(value, list) or not all(isinstance(item, str) for item in value)):
            raise ValueError(f"{key} must be a list of text values or empty.")
    return {key: set(value) if key in SET_FIELDS and value is not None else value for key, value in criteria.items()}


def _filter_view(criteria: dict) -> dict:
    """The filter of the working set as a ResultView; the filter view is kept (the set itself is not changed)."""
    variants = _require_variants()
    result = api.filter_variants(variants, **_criteria(criteria))
    _workspace()["filtered"] = result.data
    result_id = _session._keep_result("variant_filter", result)
    passed = [_item(v) for v in result.data.passed]
    failed = [_item(v, reasons=list(result.data.reasons.get(v.key, []))) for v in result.data.failed]
    _session.session.extras[result_id] = {"passed": passed, "failed": failed}
    return result_view(result, result_id, {"passed": _first(passed), "failed": _first(failed)})


@register("variants_filter")
def variants_filter(criteria: dict) -> dict:
    """Filter Variants (choice 4): `VariantFilter` fields; the filter view is kept, the set itself is not changed."""
    _require_variants()
    shown = _filter_view(criteria)
    _log("variants_filter", {"criteria": dict(criteria)})
    return _with(_view(), filter=shown)


@register("variants_state")
def variants_state() -> dict:
    """The working set as the page finds it again after a reload, a cancel or a record switch: the analysis, the filter
    view (served again from the logged criteria of the filter that made it), the VCF's contigs as the terminal lists
    them (sorted), the contig mapped onto the selected record and the engine's default `VariantFilter` fields (the
    filter form's start values). Nothing is logged and nothing is analyzed again."""
    workspace = _workspace()
    view = _view()
    criteria = None
    shown = None
    if workspace["variants"] and workspace["filtered"] is not None:
        # Only filters follow the step that made the view (a load, an added variant or a normalization drops it).
        criteria = next((step["args"]["criteria"] for step in reversed(workspace["log"])
                         if step["op"] == "variants_filter"), None)
        if criteria is not None:
            shown = _filter_view(criteria)
    pipeline = _session.session.pipeline
    mapping = None
    if pipeline is not None and hasattr(pipeline.context, "variants_for_sequence"):
        mapping = pipeline.context.variants_for_sequence(pipeline.context.sequence)
    return _with(view, filter=shown, criteria=None if criteria is None else dict(criteria),
                 contigs=sorted({v.chromosome for v in workspace["variants"]}),
                 mapped_contig=mapping["contig"] if mapping else None,
                 filter_defaults=to_jsonable(V.VariantFilter()))


@register("variants_analyze")
def variants_analyze() -> dict:
    """Analyze Variants (choice 6): the analysis of the working set, as every call returns it."""
    _require_variants()
    return _with(_view())


@register("variants_statistics")
def variants_statistics() -> dict:
    """Variant Statistics (choice 5): `calculate_variant_statistics` of the working set."""
    variants = _require_variants()
    return _with(_view(), statistics=to_jsonable(V.calculate_variant_statistics(variants)))


@register("variants_cohort")
def variants_cohort() -> dict:
    """Cohort / Sample Analysis (choice 8): `calculate_cohort_summary` of the working set. The prevalence and sample
    lists are `{"total", "first"}`; the analysis view pages the same lists."""
    variants = _require_variants()
    cohort = to_jsonable(V.calculate_cohort_summary(variants))
    cohort["variant_prevalence"] = _first([[key, count] for key, count in cohort["variant_prevalence"].items()])
    cohort["sample_summaries"] = _first(cohort["sample_summaries"])
    return _with(_view(), cohort=cohort)


@register("variants_compare")
def variants_compare(filename: str, text: str) -> dict:
    """Compare Variant Sets (choice 7): the working set against a second VCF text; neither set is changed."""
    variants = _require_variants()
    right, _metadata, _samples, _skipped = _parse(filename, text, True, "No second VCF set supplied.")
    result = api.compare_variant_sets(variants, right)
    result_id = _session._keep_result("variant_comparison", result)
    lists = {name: [_item(v) for v in getattr(result.data, name)] for name in ("only_in_left", "only_in_right", "shared")}
    _session.session.extras[result_id] = lists
    shown = {**to_jsonable({key: getattr(result.data, key) for key in ("left_count", "right_count", "shared_count",
                                                                        "jaccard_similarity")}),
             **{name: _first(items) for name, items in lists.items()}}
    return _with(_view(), comparison=result_view(result, result_id, shown))


@register("variants_export")
def variants_export(fmt: str) -> dict:
    """Export VCF / Export TSV (choices 9 and 10): the terminal's default file name and the text, which stays in the
    worker (`text_result_id`, `text` = `{"total", "first"}`; the page reads it through `text_window`, field `text`)."""
    variants = _require_variants()
    if fmt not in ("vcf", "tsv"):
        raise ValueError(f"Unknown variant export format: {fmt!r} (use 'vcf' or 'tsv').")
    workspace = _workspace()
    text = api.export_variants(variants, fmt, metadata=workspace["metadata"], sample_names=workspace["samples"])
    return _with(_view(), filename=f"synapse_variants.{fmt}", **_session._keep_text("variants_export", text))


@register("variants_report")
def variants_report() -> dict:
    """Full Variant Report (choice 11): `build_variant_report(result, max_variants=100)` of the analysis; its text is
    `{"total", "first"}` and read through `text_window` (field `report_text`)."""
    _require_variants()
    view = _view()
    analysis = _current["result"]
    text = V.build_variant_report(analysis.data, max_variants=100)
    result = AnalysisResult(module="variant_report", data={"report_text": text},
                            input_sequence_sha256=analysis.input_sequence_sha256,
                            input_description=analysis.input_description)
    result_id = _session._keep_result("variant_report", result)
    return _with(view, report={"result_id": result_id, "text": _first(text)})


@register("variants_self_test")
def variants_self_test() -> dict:
    """Run Variant Self-Test (choice 12): the engine's own checks, in its order."""
    tests = V.run_variant_analysis_self_test()
    return {"tests": [{"name": name, "passed": bool(passed)} for name, passed in tests.items()],
            "passed": sum(1 for passed in tests.values() if passed), "total": len(tests)}


def replay(log: Any) -> list[str]:
    """Replays a stored log on the (just reset) session; the list of WARNINGs for `restore`.

    Only the steps that still matter run: the last load and what follows it (a load replaces the whole set), and a
    filter only when it is the last step (any later step drops its view); the filter view is built once. Each step runs
    in the selection epoch it was logged in (`_live`). A step that fails stops the replay, because each step builds on
    the one before; the steps before it stay replayed, and the failed step and the untried ones after it stay in the
    log, so the next autosave does not lose them (a new load clears them)."""
    global _replay_epoch
    if log is None:
        return []
    if not isinstance(log, list):
        return ["The variant set could not be fully restored (step 1: log)."]
    first = max((number for number, step in enumerate(log) if isinstance(step, dict) and step.get("op") == "variants_load"),
                default=0)
    for number in range(first, len(log)):
        step = log[number]
        op = step.get("op") if isinstance(step, dict) else None
        if op == "variants_filter" and number != len(log) - 1:
            continue
        try:
            if op not in REPLAYED:
                raise ValueError(f"Not a replayable call: {op}")
            epoch = step.get("epoch")
            _replay_epoch = epoch if isinstance(epoch, int) and not isinstance(epoch, bool) else None
            REGISTRY[op](**step.get("args", {}))
        except Exception:  # noqa: BLE001 - any failing step is the same WARNING
            _workspace()["log"].extend(log[number:])
            return [f"The variant set could not be fully restored (step {number + 1}: {op})."]
        finally:
            _replay_epoch = None
    return []


@register("variants_in_binding_sites")
def variants_in_binding_sites(result_id: str, top_n: int = 5) -> Optional[dict]:
    """The terminal's variant check after a primer or guide design (`ui/variant_check.py` `print_variant_check`): the
    variants of the contig mapped onto the selected record that fall into the binding sites of the top `top_n` designs
    of the result `result_id`. The designs run on the selected record's pipeline sequence, so a mapping exists for them
    only while that record's pipeline holds one (`variants_for_sequence`); None when it does not. A CRISPR design restricted
    to the selected ORF is not checked either: the terminal passes it the ORF's sequence, not the mapped one, so its
    positions are not those of the VCF (the terminal checks only designs on the mapped sequence itself)."""
    result = _session.session.results.get(result_id)
    if result is None:
        raise ValueError(f"No result with id {result_id}.")
    if result.module not in ("primer", "crispr"):
        raise ValueError("The binding-site check needs a primer or CRISPR design result.")
    if not isinstance(top_n, int) or isinstance(top_n, bool) or top_n < 1:
        raise ValueError("The number of designs must be a whole number of at least 1.")
    if result.module == "crispr" and result.parameters.get("orf_restricted"):
        return None
    pipeline = _session.session.pipeline
    lookup = getattr(getattr(pipeline, "context", None), "variants_for_sequence", None)
    mapping = lookup(pipeline.context.sequence) if callable(lookup) else None
    if mapping is None:
        return None
    findings = api.cross_check_variants(result, mapping["variants"], chromosome=mapping["contig"], top_n=top_n)
    noun = "primer pairs" if result.module == "primer" else "guides"
    return {"contig": mapping["contig"], "variants_on_contig": len(mapping["variants"]),
            "designs_checked": f"top {top_n} {noun}", "findings": to_jsonable(findings)}
