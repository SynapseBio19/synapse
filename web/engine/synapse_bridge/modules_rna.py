# SPDX-License-Identifier: AGPL-3.0-or-later
"""The RNA module: the terminal's RNA analysis of the selected ORF or the selected DNA.

The source is the pipeline's (`get_rna_source_dna`: the selected ORF, else the selected DNA) with the selected
ORF's genetic code, as `ui/rna_menu.py` analyses it. Lists and texts that grow with the sequence stay in the
worker: the view carries `{"total", "first"}` and the page reads the rest through `page` / `text_window`
(inventory: docs/superpowers/plans/2026-11-30-web-02-inventory.md, section RNA).
"""

from __future__ import annotations

from typing import Any, Callable, Optional

from analyses.rna import RNA_AMBIGUOUS_CODES, create_rna_preview, orf_genetic_code
from core import api
from core.models import AnalysisResult
from core.report import to_jsonable

from . import session as _session
from .dispatch import register
from .views import result_view

MAX_SHOWN = 500
ORF_SOURCE = "Selected ORF"

# Lists that grow with the sequence length ("*" stands for every item of a list).
RNA_LISTS = (
    "gc_profile", "complexity_profile", "homopolymers", "poly_a", "poly_u",
    "structure.hairpins", "structure.homopolymers", "start_stop.starts", "start_stop.stops",
    "ambiguity.ambiguous_positions", "quality.invalid_positions", "codon_usage.ambiguous_codons",
    "translation_frames.frames.*.codons", "translation_frames.best_frame.codons",
)
# Texts as long as the input; the view also gets the terminal's preview (create_rna_preview).
RNA_SEQUENCES = ("rna", "complement", "reverse_complement")
# Translated frames: as long as the distance to the first stop codon.
RNA_PROTEINS = ("translation_frames.frames.*.protein", "translation_frames.best_frame.protein")


def _replace(node: Any, parts: list[str], convert: Callable[[Any], Any]) -> Any:
    """A copy of `node` with the value at `parts` replaced by `convert(value)`; everything off the path is
    shared, nothing is mutated. A path that is absent (or None) is left as it is."""
    if not parts:
        return convert(node)
    head, rest = parts[0], parts[1:]
    if isinstance(node, dict) and node.get(head) is not None:
        copy = dict(node)
        copy[head] = _replace(node[head], rest, convert)
        return copy
    if head == "*" and isinstance(node, (list, tuple)):
        return [_replace(item, rest, convert) for item in node]
    return node


def _first(value: Any) -> dict:
    return {"total": len(value), "first": value[:MAX_SHOWN]}


def _sequence(value: str) -> dict:
    return {**_first(value), "preview": create_rna_preview(value)}


def _reshape(data: Any, lists=(), sequences=(), proteins=()) -> Any:
    for paths, convert in ((lists, _first), (sequences, _sequence), (proteins, _first)):
        for path in paths:
            data = _replace(data, path.split("."), convert)
    return data


def _source() -> tuple[Any, str, dict, int]:
    """(what to analyse, source label, api keywords, genetic code), as the terminal resolves it."""
    record = _session._require_record()
    pipeline = _session.session.pipeline
    dna, label = pipeline.get_rna_source_dna()
    if label == ORF_SOURCE:
        # The ORF's coding sequence (DNA alphabet) with the genetic code it was found with.
        return dna, label, {"sequence_type": "DNA"}, orf_genetic_code(pipeline.context.selected_orf)
    # The selected DNA is the record itself (the pipeline holds it in the DNA alphabet); passing the record
    # keeps its declared type and lets the engine refuse a protein in its own words.
    return record, label, {}, orf_genetic_code(None)


def _source_dna() -> str:
    return _session.session.pipeline.get_rna_source_dna()[0]


def _whole_number(name: str, value: Any) -> None:
    if not isinstance(value, int) or isinstance(value, bool) or value < 1:
        raise ValueError(f"{name} must be a whole number of at least 1.")


@register("run_rna")
def run_rna(profile_window: int = 100, profile_step: int = 1) -> dict:
    _whole_number("profile_window", profile_window)
    _whole_number("profile_step", profile_step)
    source, label, keywords, genetic_code = _source()
    result = api.analyze_rna(source, profile_window=profile_window, profile_step=profile_step,
                             genetic_code=genetic_code, **keywords)
    _session._store(result)
    result_id = _session._keep_result("rna", result)
    _session.session.params["rna"] = {"profile_window": profile_window, "profile_step": profile_step}
    data = _reshape(result.data, RNA_LISTS, RNA_SEQUENCES, RNA_PROTEINS)
    key = _session.session.selected_orf_key
    data["source_label"] = label
    data["selected_orf"] = _session._selected_orf_view(key) if label == ORF_SOURCE and key else None
    codes = result.data["ambiguity"].get("ambiguous_counts") or {}
    data["iupac_meanings"] = {code: RNA_AMBIGUOUS_CODES[code] for code in codes}
    data["dna_preview"] = create_rna_preview(_source_dna())
    return result_view(result, result_id, data)


def _current_rna(result: AnalysisResult, genetic_code: int) -> Optional[tuple[str, AnalysisResult]]:
    """The module's current RNA result if it analysed the same sequence with the same genetic code."""
    for result_id, held in _session.session.results.items():
        if (result_id.startswith("rna-") and held.input_sequence_sha256 == result.input_sequence_sha256
                and held.parameters.get("genetic_code") == genetic_code):
            return result_id, held
    return None


@register("rna_structure")
def rna_structure(temperature: float = 37.0) -> dict:
    """The engine's MFE structure (ViennaRNA; `available: False` with its reason where it is absent, as in
    Pyodide) and the hairpin screen of the RNA analysis of the same source.

    `hairpin_screen` names the RNA result whose `structure.hairpins` the page reads through `page`. Without a
    current RNA result for this source, the RNA analysis runs first (with its stored settings) and becomes the
    module's current RNA result.
    """
    if isinstance(temperature, bool) or not isinstance(temperature, (int, float)):
        raise ValueError("temperature must be a number.")
    source, label, keywords, genetic_code = _source()
    result = api.rna_secondary_structure(source, temperature=temperature, **keywords)
    _session._store(result)
    result_id = _session._keep_result("rna_structure", result)
    current = _current_rna(result, genetic_code)
    if current is None:
        run_rna(**(_session.session.params.get("rna") or {}))
        current = _current_rna(result, genetic_code)
    rna_id, rna_result = current
    hairpins = rna_result.data["structure"]["hairpins"]
    # The dot-bracket `structure` stays whole: the engine folds at most DEFAULT_MAX_LENGTH (3,000) nt.
    data = _reshape(result.data, lists=("hairpin_candidates",))
    data["source_label"] = label
    data["hairpin_screen"] = {"result_id": rna_id, "field": "structure.hairpins",
                              "total": len(hairpins), "first": to_jsonable(hairpins[:MAX_SHOWN])}
    return result_view(result, result_id, data)


# The store's run("rna_structure", params) calls run_rna_structure.
register("run_rna_structure")(rna_structure)
