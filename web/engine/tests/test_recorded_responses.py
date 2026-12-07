# SPDX-License-Identifier: AGPL-3.0-or-later
"""The recorded literature and BLAST responses parse with the engine, served by the native stand-in."""

import json
import re
import unittest

from analyses._blast.models import BlastAnalysisError, BlastParameters, BlastQuery
from analyses._blast.ncbi import NCBIBlastClient
from analyses._blast.parsing import parse_blast_xml
from analyses._literature import providers
from analyses._literature.models import LiteratureQuery
from analyses._literature.search import run_literature_search
from synapse_bridge import net_transport
from tests.recorded_open_request import FIXTURES, serve_recorded

SOURCES = ["pubmed", "europe_pmc", "openalex", "crossref"]


class RecordedLiteratureTest(unittest.TestCase):
    def setUp(self):
        self.recorded = serve_recorded("literature")
        net_transport.install_transport(self.recorded, {})
        self.addCleanup(net_transport.uninstall_transport)
        self.recording = json.loads((FIXTURES / "recording.json").read_text(encoding="utf-8"))

    def test_every_provider_parses(self):
        query, count = self.recording["query"], self.recording["max_results"]
        for search in (providers.search_pubmed, providers.search_europe_pmc, providers.search_openalex, providers.search_crossref):
            with self.subTest(search.__name__):
                articles = search(query, max_results=count)
                self.assertEqual(len(articles), count)
                for article in articles:
                    self.assertTrue(article.title)
                    self.assertTrue(article.source_urls)

    def test_the_combined_search_runs_on_the_recordings(self):
        result = run_literature_search(LiteratureQuery(query=self.recording["query"], sources=SOURCES, max_results=self.recording["max_results"]))
        run = result.run if hasattr(result, "run") else result
        self.assertEqual(run.errors, [])
        self.assertEqual(sorted(run.source_status), sorted(SOURCES))
        self.assertTrue(all(status.startswith("OK") for status in run.source_status.values()))
        self.assertTrue(run.articles)

    def test_another_query_receives_the_provider_recording_and_an_unknown_url_is_404(self):
        articles = providers.search_europe_pmc("another query", max_results=3)
        self.assertEqual(len(articles), self.recording["max_results"])
        status, _headers, _body = self.recorded("GET", "https://example.test/nothing", {}, None, 5)
        self.assertEqual(status, 404)

    def test_requests_carry_no_contact_address(self):
        query, count = self.recording["query"], self.recording["max_results"]
        providers.search_pubmed(query, max_results=count)
        providers.search_openalex(query, max_results=count)
        providers.search_crossref(query, max_results=count)
        self.assertEqual(len(self.recorded.calls), 4)
        for _method, url, _fields in self.recorded.calls:
            self.assertNotIn("email=", url)
            self.assertNotIn("mailto=", url)


class RecordedBlastTest(unittest.TestCase):
    def setUp(self):
        self.recorded = serve_recorded("blast")
        net_transport.install_transport(self.recorded, {})
        self.addCleanup(net_transport.uninstall_transport)
        self.recording = json.loads((FIXTURES / "recording.json").read_text(encoding="utf-8"))["blast"]
        self.client = NCBIBlastClient(min_request_interval=0, min_poll_interval=1)
        self.query = BlastQuery(name="recorded", sequence=self.recording["query"])
        self.parameters = BlastParameters(program=self.recording["program"], database=self.recording["database"]).normalized()

    def test_submit_status_and_xml(self):
        rid, rtoe, _response = self.client.submit(self.query, self.parameters)
        self.assertEqual(rid, self.recording["rid"])
        self.assertIsNotNone(rtoe)
        self.assertEqual(self.client.status(rid)[0], "WAITING" if self.recording["waiting_recorded"] else "READY")
        self.assertEqual(self.client.status(rid)[0], "READY")
        run = parse_blast_xml(self.client.fetch_xml(rid), query=self.query, rid=rid, parameters=self.parameters,
                              submitted_at="2026-01-01T00:00:00Z", completed_at="2026-01-01T00:01:00Z")
        self.assertEqual(run.metadata.rid, rid)
        self.assertGreater(len(run.hits), 0)
        self.assertEqual(self.recorded.count("Put"), 1)

    def test_resume_polls_until_ready(self):
        run = self.client.resume(self.recording["rid"], query=self.query, parameters=self.parameters, poll_interval=1, max_wait=60)
        self.assertGreater(len(run.hits), 0)
        self.assertEqual(self.recorded.count("Put"), 0)

    def test_an_unknown_request_id_is_unknown(self):
        with self.assertRaises(BlastAnalysisError):
            self.client.await_ready("NOTARECORDEDRID", poll_interval=1, max_wait=5)


class RecordedFilesTest(unittest.TestCase):
    def test_no_contact_address_in_the_recordings(self):
        pattern = re.compile(rb"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
        for path in FIXTURES.rglob("*"):
            if path.is_file() and path.suffix in {".json", ".xml", ".txt", ".md", ".py"}:
                self.assertIsNone(pattern.search(path.read_bytes()), path.name)

    def test_no_session_or_page_ids_in_the_ncbi_pages(self):
        for path in (FIXTURES / "blast").glob("*.txt"):
            text = path.read_text(encoding="utf-8")
            for match in re.finditer(r'<meta name="ncbi_(?:sessionid|phid)" content="([^"]*)"', text):
                self.assertRegex(match.group(1), r"^0+$", path.name)
            for match in re.finditer(r"MYNCBI(?:%5F|_)USER(?:=|%3D)(\d+)", text):
                self.assertRegex(match.group(1), r"^0+$", path.name)

    def test_the_recorded_files_are_all_indexed(self):
        recording = json.loads((FIXTURES / "recording.json").read_text(encoding="utf-8"))
        indexed = {entry["file"] for entry in recording["literature"].values()}
        on_disk = {path.relative_to(FIXTURES).as_posix() for path in (FIXTURES / "literature").iterdir()}
        self.assertEqual(indexed, on_disk)


if __name__ == "__main__":
    unittest.main()
