# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Literature bridge: search, article detail and export, over the recorded provider responses (never live).

Expected values come from the engine run natively over the same recordings (`api.literature_search`,
`api.export_literature`). The run id and the timestamps differ from one run to the next; `stripped` removes them (one
helper, so the shared one of the identity digests can replace it).
"""

import json
import re
import unittest
from unittest import mock

from analyses._literature.context import build_sequence_literature_context
from analyses._literature.info import (
    ARTICLE_LIMITATION, COMPLETENESS_NOTE, FUTURE_DATE_FLAG, FUTURE_PUBLICATION_DATE_FLAG, LIMITATION_NOTES,
    RELEVANCE_NOTE, SOURCES_TEXT,
)
from core import api
from core.report import to_jsonable
from synapse_bridge import net_transport
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import REGISTRY
from tests.recorded_open_request import serve_recorded
from tests.test_report_module import read_text
from tests.test_restriction_module import call, error_of, start

QUERY = "pUC19 cloning vector"
DEFAULT_SOURCES = ["pubmed", "europe_pmc", "openalex"]
VOLATILE_RUN = ("run_id", "started_at_utc", "completed_at_utc")
CALLS = ("literature_sources_info", "literature_context", "literature_search", "literature_article", "literature_export")
CONSENT_REFUSAL = "A literature search sends the query to external providers. Pass send_to_providers=True to confirm."


def stripped(data):
    """A copy of a literature result's data without the run id and the two timestamps."""
    data = json.loads(json.dumps(data))
    for key in VOLATILE_RUN:
        data["run"].pop(key, None)
    return data


def stripped_text(text):
    """An export text without the run id and the timestamps (json and txt carry them)."""
    text = re.sub(r'"(run_id|started_at_utc|completed_at_utc)": "[^"]*"', r'"\1": ""', text)
    return re.sub(r"Run ID: .*", "Run ID: ", text)


def native(sources=None, max_results=5, **fields):
    return api.literature_search(QUERY, sources=sources or DEFAULT_SOURCES, max_results=max_results,
                                 send_to_providers=True, **fields)


def search(**args):
    args.setdefault("query", QUERY)
    args.setdefault("sources", DEFAULT_SOURCES)
    args.setdefault("max_results", 5)
    args.setdefault("consent", True)
    return call("literature_search", **args)


def all_articles(view):
    """The articles of a search view, read as the page reads them (`first`, then `page`)."""
    articles = list(view["data"]["run"]["articles"]["first"])
    total = view["data"]["run"]["articles"]["total"]
    while len(articles) < total:
        window = call("page", result_id=view["result_id"], field="run.articles", offset=len(articles), limit=500)
        articles += window["items"]
    return articles


class LiteratureCase(unittest.TestCase):
    def setUp(self):
        session_module.reset()
        self.open_request = serve_recorded("literature")
        net_transport.install_transport(self.open_request, {})
        patcher = mock.patch("analyses._literature.http.time.sleep")
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(net_transport.uninstall_transport)


