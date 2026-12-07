# SPDX-License-Identifier: AGPL-3.0-or-later
"""How the BLAST screens print a hit's numbers (the terminal's formats), so the web app shows the same texts.

Identity, coverage and bit score with two decimals, the E-value with three significant figures (`n/a` when absent),
the HSP line of the hit detail and the evidence score out of 100. The terminal menu (ui/blast_menu.py) prints from
these functions; its output is proven unchanged by tests/test_blast_menu_output.py against the texts captured from
the code before they moved here.
"""

from __future__ import annotations

from analyses._blast.models import BlastHit, BlastHSP, HitEvidence, _evalue_text


def percent_text(value: float) -> str:
    return f"{value:.2f}%"


def bit_score_text(value: float) -> str:
    return f"{value:.2f}"


def hit_texts(hit: BlastHit) -> dict[str, str]:
    """The cells of a row of the result summary."""
    return {
        "identity": percent_text(hit.best_identity_percent),
        "coverage": percent_text(hit.best_coverage_percent),
        "evalue": _evalue_text(hit.best_evalue),
        "bit_score": bit_score_text(hit.best_bit_score),
    }


def hsp_line(hsp: BlastHSP) -> str:
    """The line of one HSP in the hit detail."""
    return (
        f"HSP {hsp.number}: identity={percent_text(hsp.identity_percent)} | "
        f"coverage={percent_text(hsp.query_coverage)} | "
        f"E-value={hsp.evalue:.3g} | "
        f"bit score={bit_score_text(hsp.bit_score)}"
    )


def evidence_score_text(profile: HitEvidence) -> str:
    """The evidence score as the evidence profile prints it, e.g. `97.75/100`."""
    return f"{profile.evidence_score:.2f}/100"
