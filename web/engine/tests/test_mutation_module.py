# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Mutation bridge: the terminal's mutation menu (compare, coding consequences, report, self-test), the engine's data.

Every bridge function is compared with the `core.api` result it wraps and with what the terminal's menu computes for the
same records (data/examples/dna.fasta: record 1 is the reference, record 3 the missense variant).
"""

import contextlib
import io
import json
import unittest
from pathlib import Path

from analyses.mutation import (build_mutation_report, calculate_mutation_statistics, hgvs_c_allele, mutation_hgvs_c,
                               mutation_hgvs_p, run_mutation_self_test)
from core import api
from core.report import to_jsonable
from ui.mutation_menu import print_mutation_report
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import REGISTRY
from tests.test_restriction_module import call, error_of, load, shaped, start

ROOT = Path(__file__).resolve().parents[3]
DNA_FASTA = ROOT / "data" / "examples" / "dna.fasta"
SHOWN = 500
PAGED = ["mutations"]
TEXTS = ["aligned_reference", "aligned_variant"]
NEW = 14  # the first record added to the 14 of dna.fasta
RUN_FIELDS = ("reference_record", "variant_record", "hgvs_allele")
HGVS_KEYS = ("hgvs_c", "hgvs_p")


def begin():
    start(DNA_FASTA.read_text(encoding="utf-8"), "dna.fasta")
    records = session_module.session.records
    assert len(records) == NEW
    return records


def bare(items):
    """The mutation items without the HGVS keys the bridge adds."""
    return [{key: value for key, value in item.items() if key not in HGVS_KEYS} for item in items]


def without(data, names):
    """The view's data without `names` and without the HGVS texts the bridge adds to each mutation."""
    shown = {key: value for key, value in data.items() if key not in names}
    if isinstance(shown.get("mutations"), dict):
        shown["mutations"] = {**shown["mutations"], "first": bare(shown["mutations"]["first"])}
    return shown


def native(records, reference, variant):
    return api.compare_sequences(
        records[reference], records[variant],
        reference_name=records[reference].description or records[reference].identifier,
        variant_name=records[variant].description or records[variant].identifier)


