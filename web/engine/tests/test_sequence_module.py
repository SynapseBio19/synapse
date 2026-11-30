# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Sequence tab bridge: windows of the record and the motif search."""

import json
import unittest
from pathlib import Path

from core import api
from core.report import to_jsonable
from core.seqtools import complement
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import handle

ROOT = Path(__file__).resolve().parents[3]
PUC19 = ROOT / "data" / "examples" / "pUC19.fasta"


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    if "error" in reply:
        raise AssertionError(reply["error"])
    return reply["ok"]


def error_of(fn, **args):
    return handle({"id": 1, "fn": fn, "args": args})["error"]


def start(text=None, name="pUC19.fasta"):
    session_module.reset()
    call("load_text", filename=name, text=text if text is not None else PUC19.read_text(encoding="utf-8"))
    call("select_record", index=0)


class SequenceWindowTests(unittest.TestCase):
    def setUp(self):
        start()
        self.record = api.load_records(str(PUC19))[0]

    def test_window_is_the_records_own_slice(self):
        window = call("sequence_window", start=0, length=60)
        self.assertEqual(window["start"], 0)
        self.assertEqual(window["total_length"], 2686)
        self.assertEqual(window["sequence"], self.record.sequence[:60])
        self.assertNotIn("complement", window)
        json.dumps(window)

    def test_window_is_cut_at_the_end(self):
        window = call("sequence_window", start=2640, length=20_000)
        self.assertEqual(window["sequence"], self.record.sequence[2640:])
        self.assertEqual(len(window["sequence"]), 46)

    def test_complement_equals_the_core_helper(self):
        window = call("sequence_window", start=300, length=120, strand="both")
        self.assertEqual(window["complement"], complement(self.record.sequence[300:420]))
        self.assertEqual(len(window["complement"]), len(window["sequence"]))

    def test_maximum_window_is_allowed_and_one_more_is_an_input_error(self):
        self.assertEqual(len(call("sequence_window", start=0, length=20_000)["sequence"]), 2686)
        error = error_of("sequence_window", start=0, length=20_001)
        self.assertEqual(error["kind"], "input")
        self.assertIn("20,000", error["message"])

    def test_bad_arguments_are_input_errors(self):
        for args in ({"start": -1, "length": 10}, {"start": 2686, "length": 10}, {"start": 0, "length": 0},
                     {"start": 0, "length": 10, "strand": "-"}, {"start": 1.5, "length": 10},
                     {"start": 0, "length": True}):
            self.assertEqual(error_of("sequence_window", **args)["kind"], "input", args)

    def test_needs_a_selected_nucleotide_record(self):
        session_module.reset()
        self.assertEqual(error_of("sequence_window", start=0, length=10)["kind"], "input")
        start(">p\nMKTAYIAKQRQISFVKSHFSRQ\n", "p.fasta")
        error = error_of("sequence_window", start=0, length=10)
        self.assertEqual(error["kind"], "input")
        self.assertIn("DNA or RNA", error["message"])

    def test_rna_record_keeps_its_letters(self):
        start(">r\nACGUACGUAAGGCCUU\n", "r.fasta")
        window = call("sequence_window", start=0, length=16, strand="both")
        self.assertEqual(window["sequence"], "ACGUACGUAAGGCCUU")
        self.assertEqual(window["complement"], "UGCAUGCAUUCCGGAA")


class RunMotifTests(unittest.TestCase):
    def setUp(self):
        start()
        self.record = api.load_records(str(PUC19))[0]

    def test_result_matches_the_engine(self):
        view = call("run_motif", pattern="GAATTC")
        expected = to_jsonable(api.find_motif(self.record, "GAATTC").data)
        self.assertEqual(view["module"], "motif")
        self.assertEqual(view["data"], expected)
        # GAATTC is its own reverse complement: one hit per strand at 396-401.
        self.assertEqual(view["data"]["hit_total"], 2)
        self.assertEqual([(h["strand"], h["start_1_based"], h["end_1_based"]) for h in view["data"]["hits"]],
                         [("+", 396, 401), ("-", 396, 401)])
        json.dumps(view)

    def test_find_motif_is_the_same_function(self):
        self.assertEqual(call("find_motif", pattern="GAATTC")["data"]["hits"],
                         call("run_motif", pattern="GAATTC")["data"]["hits"])

    def test_one_strand_only(self):
        both = call("run_motif", pattern="GGATCC")["data"]
        plus = call("run_motif", pattern="GGATCC", both_strands=False)["data"]
        self.assertTrue(all(hit["strand"] == "+" for hit in plus["hits"]))
        self.assertLessEqual(plus["hit_total"], both["hit_total"])

    def test_many_hits_are_trimmed_and_paged(self):
        view = call("run_motif", pattern="N")
        total = view["data"]["hit_total"]
        self.assertEqual(total, 2 * 2686)
        self.assertEqual(len(view["data"]["hits"]), 500)
        page = call("page", result_id=view["result_id"], field="hits", offset=500, limit=500,
                    fields=["start_0based", "end_0based_inclusive", "strand"])
        self.assertEqual(page["total"], total)
        self.assertEqual(len(page["items"]), 500)
        self.assertEqual(set(page["items"][0]), {"start_0based", "end_0based_inclusive", "strand"})

    def test_truncated_by_the_engine_cap(self):
        start(">long" + chr(10) + "ACGT" * 1500 + chr(10), "long.fasta")  # 6,000 bases: 12,000 hits of N on both strands
        view = call("run_motif", pattern="N")
        self.assertTrue(view["data"]["truncated"])
        self.assertEqual(view["data"]["hit_total"], 12_000)
        self.assertEqual(len(view["data"]["hits"]), 500)
        page = call("page", result_id=view["result_id"], field="hits", offset=9_900, limit=500)
        self.assertEqual(page["total"], 10_000)  # the engine keeps max_hits
        self.assertEqual(len(page["items"]), 100)

    def test_invalid_pattern_is_an_input_error(self):
        self.assertEqual(error_of("run_motif", pattern="GAAXTC")["kind"], "input")

    def test_a_new_run_replaces_the_result_and_the_pipeline_keeps_one(self):
        first = call("run_motif", pattern="GAATTC")["result_id"]
        second = call("run_motif", pattern="GGATCC")["result_id"]
        self.assertNotEqual(first, second)
        self.assertEqual(error_of("page", result_id=first, field="hits", offset=0, limit=5)["kind"], "input")
        self.assertEqual(len(session_module.session.pipeline.results["motif"]), 1)

    def test_origin_spanning_hit_on_the_circle(self):
        text = ">c topology=circular\nTTCAAAAAAAAAAAAAAAGAA\n"
        start(text, "c.fasta")
        hits = call("run_motif", pattern="GAATTC", both_strands=False)["data"]["hits"]
        self.assertEqual(len(hits), 1)
        self.assertLess(hits[0]["end_0based_inclusive"], hits[0]["start_0based"])
        self.assertLess(hits[0]["end_1_based"], hits[0]["start_1_based"])

    def test_needs_a_selected_record(self):
        session_module.reset()
        self.assertEqual(error_of("run_motif", pattern="GAATTC")["kind"], "input")


if __name__ == "__main__":
    unittest.main()
