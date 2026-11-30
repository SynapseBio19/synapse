# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Sequence tab: windows of the record's own sequence and the IUPAC motif search."""

from __future__ import annotations

from typing import Optional

from core import api
from core.seqtools import complement
from core.report import to_jsonable

from . import session as _session
from .dispatch import register
from .views import result_view

MAX_WINDOW = 20_000
# The motif run returns this many hits with the result; the page reads the rest through `page`.
MAX_HITS_SHOWN = 500


def _nucleotide_record():
    record = _session._require_record()
    if record.alphabet not in ("DNA", "RNA"):
        raise ValueError("The sequence viewer needs a DNA or RNA record.")
    return record


@register("sequence_window")
def sequence_window(start: int, length: int, strand: str = "+") -> dict:
    """`length` bases of the selected record from 0-based `start` (cut at the end of the record).

    The record is never sent whole: `length` is at most 20,000. `strand` "both" adds the complementary strand
    (base by base, not reversed, so it lines up under the sequence).
    """
    for name, value in (("start", start), ("length", length)):
        if not isinstance(value, int) or isinstance(value, bool):
            raise ValueError(f"{name} must be a whole number.")
    if strand not in ("+", "both"):
        raise ValueError('strand must be "+" or "both".')
    record = _nucleotide_record()
    total = len(record.sequence)
    if start < 0 or start >= total:
        raise ValueError(f"start must be between 0 and {total - 1}.")
    if not 1 <= length <= MAX_WINDOW:
        raise ValueError(f"length must be between 1 and {MAX_WINDOW:,}.")
    text = record.sequence[start:start + length]
    window = {"start": start, "sequence": text, "total_length": total}
    if strand == "both":
        paired = complement(text.replace("U", "T"))
        window["complement"] = paired.replace("T", "U") if record.alphabet == "RNA" else paired
    return window


@register("run_motif")
def run_motif(pattern: str, both_strands: bool = True) -> dict:
    record = _session._require_record()
    result = api.find_motif(record, pattern, both_strands=both_strands)
    _session._store(result)
    result_id = _session._keep_result("motif", result)
    _session.session.params["motif"] = {"pattern": result.parameters["pattern"], "both_strands": both_strands}
    data = to_jsonable(result.data)
    data["hits"] = data["hits"][:MAX_HITS_SHOWN]
    return result_view(result, result_id, data)


register("find_motif")(run_motif)