class RunMutationTests(unittest.TestCase):
    def test_functions_are_registered(self):
        for name in ("run_mutation", "run_coding", "mutation_report", "mutation_self_test"):
            self.assertIn(name, REGISTRY)

    def test_data_equals_the_engines_comparison(self):
        records = begin()
        view = call("run_mutation", reference_index=0, variant_index=2)
        expected = native(records, 0, 2)
        json.dumps(view)
        self.assertEqual(view["module"], "mutation")
        self.assertEqual(view["parameters"], to_jsonable(expected.parameters))
        self.assertEqual(view["warnings"], to_jsonable(expected.warnings))
        self.assertEqual(view["limitations"], to_jsonable(expected.limitations))
        self.assertEqual(view["input_sha256"], expected.input_sequence_sha256)
        self.assertEqual(without(view["data"], RUN_FIELDS),
                         shaped(to_jsonable(expected.data), lists=PAGED, texts=TEXTS))
        self.assertEqual(view["data"]["mutations"]["total"], 1)

    def test_statistics_need_no_recomputation(self):
        # The terminal recomputes the statistics after the comparison (ui/mutation_menu.py); the engine's own are equal.
        records = begin()
        data = native(records, 0, 2).data
        self.assertEqual(data.statistics,
                         calculate_mutation_statistics(data.mutations, reference_length=data.reference_length))
        call("run_mutation", reference_index=0, variant_index=2)
        stored = session_module.session.pipeline.results["mutation"][-1]
        self.assertEqual(stored.data.statistics, data.statistics)

    def test_both_record_hashes_are_in_the_view(self):
        records = begin()
        data = call("run_mutation", reference_index=0, variant_index=2)["data"]
        self.assertEqual(data["reference_record"],
                         {"index": 0, "identifier": records[0].identifier, "length": 99,
                          "sha256": records[0].sequence_sha256})
        self.assertEqual(data["variant_record"]["sha256"], records[2].sequence_sha256)
        self.assertEqual(data["variant_record"]["index"], 2)

    def test_records_may_come_from_any_file(self):
        records = begin()
        load("other.fasta", ">other\n" + records[2].sequence + "\n")
        data = call("run_mutation", reference_index=0, variant_index=NEW)["data"]
        self.assertEqual(data["variant_record"]["identifier"], "other")
        self.assertEqual(data["mutations"]["total"], 1)

    def test_identical_records_have_no_mutations(self):
        begin()
        data = call("run_mutation", reference_index=0, variant_index=0)["data"]
        self.assertEqual(data["statistics"]["total_mutations"], 0)
        self.assertEqual(data["mutations"], {"total": 0, "first": []})

    def test_mutations_and_alignment_rows_are_paged(self):
        records = begin()
        view = call("run_mutation", reference_index=0, variant_index=4)
        result_id = view["result_id"]
        expected = to_jsonable(native(records, 0, 4).data)
        window = call("page", result_id=result_id, field="mutations", offset=0, limit=SHOWN)
        self.assertEqual(bare(window["items"]), expected["mutations"])
        self.assertEqual(window["total"], view["data"]["mutations"]["total"])
        text = call("text_window", result_id=result_id, field="aligned_reference", start=0, length=20_000)
        self.assertEqual(text["text"], expected["aligned_reference"])
        self.assertEqual(view["data"]["aligned_variant"]["first"], expected["aligned_variant"][:SHOWN])

    def test_a_pasted_record_with_an_iupac_symbol_equals_the_engine(self):
        records = begin()
        pasted = records[0].sequence[:10] + "R" + records[0].sequence[11:]
        load("pasted.fasta", f">pasted\n{pasted}\n")
        names = {"reference_name": records[0].description or records[0].identifier, "variant_name": "pasted"}
        try:
            expected = api.compare_sequences(records[0], records[NEW], **names)
        except ValueError as engine_error:
            # The engine cannot tell this sequence's type: its own sentence is the error (declaring DNA lets it run).
            self.assertEqual(error_of("run_mutation", reference_index=0, variant_index=NEW),
                             {"kind": "input", "message": str(engine_error)})
            call("declare_type", index=NEW, declared="DNA")
            expected = api.compare_sequences(records[0], records[NEW], **names)
        view = call("run_mutation", reference_index=0, variant_index=NEW)
        self.assertEqual(without(view["data"], RUN_FIELDS),
                         shaped(to_jsonable(expected.data), lists=PAGED, texts=TEXTS))
        self.assertEqual(view["warnings"], to_jsonable(expected.warnings))

    def test_a_protein_record_is_the_engines_input_error(self):
        records = begin()
        load("protein.fasta", ">protein\nMKVLAAGIVGLLLAQPSTW\n")
        with self.assertRaises(ValueError) as caught:
            api.compare_sequences(records[0], records[NEW])
        message = str(caught.exception)
        self.assertEqual(error_of("run_mutation", reference_index=0, variant_index=NEW),
                         {"kind": "input", "message": message})
        self.assertIn("PROTEIN", message)

    def test_bad_indexes_are_input_errors(self):
        begin()
        self.assertEqual(error_of("run_mutation", reference_index=0, variant_index=99)["kind"], "input")
        self.assertEqual(error_of("run_mutation", reference_index=-1, variant_index=0)["kind"], "input")
        self.assertEqual(error_of("run_mutation", reference_index=True, variant_index=0)["kind"], "input")

    def test_the_result_is_stored_in_the_pipeline_as_an_analysis_result(self):
        begin()
        call("run_mutation", reference_index=0, variant_index=2)
        call("run_mutation", reference_index=0, variant_index=1)
        stored = session_module.session.pipeline.results["mutation"]
        self.assertEqual(len(stored), 1)  # only the newest of a module is kept
        self.assertEqual(stored[0].module, "mutation")


