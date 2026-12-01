# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Restriction & cloning module: the terminal's restriction analysis, digest & gel and cloning dialogs.

The terminal runs on the selected record (restriction) or on the selected record as vector and another record as
insert (cloning). The bridge calls `core.api` (`restriction_analysis`, `restriction_digest`, `plan_cloning`,
`design_cloning`, `evaluate_cloning`), which wrap the same engine calls the terminal makes, and adds only what the
terminal's views print besides the engine's data. RNA records are refused by `core.api` (restriction enzymes cut
DNA); the terminal reads such a record in the DNA alphabet. Lists and texts that grow with a molecule stay in the
worker: the view carries `{"total", "first"}` and the page reads the rest through `page` / `text_window`
(inventory: docs/superpowers/plans/2026-11-30-web-02-inventory.md, section Restriction & cloning).
"""

from __future__ import annotations

from typing import Any, Optional, Sequence

from analyses.cloning import get_design_reasons
from analyses.restriction import get_gel_band_prediction, type_iis_cut_offsets
from core import api
from data.restriction_enzymes import (
    ENZYME_DATABASE_VERSION,
    RESTRICTION_ENZYMES,
    TYPE_IIS_DATABASE_VERSION,
    TYPE_IIS_ENZYMES,
    get_restriction_enzyme,
)

from . import session as _session
from .dispatch import register
from .modules_rna import _first, _reshape
from .views import result_view

# Restriction overview, map and report: lists that grow with the sequence ("*" stands for every item of a list or
# dict). Enzyme lists (enzymes, unique cutters, non-cutters, recommended pairs) hold at most one entry per enzyme.
ANALYSIS_LISTS = (
    "restriction_map", "enzyme_results.*.sites", "digest.cuts", "digest.cut_positions", "digest.fragments",
    "digest.possible_cuts", "gel_bands", "internal_sites.*.positions", "sequence_status.ambiguous_positions",
    "sequence_status.invalid_positions",
)
ANALYSIS_TEXTS = ("sequence_status.sequence",)
# Digest & gel: the engine's digest.
DIGEST_LISTS = ("cuts", "cut_positions", "fragments", "possible_cuts")

_SITE_LISTS = ("sites", "possible_sites", "site_matches")
_VALIDATION_LISTS = ("invalid_positions", "invalid_symbols", "ambiguous_symbols")
_VALIDATION_TEXTS = ("vector_validation.sequence", "insert_validation.sequence")


def _strategy_lists(prefix: str = "") -> list[str]:
    """The lists of one strategy record that grow with a molecule, below `prefix`."""
    paths: list[str] = []
    for molecule in ("vector", "insert"):
        for side in ("left", "right"):
            paths += [f"{molecule}_definition.{side}_analysis.{name}" for name in _SITE_LISTS]
        paths.append(f"{molecule}_internal_sites.additional_sites")
        paths += [f"digest.{molecule}.{name}" for name in ("cuts", "unique_cut_positions", "fragments")]
    return [prefix + path for path in paths]


_VALIDATION_PATHS = [f"{molecule}_validation.{name}" for molecule in ("vector", "insert") for name in _VALIDATION_LISTS]
# The planner's site diagnostics when no strategy is found: one row per enzyme, with its site positions.
_DIAGNOSTIC_LISTS = [f"diagnostics.{molecule}.enzyme_diagnostics.*.{name}" for molecule in ("vector", "insert")
                     for name in ("sites", "possible_sites")]
# The planner: the best strategy, the ranked ones and every valid one, then the lists of the result itself.
PLANNER_LISTS = tuple(
    _strategy_lists("best.") + _strategy_lists("strategies.*.") + _strategy_lists("valid_strategies.*.")
    + ["strategies", "valid_strategies"] + _VALIDATION_PATHS + _DIAGNOSTIC_LISTS
)
EVALUATION_LISTS = tuple(_strategy_lists() + _VALIDATION_PATHS)
DESIGN_LISTS = tuple([f"{molecule}.{name}" for molecule in ("vector", "insert") for name in _SITE_LISTS]
                     + _VALIDATION_PATHS)


def _enzyme_item(name: str, entry: dict) -> dict:
    return {
        "name": name,
        "recognition_sequence": entry["recognition_sequence"],
        "cut_top": entry["cut_top"],
        "cut_bottom": entry["cut_bottom"],
        "overhang_type": entry["overhang_type"],
        "overhang_length": entry["overhang_length"],
        "is_blunt": entry["is_blunt"],
        "methylation_note": entry.get("methylation_note"),
    }


@register("enzymes")
def enzymes() -> dict:
    """The engine's enzyme database: Type II (all the terminal's analyses), Type IIS (the digest only)."""
    type_iis = []
    for name, entry in TYPE_IIS_ENZYMES.items():
        item = _enzyme_item(name, entry)
        # The "(n/m)" of the terminal's list: cut positions counted from the end of the recognition site.
        item["cut_offsets"] = list(type_iis_cut_offsets(entry))
        type_iis.append(item)
    return {
        "type_ii": [_enzyme_item(name, entry) for name, entry in RESTRICTION_ENZYMES.items()],
        "type_iis": type_iis,
        "database_version": ENZYME_DATABASE_VERSION,
        "type_iis_database_version": TYPE_IIS_DATABASE_VERSION,
    }


def _enzyme_names(names: Any) -> Optional[list[str]]:
    if names is None:
        return None
    if not isinstance(names, (list, tuple)) or not all(isinstance(name, str) for name in names):
        raise ValueError("enzymes must be a list of enzyme names.")
    return [name.strip() for name in names]


@register("run_restriction_analysis")
def run_restriction_analysis(enzymes: Optional[Sequence[str]] = None, topology: Optional[str] = None) -> dict:
    """Restriction Overview, Restriction Map and Complete Restriction Report of the selected record. It is its own
    run (separate from the digest), with no size limit; a cancel restarts the engine."""
    record = _session._require_record()
    result = api.restriction_analysis(record, _enzyme_names(enzymes), topology=topology)
    _session._store(result)
    result_id = _session._keep_result("restriction_analysis", result)
    data = _reshape(result.data, ANALYSIS_LISTS, proteins=ANALYSIS_TEXTS)
    return result_view(result, result_id, data)


@register("run_digest")
def run_digest(enzymes: Sequence[str], topology: Optional[str] = None, include_possible: bool = False) -> dict:
    """Digest & Gel Analysis of the selected record: the engine's digest, its gel bands and what the terminal
    prints beside them (methylation notes, the Type IIS cut table)."""
    names = _enzyme_names(enzymes)
    if not names:
        raise ValueError("Please select at least 1 enzyme(s).")
    record = _session._require_record()
    result = api.restriction_digest(record, names, topology=topology, include_possible=bool(include_possible))
    _session._store(result)
    result_id = _session._keep_result("restriction", result)
    data = _reshape(result.data, DIGEST_LISTS)
    # The terminal's gel bands: get_gel_band_prediction(digest), largest first.
    bands = get_gel_band_prediction(result.data)
    # Its Type IIS cut table: the cuts that carry a strand.
    iis_cuts = [cut for cut in result.data["cuts"] if "strand" in cut]
    data["gel_bands"], data["type_iis_cuts"] = _first(bands), _first(iis_cuts)
    # Both page through `page(result_id, "gel_bands" | "type_iis_cuts", ...)` like fields of the result.
    _session.session.extras[result_id] = {"gel_bands": bands, "type_iis_cuts": iis_cuts}
    notes = {name: (get_restriction_enzyme(name) or {}).get("methylation_note") for name in dict.fromkeys(names)}
    data["methylation_notes"] = {name: note for name, note in notes.items() if note}
    return result_view(result, result_id, data)


# The store's run("restriction") calls run_restriction.
register("run_restriction")(run_digest)


def _record_index(index: Any) -> int:
    if not isinstance(index, int) or isinstance(index, bool) or not 0 <= index < len(_session.session.records):
        raise ValueError(f"No record with index {index}.")
    return index


def _pair(vector_index: Any, insert_index: Any) -> tuple[Any, Any]:
    """The vector and the insert record (0-based bridge indexes, any file); the insert is another record."""
    _session._require_record()
    vector, insert = _record_index(vector_index), _record_index(insert_index)
    if vector == insert:
        raise ValueError("The insert must be another record than the vector.")
    return _session.session.records[vector], _session.session.records[insert]


def _record_view(index: int, record: Any, topology: str) -> dict:
    return {"index": index, "identifier": record.identifier, "length": record.length, "topology": topology}


_NO_REASONS = object()


def _cloning_view(result: Any, kind: str, vector_index: int, insert_index: int, lists: Sequence[str],
                  reasons: Any = _NO_REASONS) -> dict:
    _session._store(result)
    result_id = _session._keep_result(kind, result)
    data = _reshape(result.data, lists, proteins=_VALIDATION_TEXTS)
    records = _session.session.records
    data["vector_record"] = _record_view(vector_index, records[vector_index], result.parameters["vector_topology"])
    data["insert_record"] = _record_view(insert_index, records[insert_index], result.parameters["insert_topology"])
    if reasons is not _NO_REASONS:
        data["design_reasons"] = reasons
    return result_view(result, result_id, data)


@register("run_cloning")
def run_cloning(vector_index: int, insert_index: int, enzymes: Optional[Sequence[str]] = None, top_n: int = 5) -> dict:
    """The automatic cloning planner (best strategy and top strategies) for two loaded records."""
    if not isinstance(top_n, int) or isinstance(top_n, bool) or top_n < 1:
        raise ValueError("Please enter a positive integer.")
    vector, insert = _pair(vector_index, insert_index)
    result = api.plan_cloning(vector, insert, _enzyme_names(enzymes) or None, top_n=top_n)
    best = result.data.get("best")
    return _cloning_view(result, "cloning", vector_index, insert_index, PLANNER_LISTS,
                         reasons=get_design_reasons(best) if best is not None else None)


@register("run_cloning_design")
def run_cloning_design(vector_index: int, insert_index: int, vector_enzyme: str, insert_enzyme: str) -> dict:
    """Single-Enzyme Analysis ("Select enzyme"): the same enzyme opens the vector and cuts the insert."""
    vector, insert = _pair(vector_index, insert_index)
    result = api.design_cloning(vector, insert, vector_enzyme, insert_enzyme)
    return _cloning_view(result, "cloning_design", vector_index, insert_index, DESIGN_LISTS)


@register("run_cloning_evaluation")
def run_cloning_evaluation(vector_index: int, insert_index: int, vector_left: str, vector_right: str,
                           insert_left: str, insert_right: str) -> dict:
    """Two-Enzyme Strategy Analysis: one architecture of four enzymes, evaluated by the engine."""
    vector, insert = _pair(vector_index, insert_index)
    result = api.evaluate_cloning(vector, insert, vector_left, vector_right, insert_left, insert_right)
    return _cloning_view(result, "cloning_evaluation", vector_index, insert_index, EVALUATION_LISTS,
                         reasons=get_design_reasons(result.data))
