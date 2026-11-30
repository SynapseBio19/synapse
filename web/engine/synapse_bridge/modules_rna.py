# SPDX-License-Identifier: AGPL-3.0-or-later
"""The RNA module: the terminal's RNA analysis of the selected ORF or the selected DNA.

The source is the pipeline's (`get_rna_source_dna`: the selected ORF, else the selected DNA) with the selected
ORF's genetic code, as `ui/rna_menu.py` analyses it. Lists and texts that grow with the sequence stay in the
worker: the view carries `{"total", "first"}` and the page reads the rest through `page` / `text_window`
(inventory: docs/superpowers/plans/2026-11-30-web-02-inventory.md, section RNA).
"""

from __future__ import annotations

from dataclasses import replace
from typing import Any, Callable

from analyses.rna import (RNA_AMBIGUOUS_CODES, create_rna_preview, find_rna_hairpins, orf_genetic_code,
                          transcribe_rna)
from core import api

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


@register("rna_structure")
def rna_structure(temperature: float = 37.0) -> dict:
    """The engine's MFE structure (ViennaRNA; `available: False` with its reason where it is absent, as in
    Pyodide) and the hairpin screen of the same source.

    The screen is the RNA module's own (`find_rna_hairpins` on the transcribed source, the function behind
    `structure.hairpins` of `analyze_rna` and behind the hairpin screen of `rna_secondary_structure`). It is held
    under this result's own id as `hairpin_screen` and paged through it, so the structure never runs, replaces
    or depends on the RNA module's result, and a new RNA run never invalidates it.
    """
    if isinstance(temperature, bool) or not isinstance(temperature, (int, float)):
        raise ValueError("temperature must be a number.")
    source, label, keywords, _genetic_code = _source()
    result = api.rna_secondary_structure(source, temperature=temperature, **keywords)
    hairpins = find_rna_hairpins(transcribe_rna(_source_dna()))
    _session._store(result)  # the pipeline keeps the engine's own result
    # The session holds a copy with the screen, so `page(result_id, "hairpin_screen", ...)` reads it.
    held = replace(result, data={**result.data, "hairpin_screen": hairpins})
    result_id = _session._keep_result("rna_structure", held)
    # The dot-bracket `structure` stays whole: the engine folds at most DEFAULT_MAX_LENGTH (3,000) nt.
    data = _reshape(held.data, lists=("hairpin_candidates", "hairpin_screen"))
    data["source_label"] = label
    return result_view(result, result_id, data)


# The store's run("rna_structure", params) calls run_rna_structure.
register("run_rna_structure")(rna_structure)
