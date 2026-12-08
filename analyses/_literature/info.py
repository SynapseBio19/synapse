# SPDX-License-Identifier: AGPL-3.0-or-later
"""The texts of the literature "Data sources and scientific limitations" view (one source for the terminal and the web)."""

from __future__ import annotations

SOURCES_TEXT = "PubMed, Europe PMC, OpenAlex, Crossref"

LIMITATION_NOTES: tuple[str, ...] = (
    "Relevance scores measure query-text matching only; they are not evidence quality.",
    "Source coverage, indexing delay, API availability, and metadata completeness vary.",
    "Abstracts and full text may be unavailable or restricted by copyright/licensing.",
)

# Fixed phrases of the result screens (the terminal and the web app print the same ones).
RELEVANCE_NOTE = "text match; not study quality"
COMPLETENESS_NOTE = "bibliographic fields only"
FUTURE_DATE_FLAG = "[REVIEW: FUTURE DATE]"
FUTURE_PUBLICATION_DATE_FLAG = "[REVIEW: FUTURE PUBLICATION DATE]"
ARTICLE_LIMITATION = "Scientific limitation: metadata and relevance are not an appraisal of study quality or validity."