class HgvsTests(unittest.TestCase):
    """The HGVS texts are the engine's, computed as the terminal's report computes them."""

    @staticmethod
    def expected(comparison):
        reference = comparison.aligned_reference.replace("-", "") or None
        return [(mutation_hgvs_c(m, reference), mutation_hgvs_p(m) if m.effect else None) for m in comparison.mutations], (
            hgvs_c_allele(comparison.mutations, reference) if comparison.mutations and reference else None)

    def test_each_mutation_and_the_allele_equal_the_engines_functions(self):
        records = begin()
        for variant in (2, 4, 7, 10):
            view = call("run_mutation", reference_index=0, variant_index=variant)
            texts, allele = self.expected(native(records, 0, variant).data)
            items = view["data"]["mutations"]["first"]
            self.assertEqual([(item["hgvs_c"], item["hgvs_p"]) for item in items], texts)
            self.assertEqual(view["data"]["hgvs_allele"], allele)
        view = call("run_mutation", reference_index=0, variant_index=2)
        self.assertTrue(view["data"]["mutations"]["first"][0]["hgvs_p"].startswith("p.("))

    def test_paged_items_carry_them(self):
        records = begin()
        view = call("run_mutation", reference_index=0, variant_index=10)
        texts, _ = self.expected(native(records, 0, 10).data)
        window = call("page", result_id=view["result_id"], field="mutations", offset=0, limit=SHOWN)
        self.assertEqual([(item["hgvs_c"], item["hgvs_p"]) for item in window["items"]], texts)
        self.assertEqual(window["items"], view["data"]["mutations"]["first"])

    def test_no_mutations_no_allele(self):
        begin()
        data = call("run_mutation", reference_index=0, variant_index=0)["data"]
        self.assertIsNone(data["hgvs_allele"])

    def test_the_coding_result_has_them_too(self):
        records = begin()
        call("run_mutation", reference_index=0, variant_index=2)
        view = call("run_coding")
        expected = api.coding_consequences(native(records, 0, 2)).data["comparison"]
        texts, allele = self.expected(expected)
        items = view["data"]["comparison"]["mutations"]["first"]
        self.assertEqual([(item["hgvs_c"], item["hgvs_p"]) for item in items], texts)
        self.assertEqual(view["data"]["comparison"]["hgvs_allele"], allele)
        window = call("page", result_id=view["result_id"], field="comparison.mutations", offset=0, limit=SHOWN)
        self.assertEqual(window["items"], items)


class RunCodingTests(unittest.TestCase):
    def test_needs_a_comparison_first(self):
        begin()
        self.assertEqual(error_of("run_coding"), {"kind": "input", "message": "Run a sequence comparison first."})
        call("run_mutation", reference_index=0, variant_index=2)
        call("select_record", index=0)  # selecting a record drops the results
        self.assertEqual(error_of("run_coding")["message"], "Run a sequence comparison first.")

    def test_equals_the_wrapper(self):
        records = begin()
        call("run_mutation", reference_index=0, variant_index=2)
        view = call("run_coding")
        expected = api.coding_consequences(native(records, 0, 2))
        json.dumps(view)
        self.assertEqual(view["module"], "mutation_coding")
        self.assertEqual(view["warnings"], to_jsonable(expected.warnings))
        self.assertEqual(view["limitations"], to_jsonable(expected.limitations))
        data = view["data"]
        self.assertEqual(data["coding"], to_jsonable(expected.data["coding"]))
        self.assertIsNone(data["cds_source"])
        self.assertEqual(data["frame_warnings"], expected.data["frame_warnings"])
        self.assertEqual(without(data["comparison"], RUN_FIELDS),
                         shaped(to_jsonable(expected.data["comparison"]), lists=PAGED, texts=TEXTS))
        stored = session_module.session.pipeline.results["mutation_coding"]
        self.assertEqual(len(stored), 1)

    def test_entered_cds_are_used(self):
        records = begin()
        call("run_mutation", reference_index=0, variant_index=2)
        reference, variant = records[0].sequence[:-3], records[2].sequence[:-3]
        view = call("run_coding", reference_cds=reference, variant_cds=variant)
        expected = api.coding_consequences(native(records, 0, 2), reference_cds=reference, variant_cds=variant)
        self.assertEqual(view["data"]["coding"], to_jsonable(expected.data["coding"]))

    def test_the_selected_orf_is_used_only_for_the_selected_reference(self):
        records = begin()
        orfs = call("run_orfs")["data"]["orfs"]
        call("select_orf", key=orfs[0]["key"])
        raw = session_module.session.pipeline.context.selected_orf
        call("run_mutation", reference_index=0, variant_index=2)
        view = call("run_coding")
        expected = api.coding_consequences(native(records, 0, 2), selected_orf=raw)
        self.assertEqual(view["data"]["cds_source"], expected.data["cds_source"])
        self.assertIsNotNone(view["data"]["cds_source"])
        self.assertEqual(view["data"]["coding"], to_jsonable(expected.data["coding"]))
        # Not asked for: the aligned sequences are the CDS.
        self.assertIsNone(call("run_coding", use_selected_orf=False)["data"]["cds_source"])
        # A reference that is not the selected record: the ORF is not used.
        call("run_mutation", reference_index=1, variant_index=2)
        self.assertIsNone(call("run_coding")["data"]["cds_source"])

    def test_orf_with_a_variant_of_another_length_asks_for_the_variant_cds(self):
        begin()
        call("select_orf", key=call("run_orfs")["data"]["orfs"][0]["key"])
        call("run_mutation", reference_index=0, variant_index=7)
        message = ("Variant length differs from the reference: enter the variant CDS explicitly "
                   "(ORF coordinates do not carry over).")
        self.assertEqual(error_of("run_coding"), {"kind": "input", "message": message})
        self.assertIsNotNone(call("run_coding", use_selected_orf=False))


