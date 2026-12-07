# SPDX-License-Identifier: AGPL-3.0-or-later
"""The literature menu's printed output, for the paths that sort a run and that show the data sources and limitations.

The expected texts in tests/fixtures/literature_menu were captured from the menu before the sorting and the notes moved
into `analyses._literature` (web plan 4, task 5 fix round); the menu must print them unchanged. The search is a stub that
returns a fixed run, so nothing is requested.
"""

import builtins
import contextlib
import io
import unittest
from pathlib import Path
from unittest import mock

from analyses._literature.models import LiteratureArticle, LiteratureQuery, LiteratureSearchResult, LiteratureSearchRun
from ui import literature_menu

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "literature_menu"


def fixed_run() -> LiteratureSearchRun:
    run = LiteratureSearchRun(query=LiteratureQuery("vector"), run_id="LIT-FIXED")
    run.articles = [
        LiteratureArticle(title="A", publication_date="2019-03-01", citation_count=5, relevance_score=90.0),
        LiteratureArticle(title="B", publication_date=None, citation_count=None, relevance_score=80.0),
        LiteratureArticle(title="C", publication_date="2021", citation_count=50, relevance_score=70.0),
        LiteratureArticle(title="D", publication_date="2021", citation_count=5, relevance_score=60.0),
        LiteratureArticle(title="E", publication_date="2020-12-31", citation_count=0, relevance_score=50.0),
    ]
    run.source_status = {"pubmed": "OK (5 records)"}
    return run


def screens_run() -> LiteratureSearchRun:
    """A run for the result screens: a future publication date, completeness 57 % and 100 %, missing core metadata,
    an unscored article and a bare one."""
    run = LiteratureSearchRun(query=LiteratureQuery("vector"), run_id="LIT-SCREENS")
    run.articles = [
        LiteratureArticle(
            title="Future paper", authors=["A One", "B Two"], journal="Gene", publication_date="2099-01-01", pmid="1",
            relevance_score=87.5, metadata={"date_validation": "FUTURE_DATE_REVIEW", "date_validation_note": "The date is in the future.",
                                            "metadata_completeness": 0.57, "missing_core_metadata": ["doi", "abstract"]}),
        LiteratureArticle(
            title="Complete paper", authors=[f"Author {i}" for i in range(7)], journal="Nature", publication_date="2020-05-01",
            doi="10.1/x", pmid="2", is_open_access=True, citation_count=12, relevance_score=100.0, abstract="Short abstract.",
            keywords=["vector", "plasmid"], publication_types=["Journal Article"], source_ids={"pubmed": "2"},
            source_urls=["https://example.test/2"], metadata={"metadata_completeness": 1.0}),
        LiteratureArticle(title="Unscored paper", relevance_score=None, metadata={"metadata_completeness": 0.57}),
        LiteratureArticle(title="Bare paper"),
    ]
    return run


def render_screens() -> str:
    """`print_results` and `print_article_detail` of every article of `screens_run`."""
    run = screens_run()
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        literature_menu.print_results(run)
        for number in range(1, len(run.articles) + 1):
            literature_menu.print_article_detail(run, number)
    return buffer.getvalue()


def drive(answers: list[str]) -> str:
    pending = list(answers)

    def answer(prompt=""):
        if not pending:
            raise EOFError("script exhausted")
        return pending.pop(0)

    def stub(query):
        return LiteratureSearchResult(success=True, run=fixed_run(), message="stub")

    buffer = io.StringIO()
    with mock.patch.object(builtins, "input", answer), mock.patch.object(literature_menu, "run_literature_search", stub), \
            contextlib.redirect_stdout(buffer):
        literature_menu._interactive_menu()
    return buffer.getvalue()


SCENARIOS = {
    "sort_date": ["1", "vector", "", "", "", "", "", "date", "", "", "0"],
    "sort_citations": ["1", "vector", "", "", "", "", "", "citations", "", "", "0"],
    "sort_relevance": ["1", "vector", "", "", "", "", "", "relevance", "", "", "0"],
    "sources_and_limitations": ["4", "", "0"],
}


class LiteratureMenuOutputTest(unittest.TestCase):
    def test_output_is_unchanged(self):
        for name, answers in SCENARIOS.items():
            with self.subTest(scenario=name):
                expected = (FIXTURES / f"{name}.txt").read_bytes().decode("utf-8")
                self.assertEqual(drive(answers), expected)

    def test_result_screens_are_unchanged_by_the_phrases_moving_into_info(self):
        # Captured from the code before the fixed phrases moved into analyses/_literature/info.py (commit 318ed25).
        expected = (FIXTURES / "result_screens.txt").read_bytes().decode("utf-8")
        self.assertEqual(render_screens(), expected)


if __name__ == "__main__":
    unittest.main()
