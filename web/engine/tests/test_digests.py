# SPDX-License-Identifier: AGPL-3.0-or-later
"""The result digest: the spike's method, on the exact AnalysisResult the engine returned."""

import copy
import hashlib
import unittest
import importlib.util
import json
import re
from pathlib import Path

from analyses.blast import NCBI_BLAST_URL

from core.report import canonical_json, to_jsonable
from synapse_bridge import session as session_module
from synapse_bridge import net_transport
from synapse_bridge.digests import digest_of, report_digest, strip_run_text, text_digest
from synapse_bridge.dispatch import handle

ROOT = Path(__file__).resolve().parents[3]
PUC19 = ROOT / "data" / "examples" / "pUC19.fasta"


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    if "error" in reply:
        raise AssertionError(reply["error"])
    return reply["ok"]


class ResultDigestTests(unittest.TestCase):
    def setUp(self):
        session_module.reset()
        call("load_text", filename="pUC19.fasta", text=PUC19.read_text(encoding="utf-8"))
        call("select_record", index=0)

    def test_the_digest_is_sha256_of_the_canonical_json_without_the_run_fields(self):
        view = call("run_motif", pattern="GAATTC")
        result = session_module.session.results[view["result_id"]]
        payload = to_jsonable(result)
        del payload["created_at"], payload["python_version"]
        expected = hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()
        self.assertEqual(call("result_digest", result_id=view["result_id"]), expected)

    def test_the_run_fields_do_not_change_the_digest_but_the_science_does(self):
        view = call("run_motif", pattern="GAATTC")
        result = session_module.session.results[view["result_id"]]
        other = copy.copy(result)
        other.created_at, other.python_version = "1999-01-01T00:00:00+00:00", "0.0.0"
        self.assertEqual(digest_of(other), digest_of(result))
        changed = copy.copy(result)
        changed.parameters = {**result.parameters, "pattern": "GGATCC"}
        self.assertNotEqual(digest_of(changed), digest_of(result))

    def test_it_digests_the_whole_result_not_the_reshaped_view(self):
        view = call("run_rna")
        result = session_module.session.results[view["result_id"]]
        # The view carries only the first items of a long list; the digest covers the complete list.
        self.assertIn("first", view["data"]["gc_profile"])
        self.assertEqual(call("result_digest", result_id=view["result_id"]), digest_of(result))

    def test_an_unknown_result_id_is_an_input_error(self):
        reply = handle({"id": 1, "fn": "result_digest", "args": {"result_id": "motif-99"}})
        self.assertEqual(reply["error"]["kind"], "input")


def _recorded():
    spec = importlib.util.spec_from_file_location("recorded_open_request", ROOT / "web" / "engine" / "tests" / "recorded_open_request.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


STAMP = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}")


class RunMomentsTests(unittest.TestCase):
    """The run id and the UTC stamps of a literature or BLAST run are not part of the science."""

    def setUp(self):
        session_module.reset()
        self.addCleanup(net_transport.uninstall_transport)

    def _blast(self):
        net_transport.install_transport(_recorded().serve_recorded("blast", waiting_polls=0), {NCBI_BLAST_URL: "https://relay.example.test/Blast.cgi"})
        call("load_text", filename="pUC19.fasta", text=PUC19.read_text(encoding="utf-8"))
        call("select_record", index=0)
        options = call("blast_options")["defaults"]
        submitted = call("blast_submit", source={"record": 0}, program="blastn", database="refseq_genomic", consent=True,
                         parameters={"evalue": options["evalue"], "max_target_seqs": options["max_target_seqs"]})
        return call("blast_collect", rid=submitted["rid"])

    def test_a_literature_digest_ignores_the_run_id_and_the_stamps_but_not_the_articles(self):
        net_transport.install_transport(_recorded().serve_recorded("literature"), {})
        view = call("literature_search", query="pUC19 cloning vector", consent=True)
        result = session_module.session.results[view["result_id"]]
        before = digest_of(result)
        run = result.data.run
        run.run_id, run.started_at_utc, run.completed_at_utc = "LIT-19990101T000000-000000Z", "1999-01-01T00:00:00+00:00", "1999-01-01T00:00:01+00:00"
        self.assertEqual(digest_of(result), before)
        run.articles[0].title = run.articles[0].title + " changed"
        self.assertNotEqual(digest_of(result), before)

    def test_a_blast_digest_and_report_digest_ignore_the_stamps_but_not_the_hits(self):
        view = self._blast()
        result = session_module.session.results[view["result_id"]]
        report_before = report_digest(json.loads(call("session_report", fmt="json")["text"]["first"]))
        before = digest_of(result)
        result.data.metadata.submitted_at_utc = result.data.metadata.completed_at_utc = "1999-01-01T00:00:00+00:00"
        result.parameters = {**result.parameters, "submitted_at_utc": "1999-01-01T00:00:00+00:00", "completed_at_utc": "1999-01-01T00:00:00+00:00"}
        self.assertEqual(digest_of(result), before)
        self.assertEqual(report_digest(json.loads(call("session_report", fmt="json")["text"]["first"])), report_before)
        result.data.hits[0].accession = "CHANGED"
        self.assertNotEqual(digest_of(result), before)

    def test_the_export_texts_have_no_stamp_left_and_a_changed_hit_changes_the_digest(self):
        view = self._blast()
        for fmt in ("json", "csv", "txt"):
            text = call("blast_export", result_id=view["result_id"], fmt=fmt)["text"]["first"]
            self.assertIsNone(STAMP.search(strip_run_text(text)), fmt)
            self.assertEqual(text_digest(text), text_digest(STAMP.sub("2001-02-03T04:05:06", text)))
        text = call("blast_export", result_id=view["result_id"], fmt="txt")["text"]["first"]
        self.assertNotEqual(text_digest(text), text_digest(text + "x"))
        net_transport.install_transport(_recorded().serve_recorded("literature"), {})
        searched = call("literature_search", query="pUC19 cloning vector", consent=True)
        for fmt in ("json", "csv", "txt", "ris", "bib"):
            exported = call("literature_export", result_id=searched["result_id"], fmt=fmt)["text"]
            text = exported["first"]
            while len(text) < exported["total"]:
                text += call("text_window", result_id=call("literature_export", result_id=searched["result_id"], fmt=fmt)["text_result_id"], field="text", start=len(text), length=20000)["text"]
            self.assertIsNone(re.search(r"LIT-\d{8}T|" + STAMP.pattern, strip_run_text(text)), fmt)


if __name__ == "__main__":
    unittest.main()
