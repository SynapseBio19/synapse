# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Mutation module: the terminal's mutation menu (compare, coding consequences, report, self-test).

The bridge calls `core.api` (`compare_sequences`, `coding_consequences`), which wrap the same engine calls the terminal
makes, over two loaded records of any file. The mutations and the two rows of the alignment stay in the worker: the view
carries the list as `{"total", "first"}` and the texts the same way, and the page reads the rest through `page` /
`text_window`. Every position in a view is the engine's own (inventory: docs/superpowers/plans/2026-12-02-web-03-inventory.md,
section Mutation).

Differences from the terminal, by design: the terminal stores `last_result.to_dict()` under "mutation" and then changes
`last_result` in place when it runs the coding analysis; the web stores the engine's `AnalysisResult` (the pipeline's own
type) and keeps the comparison as it was, the coding run being a result of its own (`mutation_coding`).
"""

from __future__ import annotations

from typing import Any, Optional

from analyses.mutation import (build_mutation_report, hgvs_c_allele, mutation_hgvs_c, mutation_hgvs_p,
                               run_mutation_self_test)
from core import api
from core.models import AnalysisResult
from core.report import to_jsonable

from . import session as _session
from .dispatch import register
from .modules_rna import MAX_SHOWN, _first, _reshape
from .views import result_view

NO_COMPARISON = "Run a sequence comparison first."
# What grows with the sequences: the mutations, and the two rows of the alignment.
MUTATION_LISTS = ("mutations",)
MUTATION_TEXTS = ("aligned_reference", "aligned_variant")

# The comparison the page works on now: its result id and object (so a result the session dropped is not current), the
# two record indexes it compared and, once the coding analysis has run on it, that result.
_current: dict[str, Any] = {}
_session.RESET_HOOKS.append(_current.clear)  # a reset or a restore starts without a comparison


def _index(value: Any) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or not 0 <= value < len(_session.session.records):
        raise ValueError(f"No record with index {value}.")
    return value


def _name(record: Any) -> str:
    # The terminal's header for a record: its description, else its identifier.
    return record.description or record.identifier


def _record_view(index: int) -> dict:
    record = _session.session.records[index]
    return {"index": index, "identifier": record.identifier, "length": record.length,
            "sha256": record.sequence_sha256}


def _comparison() -> dict:
    """The current comparison, or the terminal's NOTE as the input error."""
    if not _current or _session.session.results.get(_current["result_id"]) is not _current["result"]:
        raise ValueError(NO_COMPARISON)
    return _current


def _shown(data: Any, prefix: str = "") -> Any:
    shown = to_jsonable(data)
    return _reshape(shown, [prefix + path for path in MUTATION_LISTS], proteins=[prefix + path for path in MUTATION_TEXTS])


def _with_hgvs(shown: dict, comparison: Any, result_id: str, prefix: str = "") -> None:
    """Adds the engine's HGVS texts to the mutations of a shown comparison (`shown` is the comparison's view dict).

    Each mutation gets `hgvs_c` and `hgvs_p` exactly as `analyses._mutation.reporting.format_mutation` computes them
    (the ungapped reference as `build_mutation_report` passes it; `hgvs_p` only when the mutation has an effect), and
    the view gets `hgvs_allele`. The items are served from `session.extras`, so `page` carries the keys too.
    """
    reference = comparison.aligned_reference.replace("-", "") or None
    items = []
    for mutation in comparison.mutations:
        item = to_jsonable(mutation)
        item["hgvs_c"] = mutation_hgvs_c(mutation, reference)
        item["hgvs_p"] = mutation_hgvs_p(mutation) if mutation.effect else None
        items.append(item)
    shown["mutations"] = {"total": len(items), "first": items[:MAX_SHOWN]}
    shown["hgvs_allele"] = hgvs_c_allele(comparison.mutations, reference) if comparison.mutations and reference else None
    _session.session.extras[result_id] = {prefix + "mutations": items}


@register("run_mutation")
def run_mutation(reference_index: int, variant_index: int) -> dict:
    """Compare Sequences: two loaded records (any file) compared as the terminal's choice 1 does. A protein record is
    refused by the engine in its own words."""
    _session._require_record()
    reference, variant = _index(reference_index), _index(variant_index)
    records = _session.session.records
    # `api.compare_sequences` returns the statistics the terminal recomputes after the comparison (inventory, Mutation).
    result = api.compare_sequences(records[reference], records[variant], reference_name=_name(records[reference]),
                                   variant_name=_name(records[variant]))
    _session._store(result)
    result_id = _session._keep_result("mutation", result)
    _current.clear()
    _current.update(result_id=result_id, result=result, reference=reference, variant=variant, coded=None)
    data = _shown(result.data)
    _with_hgvs(data, result.data, result_id)
    data["reference_record"], data["variant_record"] = _record_view(reference), _record_view(variant)
    return result_view(result, result_id, data)


@register("run_coding")
def run_coding(use_selected_orf: bool = True, reference_cds: Optional[str] = None,
               variant_cds: Optional[str] = None) -> dict:
    """Coding Consequence Analysis of the current comparison (the terminal's choice 3). The selected ORF gives the CDS
    only when the reference is the selected record (the terminal: the loaded sequence)."""
    current = _comparison()
    for name, value in (("reference_cds", reference_cds), ("variant_cds", variant_cds)):
        if value is not None and not isinstance(value, str):
            raise ValueError(f"{name} must be text.")
    selected_orf = None
    if use_selected_orf is True and current["reference"] == _session.session.selected_index:
        selected_orf = _session.session.pipeline.context.selected_orf
    result = api.coding_consequences(current["result"], reference_cds=reference_cds or None,
                                     variant_cds=variant_cds or None, selected_orf=selected_orf)
    _session._store(result)
    result_id = _session._keep_result("mutation_coding", result)
    current["coded"] = result
    data = _shown(result.data, "comparison.")
    _with_hgvs(data["comparison"], result.data["comparison"], result_id, "comparison.")
    data["reference_record"], data["variant_record"] = _record_view(current["reference"]), _record_view(current["variant"])
    return result_view(result, result_id, data)


@register("mutation_report")
def mutation_report(include_coding: bool = True) -> dict:
    """The report of the current comparison with the global alignment (the terminal's choice 4); it carries the coding
    analysis once the coding run has made one, as the terminal's changed `last_result` does. The page asks for
    `include_coding=False` when that coding run read an ORF that is no longer the selected one, so the report does not
    present it as current."""
    current = _comparison()
    if not isinstance(include_coding, bool):
        raise ValueError("include_coding must be true or false.")
    coded = current["coded"] if include_coding else None
    comparison = coded.data["comparison"] if coded is not None else current["result"].data
    text = build_mutation_report(comparison, include_alignment=True)
    result = AnalysisResult(module="mutation_report", data={"report_text": text},
                            input_sequence_sha256=current["result"].input_sequence_sha256,
                            input_description=current["result"].input_description)
    result_id = _session._keep_result("mutation_report", result)
    return {"result_id": result_id, "text": _first(text)}


@register("mutation_self_test")
def mutation_self_test() -> dict:
    """Run Mutation Self-Test: the engine's own checks, in its order."""
    tests = run_mutation_self_test()
    return {"tests": [{"name": name, "passed": bool(passed)} for name, passed in tests.items()],
            "passed": sum(1 for passed in tests.values() if passed), "total": len(tests)}