class ReportTests(unittest.TestCase):
    def test_needs_a_comparison_first(self):
        begin()
        self.assertEqual(error_of("mutation_report")["message"], "Run a sequence comparison first.")

    def test_text_equals_the_engines_report_with_the_alignment(self):
        records = begin()
        call("run_mutation", reference_index=0, variant_index=8)
        reply = call("mutation_report")
        expected = build_mutation_report(native(records, 0, 8).data, include_alignment=True)
        self.assertEqual(reply["text"]["total"], len(expected))
        self.assertEqual(reply["text"]["first"], expected[:SHOWN])
        rest = call("text_window", result_id=reply["result_id"], field="report_text", start=0, length=20_000)
        self.assertEqual(rest["text"], expected[:20_000])
        self.assertIn("GLOBAL ALIGNMENT", expected)

    def test_is_the_text_the_terminal_prints(self):
        # print_mutation_report(result, include_alignment=True) prints build_mutation_report(...) and a line break.
        records = begin()
        data = native(records, 0, 8).data
        printed = io.StringIO()
        with contextlib.redirect_stdout(printed):
            print_mutation_report(data, include_alignment=True)
        self.assertEqual(printed.getvalue(), build_mutation_report(data, include_alignment=True) + "\n")

    def test_after_a_coding_run_the_report_has_the_coding_analysis(self):
        # The terminal's choice 3 changes the result choice 4 prints.
        records = begin()
        call("run_mutation", reference_index=0, variant_index=2)
        call("run_coding")
        coded = api.coding_consequences(native(records, 0, 2)).data["comparison"]
        expected = build_mutation_report(coded, include_alignment=True)
        reply = call("mutation_report")
        self.assertIn("CODING ANALYSIS", expected)
        self.assertEqual(reply["text"]["first"], expected[:SHOWN])
        self.assertEqual(reply["text"]["total"], len(expected))


    def test_the_coding_analysis_can_be_left_out(self):
        # After an ORF change the page does not present a coding run of another ORF as current.
        records = begin()
        call("run_mutation", reference_index=0, variant_index=2)
        call("run_coding")
        expected = build_mutation_report(native(records, 0, 2).data, include_alignment=True)
        reply = call("mutation_report", include_coding=False)
        self.assertNotIn("CODING ANALYSIS", expected)
        self.assertEqual(reply["text"]["total"], len(expected))
        self.assertEqual(reply["text"]["first"], expected[:SHOWN])
        self.assertEqual(error_of("mutation_report", include_coding="no")["kind"], "input")


class ResetTests(unittest.TestCase):
    def test_a_reset_and_a_restore_forget_the_current_comparison(self):
        from synapse_bridge import modules_mutation
        begin()
        call("run_mutation", reference_index=0, variant_index=2)
        self.assertTrue(modules_mutation._current)
        session_module.reset()
        self.assertEqual(modules_mutation._current, {})
        begin()
        call("run_mutation", reference_index=0, variant_index=2)
        call("restore", state={"records": [], "selected_record": None, "selected_orf_key": None, "params": {},
                               "declared": {}})
        self.assertEqual(modules_mutation._current, {})
        self.assertEqual(error_of("mutation_report")["message"], "Run a sequence comparison first.")


class SelfTestTests(unittest.TestCase):
    def test_equals_the_engines_self_test(self):
        begin()
        reply = call("mutation_self_test")
        tests = run_mutation_self_test()
        self.assertEqual(reply["tests"], [{"name": name, "passed": bool(passed)} for name, passed in tests.items()])
        self.assertEqual(reply["passed"], sum(tests.values()))
        self.assertEqual(reply["total"], len(tests))


if __name__ == "__main__":
    unittest.main()
