# SPDX-License-Identifier: AGPL-3.0-or-later
"""Generic paging of list-valued result fields and the bridge's trimming of the pipeline results."""

import json
import unittest
from pathlib import Path
from unittest import mock

from core.models import AnalysisResult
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


def start():
    session_module.reset()
    call("load_text", filename="pUC19.fasta", text=PUC19.read_text(encoding="utf-8"))
    call("select_record", index=0)


class GenericPagingTests(unittest.TestCase):
    def setUp(self):
        start()
        candidates = [{"start": i, "stop": i + 10, "score": i * 0.5, "note": f"c{i}"} for i in range(7)]
        result = AnalysisResult(module="rna", data={"hairpins": {"candidates": candidates}, "title": "t"})
        self.result_id = session_module._keep_result("rna", result)
        self.candidates = candidates

    def test_nested_field_pages_with_projection(self):
        page = call("page", result_id=self.result_id, field="hairpins.candidates", offset=2, limit=3,
                    fields=["start", "score"])
        self.assertEqual(page["total"], 7)
        self.assertEqual(page["items"], [{"start": i, "score": i * 0.5} for i in (2, 3, 4)])
        json.dumps(page)

    def test_without_projection_returns_whole_items(self):
        page = call("page", result_id=self.result_id, field="hairpins.candidates", offset=5, limit=10)
        self.assertEqual(page["items"], self.candidates[5:])
        self.assertEqual(page["total"], 7)

    def test_unknown_field_is_an_input_error_naming_it(self):
        error = error_of("page", result_id=self.result_id, field="hairpins.nothing", offset=0, limit=5)
        self.assertEqual(error["kind"], "input")
        self.assertIn("hairpins.nothing", error["message"])

    def test_non_list_field_is_an_input_error(self):
        error = error_of("page", result_id=self.result_id, field="title", offset=0, limit=5)
        self.assertEqual(error["kind"], "input")
        self.assertIn("title", error["message"])

    def test_fields_must_be_a_non_empty_list_of_strings(self):
        for bad in ("start", [], ["start", 3], {"start": 1}, 5):
            with self.subTest(fields=bad):
                error = error_of("page", result_id=self.result_id, field="hairpins.candidates", offset=0, limit=5,
                                 fields=bad)
                self.assertEqual(error["kind"], "input")
                self.assertIn("fields", error["message"])

    def test_unknown_projection_key_is_an_input_error(self):
        error = error_of("page", result_id=self.result_id, field="hairpins.candidates", offset=0, limit=5,
                         fields=["start", "missing"])
        self.assertEqual(error["kind"], "input")
        self.assertIn("missing", error["message"])

    def test_unknown_result_and_bad_window(self):
        self.assertEqual(error_of("page", result_id="rna-99", field="x", offset=0, limit=5)["kind"], "input")
        self.assertEqual(error_of("page", result_id=self.result_id, field="hairpins.candidates",
                                  offset=-1, limit=5)["kind"], "input")

    def test_large_list_is_paged_without_converting_the_payload(self):
        # Ruling R4: only the requested window is converted to JSON, never the whole result payload.
        big = [{"start": i, "end": i + 3} for i in range(100_000)]
        result = AnalysisResult(module="rna", data={"structure": {"hairpins": big}, "rna": "ACGU" * 50_000})
        result_id = session_module._keep_result("rna", result)
        seen = []
        real = session_module.to_jsonable

        def counting(value, *args, **kwargs):
            seen.append(value)
            return real(value, *args, **kwargs)

        with mock.patch.object(session_module, "to_jsonable", side_effect=counting):
            page = call("page", result_id=result_id, field="structure.hairpins", offset=50_000, limit=4)
        self.assertEqual(page, {"items": big[50_000:50_004], "total": 100_000})
        self.assertTrue(seen)
        for value in seen:
            self.assertFalse(value is result.data, "the whole result payload was converted")
            self.assertFalse(value is big, "the whole list was converted")
            if isinstance(value, (list, tuple, dict, str)):
                self.assertLessEqual(len(value), 4, "more than the requested window was converted")

    def test_orf_paging_is_unchanged(self):
        view = call("run_orfs", genetic_code=11)
        page = call("page", result_id=view["result_id"], field="orfs", offset=1, limit=3)
        self.assertEqual(page["items"], view["data"]["orfs"][1:4])
        self.assertEqual(page["total"], view["data"]["orf_total"])


class ResultTrimmingTests(unittest.TestCase):
    def test_pipeline_keeps_one_result_per_module(self):
        start()
        call("run_orfs", genetic_code=11)
        orf_view = call("run_orfs", genetic_code=11, min_length=300)
        orf_module = orf_view["module"]
        call("run_overview")
        overview_module = call("run_overview", profile_window=50)["module"]
        results = session_module.session.pipeline.results
        self.assertEqual(len(results[orf_module]), 1)
        self.assertEqual(len(results[overview_module]), 1)
        self.assertIs(results[orf_module][0], session_module.session.results[orf_view["result_id"]])
        self.assertTrue(session_module.session.pipeline.context.completed[orf_module])

    def test_trim_helper_works_for_any_module(self):
        start()
        pipeline = session_module.session.pipeline
        for n in range(3):
            pipeline.store_result(AnalysisResult(module="rna", data={"n": n}))
        session_module._trim_pipeline("rna")
        self.assertEqual([r.data["n"] for r in pipeline.results["rna"]], [2])


if __name__ == "__main__":
    unittest.main()
