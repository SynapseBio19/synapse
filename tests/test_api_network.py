# SPDX-License-Identifier: AGPL-3.0-or-later
"""core.api.export_literature: the text `analyses._literature.export.export_results` writes for each suffix.

The run is built by hand (no provider is contacted). Expected text is the file `export_results` writes, read back as
bytes and decoded as UTF-8; a platform that writes "\r\n" for "\n" (Windows) is mapped to "\n" for every format
except csv, whose "\r\n" the csv module writes on every platform.
"""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from analyses._literature.export import export_results
from analyses import blast as B
from analyses._literature.models import LiteratureArticle, LiteratureQuery, LiteratureSearchRun
from core import api

FORMATS = ("json", "csv", "txt", "ris", "bib")


def sample_run() -> LiteratureSearchRun:
    run = LiteratureSearchRun(query=LiteratureQuery("pUC19 & cloning"), run_id="LIT-TEST")
    run.articles = [
        LiteratureArticle(title="Cloning vectors & 100% yield_test", doi="10.1/abc", pmid="1", authors=["Ada Lovelace", "Alan Turing"],
                          journal="J Test", publication_date="2020-05-01", abstract="Line one.\nLine two with \u00e9.",
                          source_urls=["https://doi.org/10.1/abc"], keywords=["vector"], source_ids={"pubmed": "1"}),
        LiteratureArticle(title="Future paper", publication_date="2999-01-01",
                          metadata={"date_validation": "FUTURE_DATE_REVIEW", "date_validation_note": "Later than today."}),
    ]
    run.source_status = {"pubmed": "OK (2 records)"}
    run.finish()
    return run


def written_text(run: LiteratureSearchRun, suffix: str) -> str:
    with tempfile.TemporaryDirectory() as folder:
        path = export_results(run, Path(folder) / f"out.{suffix}")
        data = path.read_bytes()
    if suffix != "csv" and os.linesep == "\r\n":
        data = data.replace(b"\r\n", b"\n")
    return data.decode("utf-8")


class ExportLiteratureTest(unittest.TestCase):
    def test_equals_the_engine_file_text_for_all_five_formats(self):
        run = sample_run()
        for fmt in FORMATS:
            with self.subTest(fmt=fmt):
                self.assertEqual(api.export_literature(run, fmt), written_text(run, fmt))

    def test_csv_keeps_the_byte_order_mark_and_crlf(self):
        text = api.export_literature(sample_run(), "csv")
        self.assertTrue(text.startswith("\ufeff"))
        self.assertIn("\r\n", text)

    def test_unknown_format_gets_the_engines_message(self):
        for fmt in ("xml", "", "../x", "json/.."):
            with self.subTest(fmt=fmt):
                with self.assertRaisesRegex(ValueError, r"Supported export formats: \.json, \.csv, \.txt, \.ris, \.bib"):
                    api.export_literature(sample_run(), fmt)

    def test_exported_in_all(self):
        self.assertIn("export_literature", api.__all__)

    def test_maps_crlf_back_only_where_the_platform_writes_it(self):
        def fake_export(run, path):
            Path(path).write_bytes(b"a\r\nb\n")
            return Path(path)

        crlf, lf = "\r\n", "\n"
        with mock.patch("analyses._literature.export.export_results", fake_export):
            with mock.patch("os.linesep", crlf):
                self.assertEqual(api.export_literature(None, "txt"), "a\nb\n")
            with mock.patch("os.linesep", lf):
                self.assertEqual(api.export_literature(None, "txt"), "a\r\nb\n")
            with mock.patch("os.linesep", crlf):
                self.assertEqual(api.export_literature(None, "csv"), "a\r\nb\n")


def blast_run() -> B.BlastRun:
    """A run parsed from the engine's own sample XML (the same document the engine's self-test parses)."""
    query = B.build_query("ATGCGTACGTACGTACGTAC", name="qé", sequence_type="DNA")
    return B.parse_blast_xml(B.SAMPLE_XML, query=query, rid="RID1", parameters=B.BlastParameters(),
                             submitted_at="2026-01-01T00:00:00+00:00", completed_at="2026-01-01T00:05:00+00:00")


def written_blast(run: B.BlastRun, suffix: str) -> bytes:
    writers = {"json": B.export_json, "csv": B.export_csv, "txt": B.export_text}
    with tempfile.TemporaryDirectory() as folder:
        return Path(writers[suffix](run, Path(folder) / f"out.{suffix}")).read_bytes()


class ExportBlastTest(unittest.TestCase):
    def test_equals_the_engine_file_text_for_all_three_formats(self):
        run = blast_run()
        for fmt in ("json", "csv", "txt"):
            with self.subTest(fmt=fmt):
                data = written_blast(run, fmt)
                if fmt == "json":
                    data = data.replace(b"\r\n", b"\n")
                self.assertEqual(api.export_blast(run, fmt), data.decode("utf-8"))

    def test_json_and_txt_are_the_engines_own_texts(self):
        run = blast_run()
        self.assertEqual(api.export_blast(run, "json"), B.run_to_json(run))
        self.assertEqual(api.export_blast(run, "txt"), B.build_text_report(run))

    def test_csv_keeps_the_byte_order_mark_and_crlf(self):
        text = api.export_blast(blast_run(), "csv")
        self.assertTrue(text.startswith("﻿rank,accession"))
        self.assertIn("\r\n", text)

    def test_unknown_format_is_refused(self):
        for fmt in ("xml", "", "CSV", "../x"):
            with self.subTest(fmt=fmt):
                with self.assertRaisesRegex(ValueError, "Supported BLAST export formats: json, csv, txt"):
                    api.export_blast(blast_run(), fmt)
        with self.assertRaisesRegex(ValueError, "Supported BLAST export formats: json, csv, txt"):
            api.export_blast(blast_run(), None)  # type: ignore[arg-type]

    def test_exported_in_all(self):
        self.assertIn("export_blast", api.__all__)


if __name__ == "__main__":
    unittest.main()
