# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Reports bridge: the pipeline status, the session report (JSON and Markdown) and the per-result JSON.

Expected values come from a native pipeline built with the same `core.api` calls, stored through `store_result` in
the same order as the bridge does; only the clock and platform fields are removed before comparing.
"""

import copy
import json
import re
import unittest
from pathlib import Path
from unittest import mock

from analyses import primer as P
from analyses.rna import orf_genetic_code
from core import api
from core.pipeline import create_pipeline
from core.report import build_analysis_report, report_to_markdown
from synapse_bridge import modules_report
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import handle

ROOT = Path(__file__).resolve().parents[3]
PUC19 = ROOT / "data" / "examples" / "pUC19.fasta"
TOO_LARGE = "The report is too large for this browser's memory; the terminal version can write it."
PROTEIN_FASTA = (">bla\nMSIQHFRVALIPFFAAFCLPVFAHPETLVKVKDAEDQLGARVGYIELDLNSGKILESFRPEERFPMMSTFKVLLCGAVLSRVDAGQEQLGRRIHY"
                 "SQNDLVEYSPVTEKHLTDGMTVRELCSAAITMSDNTAANLLLTTIGGPKELTAFLHNMGDHVTRLDRWEPELNEAIPNDERDTTMPAAMATTLRKLLTGELL"
                 "TLASRQQLIDWMEADKVAGPLLRSALPAGWFIADKSGAGERGSRGIIAALGPDGKPSRIVVIYTTGSQATMDERNRQIAEIGASLIKHW\n")


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    if "error" in reply:
        raise AssertionError(reply["error"])
    return reply["ok"]


def read_text(reply):
    """The whole text of a windowed reply, read as the page reads it: `text_window` in windows of 20,000 characters."""
    head = reply["text"]
    assert set(head) == {"total", "first"}, head
    text = ""
    while len(text) < head["total"]:
        window = call("text_window", result_id=reply["text_result_id"], field="text", start=len(text), length=20_000)
        assert window["total_length"] == head["total"]
        text += window["text"]
    assert head["first"] == text[:len(head["first"])]
    return text


def error_of(fn, **args):
    return handle({"id": 1, "fn": fn, "args": args})["error"]


def run_tutorial():
    """The tutorial's steps in the bridge (step 6 with target 380-480, ruling R20)."""
    session_module.reset()
    call("load_text", filename="pUC19.fasta", text=PUC19.read_text(encoding="utf-8"))
    call("select_record", index=0)
    call("run_overview")
    view = call("run_orfs", genetic_code=11)
    call("select_orf", key=view["data"]["orfs"][0]["key"])
    call("run_rna")
    call("run_protein")
    call("run_digest", enzymes=["EcoRI", "HindIII"])
    call("run_primers", target_start=380, target_end=480)


def native_pipeline():
    """The same calls, stored in a native pipeline as the bridge stores them."""
    record = api.load_records(str(PUC19))[0]
    record.source_path = "pUC19.fasta"
    pipeline = create_pipeline(record.sequence, record.description or record.identifier, 0, record.topology)
    pipeline.attach_record(record)
    store = pipeline.store_result
    store(api.sequence_overview(record, profile_window=100, profile_step=1))
    orfs = api.find_orfs(record, genetic_code=11)
    store(orfs)
    raw = orfs.data["orfs"][0]
    raw["search_parameters"] = dict(orfs.data.get("parameters", {}))
    pipeline.set_selected_orf(raw)
    dna, _label = pipeline.get_rna_source_dna()
    store(api.analyze_rna(dna, profile_window=100, profile_step=1, genetic_code=orf_genetic_code(raw),
                          sequence_type="DNA"))
    pipeline.context.protein_source = "Selected ORF"  # the terminal's protein menu sets it before it stores
    store(api.analyze_protein_from_cds(raw, sequence_type="DNA"))
    store(api.restriction_digest(record, ["EcoRI", "HindIII"], topology=None, include_possible=False))
    first, last = P.target_interval(record.length, 380, 480)
    store(api.design_primers(record, first, last, config=P.ProfessionalPrimerConfig()))
    return pipeline


