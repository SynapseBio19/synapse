# SPDX-License-Identifier: AGPL-3.0-or-later
"""The CRISPR module (Limited): the terminal's Target Discovery on the selected record, nothing beyond it.

The bridge calls one engine function, `core.api.design_crispr_guides`, and reads one constant of `analyses.crispr`,
`SYSTEM_DEFINITIONS` (the registry behind the terminal's "Supported Systems"). It runs the engine's default design:
no GC limits typed in, no mutation targets, no local reference sequences (those entries are terminal only; inventory:
docs/superpowers/plans/2026-12-02-web-03-inventory.md, section CRISPR). The candidate list and the target sequence stay
in the worker: the view carries `{"total", "first"}` and the page reads the rest through `page`.

Positions: every position of a candidate and of the region is 1-based and inclusive on the record's forward strand,
as the engine writes it; the view does not convert any.
"""

from __future__ import annotations

from analyses.crispr import SYSTEM_DEFINITIONS
from core import api
from core.alphabets import DNA
from core.report import to_jsonable

from . import session as _session
from .dispatch import register
from .modules_rna import _first, _replace
from .views import result_view

NO_ORF_SELECTED = "No ORF has been selected.\nPlease run ORFs first and select an ORF."

# What the view reshapes into {"total", "first"}: the candidates, and the target sequence (the whole record, or the ORF).
CANDIDATES = "candidates"
TEXTS = ("region.sequence",)


@register("crispr_systems")
def crispr_systems() -> dict:
    """Read-only: the engine's CRISPR systems with their descriptions (menu entry 13, "Supported Systems"), in the
    engine's order. Needs no record."""
    return {"systems": [
        {"name": name, "description": entry["description"], "enzyme_family": entry["enzyme_family"],
         "pam": entry["pam"], "guide_length": entry["guide_length"], "pam_side": entry["pam_side"]}
        for name, entry in SYSTEM_DEFINITIONS.items()
    ]}


@register("run_crispr")
def run_crispr(system: str = "SpCas9", use_selected_orf: bool = False) -> dict:
    """Target Discovery on the selected record with `system`; with `use_selected_orf` only the selected ORF's region,
    as the terminal's menu does when it is opened with an ORF. A record that is not DNA gets the engine's refusal."""
    record = _session._require_record()
    if not isinstance(system, str):
        raise ValueError("The CRISPR system must be text.")
    if not isinstance(use_selected_orf, bool):
        raise ValueError("use_selected_orf must be true or false.")
    selected_orf = None
    if use_selected_orf:
        selected_orf = _session.session.pipeline.context.selected_orf
        # A record that is not DNA is refused by the engine (in its own words) before the ORF matters.
        if selected_orf is None and record.alphabet == DNA:
            raise ValueError(NO_ORF_SELECTED)
    result = api.design_crispr_guides(record, system=system, selected_orf=selected_orf)
    _session._store(result)
    result_id = _session._keep_result("crispr", result)
    design = result.data
    shown = to_jsonable(design)
    # The page reads the candidates through `page`; they are converted once and served from `session.extras`.
    _session.session.extras[result_id] = {CANDIDATES: shown[CANDIDATES]}
    shown = _replace(shown, [CANDIDATES], _first)
    for path in TEXTS:
        shown = _replace(shown, path.split("."), _first)
    # Values of the terminal's report that `asdict` leaves out (properties of the result).
    shown["candidate_count"] = design.candidate_count
    shown["high_quality_count"] = design.high_quality_count
    key = _session.session.selected_orf_key
    shown["selected_orf"] = _session._selected_orf_view(key) if selected_orf is not None and key else None
    return result_view(result, result_id, shown)
