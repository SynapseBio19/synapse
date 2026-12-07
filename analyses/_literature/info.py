"""The texts of the literature "Data sources and scientific limitations" view (one source for the terminal and the web)."""

from __future__ import annotations

SOURCES_TEXT = "PubMed, Europe PMC, OpenAlex, Crossref"

LIMITATION_NOTES: tuple[str, ...] = (
    "Relevance scores measure query-text matching only; they are not evidence quality.",
    "Source coverage, indexing delay, API availability, and metadata completeness vary.",
    "Abstracts and full text may be unavailable or restricted by copyright/licensing.",
)