def stripped(report):
    """The report without what differs between two runs: the clock, the platform and each result's creation time."""
    report = copy.deepcopy(report)
    report.pop("generated_at")
    report["software"].pop("python_version")
    report["software"].pop("platform")
    for entry in report["analyses"]:
        entry.pop("created_at")
    return report


def as_json(report):
    return json.loads(json.dumps(report))


class StatusTests(unittest.TestCase):
    def test_status_equals_the_native_status(self):
        run_tutorial()
        native = native_pipeline().context.status_report()
        self.assertEqual(native["source_path"], "pUC19.fasta")
        self.assertEqual(call("pipeline_status"), native)

    def test_protein_source_is_set_as_the_terminal_sets_it(self):
        run_tutorial()
        status = call("pipeline_status")
        self.assertEqual(status["protein_source"], "Selected ORF")
        # The terminal's RNA menu leaves rna_source empty (only the pipeline's own transcription sets it).
        self.assertIsNone(status["rna_source"])

    def test_a_protein_record_sets_the_record_source(self):
        session_module.reset()
        call("load_text", filename="p.fasta", text=PROTEIN_FASTA)
        call("select_record", index=0)
        call("run_protein")
        self.assertEqual(call("pipeline_status")["protein_source"], "Protein record")

    def test_no_record_is_an_input_error(self):
        session_module.reset()
        error = error_of("pipeline_status")
        self.assertEqual(error["kind"], "input")
        self.assertIn("No record is selected", error["message"])
        self.assertEqual(error_of("session_report", fmt="json")["kind"], "input")


class ReportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        run_tutorial()
        cls.reply = call("session_report", fmt="json")
        cls.reply_text = read_text(cls.reply)  # a newer report replaces the older one in the worker
        cls.md = call("session_report", fmt="md")
        cls.md_text = read_text(cls.md)
        cls.native = native_pipeline()

    def test_filenames_follow_the_terminal(self):
        self.assertRegex(self.reply["filename"], r"^synapse_report_\d{8}_\d{6}\.json$")
        self.assertRegex(self.md["filename"], r"^synapse_report_\d{8}_\d{6}\.md$")

    def test_json_equals_the_native_report(self):
        report = json.loads(self.reply_text)
        self.assertEqual(stripped(report), stripped(as_json(build_analysis_report(self.native))))
        modules = [entry["module"] for entry in report["analyses"]]
        self.assertEqual(modules, sorted(modules))
        self.assertEqual(set(modules), {"sequence", "orf", "rna", "protein", "restriction", "primer"})

    def test_json_text_is_the_terminal_exports_text(self):
        report = json.loads(self.reply_text)
        self.assertEqual(self.reply_text, json.dumps(report, indent=2, ensure_ascii=False, sort_keys=False) + "\n")

    def test_markdown_is_report_to_markdown(self):
        report = build_analysis_report(session_module.session.pipeline)
        mask = lambda text: re.sub(r"created: \S+|Generated: \S+|Python \S+, [^\n]+", "X", text)  # noqa: E731
        self.assertEqual(mask(self.md_text), mask(report_to_markdown(report)))
        self.assertIn("### protein #1", self.md_text)
        self.assertTrue(self.md_text.rstrip().endswith(report["disclaimer"]))

    def test_unknown_format_is_an_input_error(self):
        self.assertEqual(error_of("session_report", fmt="pdf")["kind"], "input")

    def test_memory_error_has_the_exact_message(self):
        result_id = next(iter(session_module.session.results))
        with mock.patch.object(modules_report, "build_analysis_report", side_effect=MemoryError):
            for fmt in ("json", "md"):
                self.assertEqual(error_of("session_report", fmt=fmt), {"kind": "input", "message": TOO_LARGE})
            self.assertEqual(error_of("result_json", result_id=result_id), {"kind": "input", "message": TOO_LARGE})


