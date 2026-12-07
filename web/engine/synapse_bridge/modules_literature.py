# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Literature module bridge: the terminal's literature menu (ui/literature_menu.py `_interactive_menu`).

Two workers use it. The analysis worker answers `literature_context` (the search suggestion of the selected record
and ORF, as `synapse_gen/app.py` choice 10 builds it from the pipeline). The network worker answers the rest: a
search through `core.api.literature_search` with the terminal's defaults (PubMed, Europe PMC, OpenAlex; 30 per
source), the detail of one article and the export of the search as text. Nothing is written to disk: the export text
stays in the worker and the page reads it through `text_window` (windowed like the session report).

A search sends the query to external providers, so it runs only with `consent=True`; without it the engine's own
refusal is the input error. Inventory: docs/superpowers/plans/2026-12-03-web-04-inventory.md, section Literature.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from analyses._literature.context import build_sequence_literature_context
from analyses._literature.info import (
    ARTICLE_LIMITATION, COMPLETENESS_NOTE, FUTURE_DATE_FLAG, FUTURE_PUBLICATION_DATE_FLAG, LIMITATION_NOTES,
    RELEVANCE_NOTE, SOURCES_TEXT,
)
from analyses._literature.ranking import sort_articles
from core import api
from core.report import to_jsonable

from . import session as _session
from .dispatch import register
from .modules_rna import _reshape
from .views import result_view

DEFAULT_SOURCES = ["pubmed", "europe_pmc", "openalex"]
FORMATS = ("json", "csv", "txt", "ris", "bib")


def _stamp() -> str:
    """The terminal's file-name stamp (`export_report_interactive`)."""
    return datetime.now().strftime("%Y%m%d_%H%M%S")


def _run(result_id: str) -> Any:
    result = _session.session.results.get(result_id)
    if result is None or result.module != "literature":
        raise ValueError(f"No result with id {result_id}.")
    run = result.data.run
    if run is None:
        raise ValueError(f"No result with id {result_id}.")
    return run


@register("literature_sources_info")
def literature_sources_info() -> dict:
    """The terminal's "Data sources and scientific limitations" texts (`analyses._literature.info`), for either worker,
    and the fixed phrases of its result screens (`labels`) so that the page never types them."""
    return {"sources": SOURCES_TEXT, "notes": list(LIMITATION_NOTES), "labels": {
        "relevance": RELEVANCE_NOTE, "completeness": COMPLETENESS_NOTE, "future_date": FUTURE_DATE_FLAG,
        "future_publication_date": FUTURE_PUBLICATION_DATE_FLAG, "article_limitation": ARTICLE_LIMITATION}}


@register("literature_context")
def literature_context() -> dict:
    """The search suggestion of the selected record (its header) and the selected ORF, as the terminal passes it to
    the literature menu: `{"sequence_header", "suggested_query", "orf"}` with only the keys the record offers."""
    _session._require_record()
    context = _session.session.pipeline.context
    orf = context.selected_orf if isinstance(context.selected_orf, dict) else None
    return build_sequence_literature_context(context.header, orf)


@register("literature_search")
def literature_search(query: str, sources: Optional[list[str]] = None, max_results: int = 30,
                      date_from: Optional[str] = None, date_to: Optional[str] = None, open_access_only: bool = False,
                      sort: str = "relevance", context: Optional[dict] = None, consent: bool = False) -> dict:
    """Search the literature providers (`core.api.literature_search`) and keep the run as the module's only result.

    `sources` defaults to PubMed, Europe PMC and OpenAlex. `sort` "date" or "citations" orders the articles as the
    terminal does after the search (newest first, most cited first). Only the `sequence_header` of `context` reaches
    the ranking, as in the terminal. The view's `data.run.articles` is `{"total", "first"}`; the page reads the rest
    with `page(result_id, "run.articles", ...)`."""
    biological_context = {key: value for key, value in (context or {}).items() if key == "sequence_header"}
    result = api.literature_search(
        query, sources=DEFAULT_SOURCES if sources is None else sources, max_results=max_results,
        send_to_providers=consent, date_from=date_from, date_to=date_to, open_access_only=open_access_only,
        sort_by=sort, biological_context=biological_context)
    run = result.data.run
    if run is not None:
        # `core.api.literature_search` accepts `sort_by` but does not order by it (open point for the owner); the
        # terminal orders afterwards with the same function.
        run.articles = sort_articles(run.articles, sort)
    result_id = _session._keep_result("literature", result)
    data = _reshape(to_jsonable(result.data), lists=("run.articles",))
    return result_view(result, result_id, data)


@register("literature_article")
def literature_article(result_id: str, index: int) -> dict:
    """The complete normalized record of one article (`print_article_detail`): `index` is 0-based in the result's
    article list (the order of `page(result_id, "run.articles", ...)`)."""
    run = _run(result_id)
    if not isinstance(index, int) or isinstance(index, bool):
        raise ValueError("index must be a whole number.")
    if index < 0 or index >= len(run.articles):
        raise ValueError("Article number is outside the result range.")
    return to_jsonable(run.articles[index])


@register("literature_export")
def literature_export(result_id: str, fmt: str) -> dict:
    """The export of a search (`core.api.export_literature`, "json", "csv", "txt", "ris" or "bib") as a download:
    `{"filename", "text_result_id", "text": {"total", "first"}}`, the rest read through `text_window` (field `text`)."""
    run = _run(result_id)
    if fmt not in FORMATS:
        # Strict on purpose: the page offers exactly these five and the file name carries `fmt` as given, so "CSV" or
        # "bibtex" (which the engine would also write) is refused with the engine's own message for an unknown suffix.
        api.export_literature(run, "invalid")
    text = api.export_literature(run, fmt)
    return {"filename": f"synapse_literature_{_stamp()}.{fmt}", **_session._keep_text("literature_export", text)}
