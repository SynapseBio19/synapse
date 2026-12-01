# SPDX-License-Identifier: AGPL-3.0-or-later
"""IUPAC motif search on one nucleotide sequence, both strands, circular-aware.

Import from ``analyses.sequence``; it re-exports :func:`find_motif_sites`.

Matching
--------
A window of the sequence matches the pattern when, at every position, the
sequence symbol and the pattern symbol have at least one base in common
(``analyses._restriction.sites.bases_match``; the same rule the restriction
module uses for recognition sites). Consequences: a pattern symbol ``R``
matches A, B, D, G, H, K, M, N, R, S, V and W in the sequence; an ``N`` in the
sequence matches every pattern symbol, so hits inside runs of N are
reported and their ``matched`` text shows the N.

Strands
-------
The plus-strand hits are the windows matching the pattern. With
``both_strands`` the minus-strand hits are the windows matching the reverse
complement of the pattern, reported in forward (plus-strand) coordinates
with ``strand == "-"``. A palindromic pattern (``GAATTC``) therefore yields
two hits at one position, one per strand. ``matched`` is always the forward
text of the window.

Coordinates
-----------
``start_0based`` is the first base of the window, ``end_0based_inclusive``
the last, and ``start_1_based`` / ``end_1_based`` are those plus one. On a
circular record a window may cross the origin; its end is then reported in
the wrapped coordinate, so ``end_0based_inclusive < start_0based`` (and
``end_1_based < start_1_based``). A pattern longer than a circular sequence
finds nothing (a window cannot wrap onto itself).

Truncation
----------
Hits are sorted by ``start_0based``, plus strand before minus at the same
start. At most ``max_hits`` are returned; ``hit_total`` is the full count
and ``truncated`` tells whether hits were left out.
"""

from __future__ import annotations

import heapq
from typing import Any, Dict, Iterator, List, Tuple

from analyses._restriction.sites import IUPAC_BASES, _recognition_pattern
from analyses._sequence.bases import get_reverse_complement

DEFAULT_MAX_HITS = 10_000


def normalize_motif_pattern(pattern: str) -> str:
    """Upper-case the pattern, drop whitespace, read U as T; refuse bad input."""
    if not isinstance(pattern, str):
        raise ValueError("The motif pattern must be text.")
    cleaned = "".join(pattern.upper().split()).replace("U", "T")
    if not cleaned:
        raise ValueError("The motif pattern is empty.")
    for position, symbol in enumerate(cleaned, start=1):
        if symbol not in IUPAC_BASES:
            raise ValueError(
                f"The motif pattern contains the symbol {symbol!r} (position "
                f"{position}), which is not an IUPAC nucleotide symbol "
                "(A C G T U R Y S W K M B D H V N).")
    return cleaned


def _window_starts(text: str, pattern: str, limit: int) -> Iterator[int]:
    """Start positions below *limit* of every window of *text* matching *pattern*."""
    compiled = _recognition_pattern(pattern)
    assert compiled is not None, "patterns are validated before the search"
    for match in compiled.finditer(text):
        start = match.start()
        if start >= limit:
            return
        yield start


def find_motif_sites(sequence: str, pattern: str, *, circular: bool = False,
                     both_strands: bool = True,
                     max_hits: int = DEFAULT_MAX_HITS) -> Dict[str, Any]:
    """Find every window of *sequence* matching the IUPAC *pattern*.

    *sequence* is DNA (upper case, T for U). Returns the data dictionary
    documented in the module docstring.
    """
    if not isinstance(max_hits, int) or isinstance(max_hits, bool) or max_hits < 0:
        raise ValueError("max_hits must be a non-negative integer.")
    pattern = normalize_motif_pattern(pattern)
    length = len(pattern)
    total_length = len(sequence)

    searchable = sequence
    if circular and length <= total_length:
        searchable = sequence + sequence[:length - 1]
    elif circular:
        searchable = ""          # longer than the circle: no window exists

    streams: List[Iterator[Tuple[int, int]]] = []
    streams.append(
        ((start, 0) for start in _window_starts(searchable, pattern, total_length)))
    if both_strands:
        reverse = get_reverse_complement(pattern)
        streams.append(
            ((start, 1) for start in _window_starts(searchable, reverse, total_length)))
    merged = heapq.merge(*streams)

    hits: List[Dict[str, Any]] = []
    hit_total = 0
    for start, strand in merged:
        hit_total += 1
        if len(hits) >= max_hits:
            continue
        end = start + length - 1
        if end >= total_length:
            end -= total_length
            matched = sequence[start:] + sequence[:end + 1]
        else:
            matched = sequence[start:end + 1]
        hits.append({
            "start_0based": start,
            "end_0based_inclusive": end,
            "start_1_based": start + 1,
            "end_1_based": end + 1,
            "strand": "-" if strand else "+",
            "matched": matched,
        })

    return {
        "pattern": pattern,
        "pattern_length": length,
        "hits": hits,
        "hit_total": hit_total,
        "truncated": hit_total > len(hits),
        "wraps_origin_searched": bool(circular),
    }