class WindowedReplyTests(unittest.TestCase):
    """A report stays in the worker: the reply carries only `{"total", "first"}` (a genome's report is 85 MB)."""

    def test_the_reply_holds_the_first_window_only_and_the_windows_give_the_whole_text(self):
        run_tutorial()
        reply = call("session_report", fmt="json")
        self.assertNotIsInstance(reply["text"], str)
        self.assertEqual(reply["text"]["total"], len(read_text(reply)))
        self.assertGreater(reply["text"]["total"], 20_000)
        self.assertEqual(len(reply["text"]["first"]), 20_000)
        self.assertEqual(json.dumps(reply)[:0], "")  # the reply is JSON-serializable

    def test_a_newer_report_replaces_the_older_one_in_the_worker(self):
        run_tutorial()
        first = call("session_report", fmt="json")
        second = call("session_report", fmt="md")
        self.assertNotEqual(first["text_result_id"], second["text_result_id"])
        self.assertNotIn(first["text_result_id"], session_module.session.results)
        self.assertEqual(error_of("text_window", result_id=first["text_result_id"], field="text", start=0,
                                  length=10)["kind"], "input")

    def test_the_kept_text_is_not_part_of_the_report(self):
        run_tutorial()
        call("session_report", fmt="json")
        modules = [entry["module"] for entry in json.loads(read_text(call("session_report", fmt="json")))["analyses"]]
        self.assertNotIn("session_report", modules)
        self.assertEqual(session_module.session.pipeline.context.results.keys() & {"session_report"}, set())


class TextWindowCodePointTests(unittest.TestCase):
    def test_text_window_indexes_and_cuts_code_points_not_utf16_units(self):
        # The page counts code points too (codePoints in session.svelte.ts): this pins the contract both sides rely on.
        run_tutorial()
        result = session_module._keep_text("session_report", "ab\U0001F600cd\U0001F9EC")
        self.assertEqual(result["text"]["total"], 6)
        window = call("text_window", result_id=result["text_result_id"], field="text", start=2, length=2)
        self.assertEqual(window, {"start": 2, "text": "\U0001F600c", "total_length": 6})
        self.assertEqual(call("text_window", result_id=result["text_result_id"], field="text", start=3, length=9)["text"],
                         "cd\U0001F9EC")


class ReportDigestTests(unittest.TestCase):
    def test_digest_ignores_the_run_and_equals_the_native_one(self):
        from synapse_bridge.digests import report_digest
        run_tutorial()
        text = read_text(call("session_report", fmt="json"))
        native = as_json(build_analysis_report(native_pipeline()))
        self.assertEqual(call("report_text_digest", text=text), report_digest(native))
        changed = copy.deepcopy(native)
        changed["generated_at"] = "2000-01-01T00:00:00"
        changed["software"]["platform"] = "elsewhere"
        changed["analyses"][0]["python_version"] = "0.0"
        self.assertEqual(report_digest(changed), report_digest(native))
        changed["analyses"][0]["module"] = "other"
        self.assertNotEqual(report_digest(changed), report_digest(native))


class ResultJsonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        run_tutorial()
        cls.native = native_pipeline()

    def test_result_json_holds_only_that_result(self):
        result_id = next(key for key in session_module.session.results if key.startswith("protein-"))
        reply = call("result_json", result_id=result_id)
        self.assertRegex(reply["filename"], r"^synapse_protein_\d{8}_\d{6}\.json$")
        text = read_text(reply)
        report = json.loads(text)
        self.assertEqual(report["analysis_count"], 1)
        context = copy.copy(self.native.context)
        context.results = {"protein": self.native.context.results["protein"]}
        self.assertEqual(stripped(report), stripped(as_json(build_analysis_report(context))))
        self.assertEqual(text, json.dumps(report, indent=2, ensure_ascii=False, sort_keys=False) + "\n")

    def test_unknown_result_is_an_input_error(self):
        error = error_of("result_json", result_id="protein-999")
        self.assertEqual(error["kind"], "input")
        self.assertIn("No result with id protein-999", error["message"])

    def test_it_leaves_the_session_report_unchanged(self):
        before = json.loads(read_text(call("session_report", fmt="json")))["analysis_count"]
        call("result_json", result_id=next(iter(session_module.session.results)))
        self.assertEqual(json.loads(read_text(call("session_report", fmt="json")))["analysis_count"], before)


if __name__ == "__main__":
    unittest.main()