class SearchTest(LiteratureCase):
    def test_registered(self):
        for name in CALLS:
            self.assertIn(name, REGISTRY)

    def test_data_equals_the_native_search_over_the_same_recordings(self):
        expected = native()
        view = search()
        self.assertEqual(view["module"], "literature")
        self.assertEqual(view["parameters"], to_jsonable(expected.parameters))
        self.assertEqual(view["warnings"], expected.warnings)
        self.assertEqual(view["limitations"], expected.limitations)
        data = stripped(view["data"])
        articles = all_articles(view)
        self.assertGreater(len(articles), 5)
        self.assertEqual(view["data"]["run"]["articles"]["total"], len(expected.data.run.articles))
        data["run"]["articles"] = articles
        self.assertEqual(data, stripped(to_jsonable(expected.data)))

    def test_all_four_sources_and_options(self):
        sources = ["pubmed", "europe_pmc", "openalex", "crossref"]
        fields = dict(date_from="2000", date_to="2030-12-31", open_access_only=False)
        expected = native(sources, **fields)
        view = search(sources=sources, date_from="2000", date_to="2030-12-31")
        data = stripped(view["data"])
        data["run"]["articles"] = all_articles(view)
        self.assertEqual(data, stripped(to_jsonable(expected.data)))
        self.assertEqual(set(view["data"]["run"]["source_status"]), set(sources))

    def test_sort_by_date_and_citations_is_the_terminals(self):
        for sort, key in (("date", lambda a: a.publication_date or ""), ("citations", lambda a: a.citation_count or 0)):
            with self.subTest(sort=sort):
                expected = native(sort_by=sort).data.run
                expected.articles.sort(key=key, reverse=True)  # the terminal's previous lambdas, kept here as the proof
                view = search(sort=sort)
                self.assertEqual([a["title"] for a in all_articles(view)], [a.title for a in expected.articles])
                self.assertEqual(view["data"]["run"]["query"]["sort_by"], sort)

    def test_context_header_reaches_the_ranking(self):
        header = "pUC19 cloning vector sequence"
        expected = native(biological_context={"sequence_header": header})
        view = search(context={"sequence_header": header, "suggested_query": "x", "orf": "rank 1 frame +1"})
        data = stripped(view["data"])
        data["run"]["articles"] = all_articles(view)
        self.assertEqual(data, stripped(to_jsonable(expected.data)))

    def test_a_provider_that_answers_503_three_times_is_reported_and_the_others_stay(self):
        recorded = self.open_request

        def open_request(method, url, headers, body, timeout):
            if "eutils.ncbi.nlm.nih.gov" in url:
                return 503, {"Content-Type": "text/plain"}, b"Service unavailable"
            return recorded(method, url, headers, body, timeout)

        net_transport.install_transport(open_request, {})
        view = search()
        run = view["data"]["run"]
        self.assertEqual(run["source_status"]["pubmed"], "FAILED")
        self.assertTrue(run["source_status"]["europe_pmc"].startswith("OK"))
        self.assertTrue(run["source_status"]["openalex"].startswith("OK"))
        error = next(item for item in run["errors"] if item.startswith("pubmed:"))
        self.assertIn("HTTP 503", error)
        self.assertIn("after 3 attempt(s)", error)
        self.assertGreater(run["articles"]["total"], 0)
        self.assertTrue(any("One or more sources failed" in warning for warning in run["warnings"]))

    def test_without_consent_it_is_an_input_error_and_nothing_is_sent(self):
        for args in ({"consent": False}, {}):
            with self.subTest(args=args):
                error = handle_search(**args)
                self.assertEqual(error["kind"], "input")
                self.assertEqual(error["message"], CONSENT_REFUSAL)
        self.assertEqual(self.open_request.calls, [])

    def test_engine_validation_messages(self):
        self.assertEqual(error_of("literature_search", query="  ", sources=DEFAULT_SOURCES, consent=True)["message"],
                         "Search query cannot be empty.")
        self.assertEqual(error_of("literature_search", query=QUERY, sources=DEFAULT_SOURCES, max_results=0,
                                  consent=True)["message"], "max_results must be between 1 and 200.")
        self.assertEqual(error_of("literature_search", query=QUERY, sources=[], consent=True)["message"],
                         "Select at least one literature source.")
        self.assertEqual(error_of("literature_search", query=QUERY, sources=["scopus"], consent=True)["message"],
                         "Unsupported source(s): scopus")
        self.assertEqual(error_of("literature_search", query=QUERY, sources=DEFAULT_SOURCES, sort="best",
                                  consent=True)["message"], "sort_by must be relevance, date, or citations.")
        self.assertEqual(self.open_request.calls, [])

    def test_defaults_are_the_terminals(self):
        view = call("literature_search", query=QUERY, consent=True)
        query = view["data"]["run"]["query"]
        self.assertEqual(query["sources"], DEFAULT_SOURCES)
        self.assertEqual(query["max_results"], 30)
        self.assertEqual((query["date_from"], query["date_to"], query["open_access_only"], query["sort_by"]),
                         (None, None, False, "relevance"))


def handle_search(**args):
    args.setdefault("query", QUERY)
    return error_of("literature_search", **args)


