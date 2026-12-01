# SPDX-License-Identifier: AGPL-3.0-or-later
"""Labels and summaries of a protein analysis that the terminal views show.

Moved from ``ui/protein_menu.py`` (web plan 2, design §6.3a) so the browser
version shows the same values without re-implementing them; the terminal
calls these functions. The thresholds, labels and arithmetic are the
terminal's. What changed in the move: ``charge_interpretation`` and
``stability_interpretation`` take the values they need (the ``charges`` dict,
the instability index) instead of the whole analysis; ``charge_interpretation``
treats ``charges=None`` like an empty dict; the most-abundant-residue and
flexibility-range expressions became the functions ``most_abundant_residue``
and ``flexibility_summary``. The terminal's helpers pass the same values, and
``tests/test_rendered_menus.py`` (ProteinViewSnapshotTests, a snapshot taken
before the move) proves the terminal's five rendered views identical.

They read an ``analyze_complete_protein`` result and compute nothing new:
qualitative labels from fixed thresholds, the most frequent residue and the
range of the flexibility profile.
"""

from __future__ import annotations

from typing import Any, Mapping, Optional


def sequence_applicability(length):
    """
    Qualitative applicability label only.
    It is NOT a statistical confidence probability.
    """
    if length < 15:
        return (
            "LOW",
            "Very short sequence; individual residues can "
            "strongly affect sequence-derived descriptors."
        )

    if length < 30:
        return (
            "MODERATE",
            "Short sequence; sequence-derived descriptors "
            "should be interpreted cautiously."
        )

    return (
        "STANDARD",
        "Sequence length is more suitable for the "
        "displayed sequence-level descriptors."
    )


def hydropathy_interpretation(gravy):
    if gravy is None:
        return "Unavailable"

    if gravy >= 1.0:
        return "Strong hydrophobic tendency"

    if gravy >= 0.3:
        return "Moderate hydrophobic tendency"

    if gravy <= -1.0:
        return "Strong hydrophilic tendency"

    if gravy < -0.3:
        return "Hydrophilic tendency"

    return "Mixed hydrophobic / hydrophilic character"


def charge_interpretation(charges):
    """The net-charge tendency near neutral pH from the analysis' ``charges`` (pH 7.4, else 7.0)."""
    charges = charges or {}

    charge = charges.get(
        "7.4"
    )

    if charge is None:
        charge = charges.get(
            "7.0"
        )

    if charge is None:
        return "Unavailable"

    if charge > 1:
        return "Net positive tendency near neutral pH"

    if charge < -1:
        return "Net negative tendency near neutral pH"

    return "Approximately neutral near neutral pH"


def stability_interpretation(instability_index):
    if instability_index is None:
        return "Unavailable - fewer than 2 resolved residues"

    if instability_index < 40:
        return (
            "Sequence-based stable tendency "
            "(II < 40)"
        )

    return (
        "Sequence-based unstable tendency "
        "(II >= 40)"
    )


def most_abundant_residue(counts: Mapping[str, Any]) -> Optional[tuple]:
    """(residue, count) of the largest count, the first one of equal counts in the composition's order;
    None for an empty composition."""
    if not counts:
        return None
    return max(
        counts.items(),
        key=lambda item: item[1]
    )


def flexibility_summary(flexibility) -> Optional[dict]:
    """Average, minimum and maximum score of the flexibility profile; None when it is empty (a sequence
    shorter than the window)."""
    if not flexibility:
        return None
    scores = [
        entry["score"]
        for entry in flexibility
    ]
    return {
        "average": sum(scores) / len(scores),
        "minimum": min(scores),
        "maximum": max(scores),
    }


def interpret_protein(analysis: Any) -> dict:
    """Every label and summary above for one ``analyze_complete_protein`` result (JSON-safe)."""
    level, reason = sequence_applicability(analysis["length"])
    abundant = most_abundant_residue(analysis["composition"]["counts"])
    return {
        "applicability": {"level": level, "reason": reason},
        "hydropathy": hydropathy_interpretation(analysis["gravy"]),
        "charge": charge_interpretation(analysis.get("charges")),
        "stability": stability_interpretation(analysis.get("instability_index")),
        "most_abundant": None if abundant is None else {"residue": abundant[0], "count": abundant[1]},
        "flexibility": flexibility_summary(analysis["flexibility"]),
    }