class ArticleTest(LiteratureCase):
    def test_detail_is_the_native_article(self):
        expected = native()
        view = search()
        articles = expected.data.run.articles
        for index in (0, len(articles) - 1):
            detail = call("literature_article", result_id=view["result_id"], index=index)
            self.assertEqual(detail, to_jsonable(articles[index]))
        self.assertGreater(len(call("literature_article", result_id=view["result_id"], index=0)["abstract"] or "x"), 0)

    def test_errors(self):
        view = search()
        total = view["data"]["run"]["articles"]["total"]
        for index in (-1, total, "1", True):
            with self.subTest(index=index):
                error = error_of("literature_article", result_id=view["result_id"], index=index)
                self.assertEqual(error["kind"], "input")
        self.assertEqual(error_of("literature_article", result_id="literature-99", index=0)["message"],
                         "No result with id literature-99.")


class ExportTest(LiteratureCase):
    def test_every_format_equals_the_engine_export_of_the_run(self):
        expected = native()
        view = search()
        for fmt in ("json", "csv", "txt", "ris", "bib"):
            with self.subTest(fmt=fmt):
                reply = call("literature_export", result_id=view["result_id"], fmt=fmt)
                self.assertRegex(reply["filename"], rf"^synapse_literature_\d{{8}}_\d{{6}}\.{fmt}$")
                text = read_text(reply)
                self.assertEqual(text, api.export_literature(session_module.session.results[view["result_id"]].data.run, fmt))
                self.assertEqual(stripped_text(text), stripped_text(api.export_literature(expected.data.run, fmt)))

    def test_text_is_windowed(self):
        view = search(max_results=30)
        reply = call("literature_export", result_id=view["result_id"], fmt="json")
        self.assertEqual(reply["text"]["first"], read_text(reply)[:len(reply["text"]["first"])])
        self.assertLessEqual(len(reply["text"]["first"]), 20_000)
        self.assertGreater(reply["text"]["total"], 20_000)

    def test_the_export_follows_the_sort(self):
        view = search(sort="citations")
        text = read_text(call("literature_export", result_id=view["result_id"], fmt="json"))
        titles = [a["title"] for a in json.loads(text)["run"]["articles"]]
        self.assertEqual(titles, [a["title"] for a in all_articles(view)])

    def test_errors(self):
        view = search()
        self.assertEqual(error_of("literature_export", result_id=view["result_id"], fmt="xml")["message"],
                         "Supported export formats: .json, .csv, .txt, .ris, .bib")
        for fmt in ("CSV", "bibtex", ""):
            with self.subTest(fmt=fmt):
                self.assertEqual(error_of("literature_export", result_id=view["result_id"], fmt=fmt)["message"],
                                 "Supported export formats: .json, .csv, .txt, .ris, .bib")
        self.assertEqual(error_of("literature_export", result_id="literature-99", fmt="json")["message"],
                         "No result with id literature-99.")


class SourcesInfoTest(unittest.TestCase):
    def test_is_the_text_the_terminal_prints(self):
        info = call("literature_sources_info")
        self.assertEqual(info, {"sources": SOURCES_TEXT, "notes": list(LIMITATION_NOTES), "labels": {
            "relevance": RELEVANCE_NOTE, "completeness": COMPLETENESS_NOTE, "future_date": FUTURE_DATE_FLAG,
            "future_publication_date": FUTURE_PUBLICATION_DATE_FLAG, "article_limitation": ARTICLE_LIMITATION}})
        self.assertEqual(len(info["notes"]), 3)


class ContextTest(unittest.TestCase):
    def setUp(self):
        session_module.reset()

    def test_header_only(self):
        start()
        header = session_module.session.pipeline.context.header
        self.assertEqual(call("literature_context"), build_sequence_literature_context(header, None))
        self.assertTrue(call("literature_context")["suggested_query"])

    def test_with_the_selected_orf(self):
        start()
        view = call("run_orfs", genetic_code=11)
        call("select_orf", key=view["data"]["orfs"][0]["key"])
        pipeline = session_module.session.pipeline
        orf = pipeline.context.selected_orf
        self.assertIsInstance(orf, dict)
        expected = build_sequence_literature_context(pipeline.context.header, orf)
        self.assertIn("orf", expected)
        self.assertEqual(call("literature_context"), expected)

    def test_no_record_is_an_input_error(self):
        self.assertEqual(error_of("literature_context")["kind"], "input")


if __name__ == "__main__":
    unittest.main()
