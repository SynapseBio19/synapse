# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Variants bridge: the terminal's variant menu (ui/variant_analysis_menu.py), the engine's data.

Every bridge function is compared with the `core.api` / engine call the terminal makes for the same input, in the
terminal's order. Expected values come from direct engine calls, never from typed numbers.
"""

import dataclasses
import hashlib
import json
import unittest
from pathlib import Path
from unittest import mock

from analyses import variant_analysis as V
from analyses.variant_analysis import (build_variant_report, calculate_cohort_summary, calculate_variant_statistics,
                                       check_reference_alleles, format_variant, normalize_variants,
                                       run_variant_analysis_self_test, synchronize_variant_fields)
from core import api
from core.report import canonical_json, to_jsonable
from synapse_bridge import modules_variant
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import REGISTRY
from tests.test_report_module import read_text
from tests.test_restriction_module import PUC19, call, error_of, start

ROOT = Path(__file__).resolve().parents[3]
VCF_FILE = ROOT / "analyses" / "test_variants.vcf"
SHOWN = 500
CONTIG = "pUC19"
NO_VARIANTS = "No variants loaded."
GZ = "Unzip the .vcf.gz file first; the web app reads uncompressed VCF text."
NO_SEQUENCE = "No Synapse sequence loaded: variants are trimmed only (no REF check, no repeat shift)."
VIEW_KEYS = ("result_id", "module", "parameters", "warnings", "limitations", "input_sha256", "input_description",
             "synapse_version", "python_version", "created_at", "data")
CALLS = ("variants_load", "variants_add", "variants_normalize", "variants_filter", "variants_statistics",
         "variants_cohort", "variants_compare", "variants_export", "variants_report", "variants_self_test",
         "variants_analyze", "variants_state")


def vcf_text():
    return VCF_FILE.read_text(encoding="utf-8")


def engine_variants(text=None):
    """The terminal's load: parse, then synchronize."""
    parsed, metadata, samples = V.parse_vcf(vcf_text() if text is None else text)
    return synchronize_variant_fields(parsed), metadata, samples


def record_sequence():
    return api.load_records(str(PUC19))[0].sequence


def pileup_vcf():
    """A VCF on the pUC19 contig whose REF alleles are read from the record itself (one of them is wrong), plus a
    variant on a contig the record does not have."""
    sequence = record_sequence()
    wrong = "A" if sequence[19] != "A" else "C"
    other = {"A": "C", "C": "G", "G": "T", "T": "A"}
    rows = [
        (CONTIG, 10, sequence[9], other[sequence[9]]),
        (CONTIG, 20, wrong, other[wrong]),
        (CONTIG, 30, sequence[29:32], sequence[29]),
        ("other", 5, "A", "G"),
    ]
    lines = ["##fileformat=VCFv4.3", "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO"]
    lines += [f"{c}\t{p}\t.\t{r}\t{a}\t50\tPASS\t." for c, p, r, a in rows]
    return "\n".join(lines) + "\n"


def items_of(variants):
    return [{**to_jsonable(v), "text": format_variant(v)} for v in variants]


def without_text(items):
    return [{key: value for key, value in item.items() if key != "text"} for item in items]


def shaped_analysis(result_data):
    """The view's data as the bridge shapes it, minus the per-variant `text` the bridge adds."""
    shown = to_jsonable(result_data)
    shown["variants"] = {"total": len(shown["variants"]), "first": shown["variants"][:SHOWN]}
    cohort = shown["cohort_summary"]
    prevalence = [[key, count] for key, count in cohort["variant_prevalence"].items()]
    cohort["variant_prevalence"] = {"total": len(prevalence), "first": prevalence[:SHOWN]}
    cohort["sample_summaries"] = {"total": len(cohort["sample_summaries"]),
                                  "first": cohort["sample_summaries"][:SHOWN]}
    return shown


def view_data(view):
    shown = json.loads(json.dumps(view["data"]))
    shown["variants"]["first"] = without_text(shown["variants"]["first"])
    return shown


def workspace_digest():
    workspace = session_module.session.variant_set
    payload = {"variants": to_jsonable(workspace["variants"]), "metadata": workspace["metadata"],
               "samples": workspace["samples"], "filtered": to_jsonable(workspace["filtered"]),
               "log": workspace["log"]}
    return hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()


def begin(selected=False):
    """An empty variant workspace, with pUC19 selected or no record at all."""
    if selected:
        start()
    else:
        session_module.reset()


def loaded(selected=False, text=None):
    begin(selected)
    return call("variants_load", filename="test_variants.vcf", text=vcf_text() if text is None else text)


class RegistrationTests(unittest.TestCase):
    def test_functions_are_registered(self):
        for name in CALLS:
            self.assertIn(name, REGISTRY)

    def test_every_call_but_load_add_and_self_test_needs_variants(self):
        begin()
        for name, args in (("variants_normalize", {"contig": None}), ("variants_filter", {"criteria": {}}),
                           ("variants_statistics", {}), ("variants_cohort", {}),
                           ("variants_compare", {"filename": "b.vcf", "text": vcf_text()}),
                           ("variants_export", {"fmt": "vcf"}), ("variants_report", {}), ("variants_analyze", {})):
            with self.subTest(call=name):
                error = error_of(name, **args)
                self.assertEqual((error["kind"], error["message"]), ("input", NO_VARIANTS))
        self.assertTrue(call("variants_self_test")["total"])


class LoadTests(unittest.TestCase):
    def test_data_equals_the_engines_analysis(self):
        view = loaded()
        variants, metadata, samples = engine_variants()
        expected = api.analyze_variants(variants, name="Variant Analysis")
        json.dumps(view)
        for key in VIEW_KEYS:
            self.assertIn(key, view)
        self.assertEqual(view["module"], "variant")
        self.assertEqual(view["parameters"], to_jsonable(expected.parameters))
        self.assertEqual(view_data(view), shaped_analysis(expected.data))
        self.assertEqual(view["data"]["variants"]["first"], items_of(expected.data.variants)[:SHOWN])
        self.assertEqual(view["loaded"], len(variants))
        self.assertEqual(view["reference_only"], 0)
        self.assertEqual(view["notes"], [])
        workspace = session_module.session.variant_set
        self.assertEqual(to_jsonable(workspace["variants"]), to_jsonable(variants))
        self.assertEqual(workspace["metadata"], metadata)
        self.assertEqual(workspace["samples"], samples)

    def test_the_file_text_goes_through_parse_vcf_file(self):
        view = loaded()
        parsed, _, _ = V.parse_vcf_file(str(VCF_FILE))
        self.assertEqual(view["loaded"], len(parsed))

    def test_name_follows_the_selected_record(self):
        view = loaded(selected=True)
        header = session_module.session.pipeline.context.header
        self.assertEqual(view["data"]["name"], f"Variant Analysis - {header}")
        self.assertEqual(view["input_description"], f"Variant Analysis - {header}")
        self.assertIn("variant", session_module.session.pipeline.results)

    def test_split_multiallelic_is_passed_on(self):
        text = "##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nc1\t5\t.\tA\tG,T\t10\tPASS\t.\n"
        split = loaded(text=text)
        kept = call("variants_load", filename="m.vcf", text=text, split_multiallelic=False)
        expected_split = V.parse_vcf(text, split_multiallelic=True)[0]
        expected_kept = V.parse_vcf(text, split_multiallelic=False)[0]
        self.assertEqual(split["loaded"], len(expected_split))
        self.assertEqual(kept["loaded"], len(expected_kept))
        self.assertNotEqual(len(expected_split), len(expected_kept))

    def test_reference_only_records_give_the_terminals_note(self):
        text = vcf_text() + "chr1\t500\t.\tA\t.\t.\t.\t.\n"
        skipped = []
        V.parse_vcf(text, skipped=skipped)
        self.assertTrue(skipped)
        view = loaded(text=text)
        self.assertEqual(view["reference_only"], len(skipped))
        self.assertEqual(view["notes"], [f"{len(skipped)} record(s) without an ALT allele (ALT '.', "
                                         "reference-only sites) are not variants and were not loaded."])

    def test_gz_names_are_refused_in_words(self):
        begin()
        error = error_of("variants_load", filename="calls.vcf.gz", text="x")
        self.assertEqual((error["kind"], error["message"]), ("input", GZ))
        self.assertEqual(session_module.session.variant_set["log"], [])

    def test_empty_and_malformed_text_are_input_errors(self):
        begin()
        self.assertEqual(error_of("variants_load", filename="a.vcf", text="  \n")["message"], "No VCF text supplied.")
        malformed = "##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nc1\tx\t.\tA\tG\t1\tPASS\t.\n"
        with self.assertRaises(ValueError) as caught:
            V.parse_vcf(malformed)
        error = error_of("variants_load", filename="a.vcf", text=malformed)
        self.assertEqual((error["kind"], error["message"]), ("input", str(caught.exception)))
        self.assertEqual(session_module.session.variant_set["variants"], [])

    def test_a_load_replaces_the_set_and_the_filter(self):
        loaded()
        call("variants_filter", criteria={"minimum_quality": 90})
        self.assertIsNotNone(session_module.session.variant_set["filtered"])
        view = call("variants_load", filename="b.vcf", text=pileup_vcf())
        self.assertEqual(view["loaded"], len(V.parse_vcf(pileup_vcf())[0]))
        self.assertIsNone(session_module.session.variant_set["filtered"])
        # A load replaces the whole set: the log keeps nothing before it.
        self.assertEqual([step["op"] for step in session_module.session.variant_set["log"]], ["variants_load"])


class AddTests(unittest.TestCase):
    def test_add_equals_the_terminals_prompt_variant(self):
        loaded()
        view = call("variants_add", chromosome="chr3", position=77, reference="a", alternative="g", quality=12.5)
        variants, _, _ = engine_variants()
        variant = V.Variant(chromosome="chr3", position=77, reference="a", alternative="g", quality=12.5,
                            filter_status="UNFILTERED")
        variants = synchronize_variant_fields(variants + [variant])
        expected = api.analyze_variants(variants, name="Variant Analysis")
        self.assertEqual(view_data(view), shaped_analysis(expected.data))
        self.assertEqual(view["added"], format_variant(variant))
        self.assertEqual(view["data"]["variants"]["total"], len(variants))

    def test_add_to_an_empty_set_and_unknown_quality(self):
        begin()
        view = call("variants_add", chromosome="c", position=1, reference="A", alternative="T")
        self.assertEqual(view["data"]["variants"]["total"], 1)
        self.assertIsNone(session_module.session.variant_set["variants"][0].quality)

    def test_bad_fields_are_input_errors_and_change_nothing(self):
        loaded()
        before = workspace_digest()
        for args in ({"chromosome": "c", "position": "7", "reference": "A", "alternative": "T"},
                     {"chromosome": "c", "position": 7.5, "reference": "A", "alternative": "T"},
                     {"chromosome": "c", "position": True, "reference": "A", "alternative": "T"},
                     {"chromosome": "c", "position": 0, "reference": "A", "alternative": "T"},
                     {"chromosome": "", "position": 3, "reference": "A", "alternative": "T"},
                     {"chromosome": "c", "position": 3, "reference": "", "alternative": "T"},
                     {"chromosome": "c", "position": 3, "reference": "A", "alternative": "T", "quality": "high"}):
            with self.subTest(args=args):
                self.assertEqual(error_of("variants_add", **args)["kind"], "input")
        self.assertEqual(workspace_digest(), before)
        self.assertEqual(error_of("variants_add", chromosome="c", position="7", reference="A",
                                  alternative="T")["message"], "Position must be an integer.")


class NormalizeTests(unittest.TestCase):
    def test_none_trims_only_and_without_a_record_notes_it(self):
        loaded()
        view = call("variants_normalize", contig=None)
        variants, _, _ = engine_variants()
        expected = synchronize_variant_fields(normalize_variants(variants, contig_references={}))
        self.assertEqual(to_jsonable(session_module.session.variant_set["variants"]), to_jsonable(expected))
        self.assertIsNone(view["reference_check"])
        self.assertIsNone(view["mapped_contig"])
        self.assertEqual(view["notes"], [NO_SEQUENCE])
        without = sum("REFERENCE_CONTIG_NOT_FOUND" in v.annotation.get("validation_flags", []) for v in expected)
        self.assertEqual((view["with_reference"], view["without_reference"]), (len(expected) - without, without))

    def test_none_with_a_record_trims_only_without_a_note(self):
        loaded(selected=True)
        view = call("variants_normalize", contig=None)
        self.assertIsNone(view["reference_check"])
        self.assertEqual(view["notes"], [])
        self.assertIsNone(session_module.session.pipeline.context.mapped_variants)

    def test_a_contig_not_in_the_vcf_is_noted_and_only_trims(self):
        loaded(selected=True)
        view = call("variants_normalize", contig="nowhere")
        self.assertEqual(view["notes"], ["Contig 'nowhere' is not in the VCF; no mapping used."])
        self.assertIsNone(view["reference_check"])
        self.assertIsNone(view["mapped_contig"])
        self.assertIsNone(session_module.session.pipeline.context.mapped_variants)

    def test_a_contig_of_the_vcf_checks_ref_and_maps_the_variants(self):
        loaded(selected=True, text=pileup_vcf())
        view = call("variants_normalize", contig=CONTIG)
        sequence = session_module.session.pipeline.context.sequence
        variants, _, _ = engine_variants(pileup_vcf())
        check = check_reference_alleles(variants, {CONTIG: sequence})
        expected = synchronize_variant_fields(normalize_variants(variants, contig_references={CONTIG: sequence}))
        self.assertEqual(view["reference_check"], {key: check[key] for key in ("checked", "mismatched", "not_checked")})
        self.assertTrue(view["reference_check"]["mismatched"])
        self.assertEqual(view["mapped_contig"], CONTIG)
        self.assertEqual(to_jsonable(session_module.session.variant_set["variants"]), to_jsonable(expected))
        without = sum("REFERENCE_CONTIG_NOT_FOUND" in v.annotation.get("validation_flags", []) for v in expected)
        self.assertEqual((view["with_reference"], view["without_reference"]), (len(expected) - without, without))
        self.assertTrue(without)
        mapped = session_module.session.pipeline.context.mapped_variants
        self.assertEqual(mapped["contig"], CONTIG)
        self.assertEqual(to_jsonable(mapped["variants"]), to_jsonable([v for v in expected if v.chromosome == CONTIG]))
        self.assertEqual(view["notes"], [f"The variants of {CONTIG} are kept for this sequence; later primer and "
                                         "guide designs on it are checked against them."])
        # The refreshed view is the analysis of the normalized set.
        self.assertEqual(view_data(view), shaped_analysis(
            api.analyze_variants(expected, name=f"Variant Analysis - {session_module.session.pipeline.context.header}").data))

    def test_normalize_resets_the_filter(self):
        loaded(selected=True)
        call("variants_filter", criteria={})
        call("variants_normalize", contig=None)
        self.assertIsNone(session_module.session.variant_set["filtered"])

    def test_a_record_switch_keeps_the_set_but_not_the_mapping(self):
        loaded(selected=True, text=pileup_vcf())
        call("variants_normalize", contig=CONTIG)
        before = to_jsonable(session_module.session.variant_set["variants"])
        call("select_record", index=0)
        self.assertEqual(to_jsonable(session_module.session.variant_set["variants"]), before)
        self.assertIsNone(session_module.session.pipeline.context.mapped_variants)
        # The page still gets a view of the set (the results of the old record are gone).
        view = call("variants_analyze")
        self.assertEqual(view["data"]["variants"]["total"], len(before))


class FilterTests(unittest.TestCase):
    def test_filter_equals_the_engine_and_is_kept(self):
        loaded()
        criteria = {"minimum_quality": 90, "require_pass": True, "chromosomes": ["chr1", "chr2"]}
        view = call("variants_filter", criteria=criteria)
        variants, _, _ = engine_variants()
        expected = api.filter_variants(variants, minimum_quality=90, require_pass=True, chromosomes={"chr1", "chr2"})
        shown = view["filter"]
        json.dumps(view)
        self.assertEqual(shown["module"], "variant_filter")
        self.assertEqual(shown["data"]["passed"]["total"], len(expected.data.passed))
        self.assertEqual(shown["data"]["failed"]["total"], len(expected.data.failed))
        self.assertEqual(without_text(shown["data"]["passed"]["first"]), to_jsonable(expected.data.passed))
        failed = shown["data"]["failed"]["first"]
        self.assertEqual([item["text"] for item in failed], [format_variant(v) for v in expected.data.failed])
        self.assertEqual([item["reasons"] for item in failed],
                         [expected.data.reasons.get(v.key, []) for v in expected.data.failed])
        self.assertEqual(shown["warnings"], to_jsonable(expected.warnings))
        self.assertEqual(to_jsonable(session_module.session.variant_set["filtered"]), to_jsonable(expected.data))
        self.assertEqual(session_module.session.variant_set["log"][-1]["op"], "variants_filter")
        self.assertEqual(session_module.session.variant_set["log"][-1]["args"], {"criteria": criteria})
        # The lists page like any result list.
        page = call("page", result_id=shown["result_id"], field="failed", offset=0, limit=2)
        self.assertEqual(page["total"], len(expected.data.failed))
        self.assertEqual(page["items"][0]["text"], format_variant(expected.data.failed[0]))

    def test_an_empty_criteria_object_is_the_engines_default_filter(self):
        loaded()
        view = call("variants_filter", criteria={})
        variants, _, _ = engine_variants()
        self.assertEqual(view["filter"]["data"]["passed"]["total"], len(api.filter_variants(variants).data.passed))

    def test_unknown_key_is_an_input_error_naming_it(self):
        loaded()
        error = error_of("variants_filter", criteria={"minimum_qualty": 5})
        self.assertEqual(error["kind"], "input")
        self.assertIn("minimum_qualty", error["message"])

    def test_wrong_types_are_input_errors(self):
        loaded()
        for criteria in ({"minimum_quality": "high"}, {"require_pass": 1}, {"chromosomes": "chr1"},
                         {"genes": [1]}, {"minimum_allele_count": 1.5}, [], "x"):
            with self.subTest(criteria=criteria):
                self.assertEqual(error_of("variants_filter", criteria=criteria)["kind"], "input")
        self.assertIsNone(session_module.session.variant_set["filtered"])


class AnalysisCallsTests(unittest.TestCase):
    def test_statistics_equal_the_engines_for_the_working_set(self):
        view = loaded()
        shown = call("variants_statistics")
        variants, _, _ = engine_variants()
        self.assertEqual(shown["statistics"], to_jsonable(calculate_variant_statistics(variants)))
        self.assertEqual(shown["result_id"], view["result_id"])
        self.assertEqual(shown["data"], view["data"])

    def test_cohort_equals_the_engines_for_the_working_set(self):
        loaded()
        shown = call("variants_cohort")
        variants, _, _ = engine_variants()
        expected = to_jsonable(calculate_cohort_summary(variants))
        prevalence = [[key, count] for key, count in expected["variant_prevalence"].items()]
        expected["variant_prevalence"] = {"total": len(prevalence), "first": prevalence[:SHOWN]}
        expected["sample_summaries"] = {"total": len(expected["sample_summaries"]),
                                        "first": expected["sample_summaries"][:SHOWN]}
        self.assertEqual(shown["cohort"], expected)

    def test_compare_equals_the_engine_and_leaves_the_set(self):
        loaded()
        before = workspace_digest()
        right_text = pileup_vcf() + "chr1\t100\t.\tG\tA\t100.0\tPASS\tAF=0.1\n"
        view = call("variants_compare", filename="second.vcf", text=right_text)
        left, _, _ = engine_variants()
        right = V.parse_vcf(right_text)[0]
        expected = api.compare_variant_sets(left, right)
        shown = view["comparison"]
        json.dumps(view)
        self.assertEqual(shown["module"], "variant_comparison")
        for name in ("left_count", "right_count", "shared_count", "jaccard_similarity"):
            self.assertEqual(shown["data"][name], getattr(expected.data, name))
        for name in ("only_in_left", "only_in_right", "shared"):
            listed = getattr(expected.data, name)
            self.assertEqual(shown["data"][name]["total"], len(listed))
            self.assertEqual(shown["data"][name]["first"], items_of(listed)[:SHOWN])
        self.assertTrue(expected.data.shared_count)
        self.assertEqual(workspace_digest(), before)
        page = call("page", result_id=shown["result_id"], field="only_in_right", offset=0, limit=SHOWN)
        self.assertEqual(page["items"], items_of(expected.data.only_in_right))

    def test_compare_refusals(self):
        loaded()
        self.assertEqual(error_of("variants_compare", filename="s.vcf.gz", text="x")["message"], GZ)
        self.assertEqual(error_of("variants_compare", filename="s.vcf", text="")["message"],
                         "No second VCF set supplied.")

    def test_export_texts_equal_the_engines(self):
        loaded()
        variants, metadata, samples = engine_variants()
        vcf = call("variants_export", fmt="vcf")
        self.assertEqual(vcf["filename"], "synapse_variants.vcf")
        self.assertEqual(read_text(vcf), api.export_variants(variants, "vcf", metadata=metadata, sample_names=samples))
        tsv = call("variants_export", fmt="tsv")
        self.assertEqual(tsv["filename"], "synapse_variants.tsv")
        self.assertEqual(read_text(tsv), api.export_variants(variants, "tsv"))
        self.assertEqual(error_of("variants_export", fmt="json")["kind"], "input")

    def test_export_follows_the_normalized_set_not_the_filter(self):
        loaded(selected=True, text=pileup_vcf())
        call("variants_normalize", contig=CONTIG)
        call("variants_filter", criteria={"minimum_quality": 1000})
        shown = call("variants_export", fmt="tsv")
        self.assertEqual(read_text(shown), api.export_variants(session_module.session.variant_set["variants"], "tsv"))

    def test_report_is_the_engines_text_paged(self):
        view = loaded()
        shown = call("variants_report")
        variants, _, _ = engine_variants()
        text = build_variant_report(api.analyze_variants(variants, name="Variant Analysis").data, max_variants=100)
        report = shown["report"]
        self.assertEqual(report["text"], {"total": len(text), "first": text[:SHOWN]})
        window = call("text_window", result_id=report["result_id"], field="report_text", start=0, length=len(text))
        self.assertEqual(window["text"], text)
        self.assertEqual(shown["data"], view["data"])

    def test_report_lists_at_most_100_variants(self):
        begin()
        for position in range(1, 103):
            call("variants_add", chromosome="c", position=position, reference="A", alternative="G")
        report = call("variants_report")["report"]
        text = call("text_window", result_id=report["result_id"], field="report_text", start=0, length=20000)["text"]
        self.assertIn("... 2 additional variants omitted.", text)

    def test_self_test_is_the_engines_in_its_order(self):
        begin()
        shown = call("variants_self_test")
        tests = run_variant_analysis_self_test()
        self.assertEqual(shown["tests"], [{"name": name, "passed": bool(passed)} for name, passed in tests.items()])
        self.assertEqual((shown["passed"], shown["total"]), (sum(tests.values()), len(tests)))

    def test_variants_page_with_per_item_text(self):
        loaded()
        view = call("variants_analyze")
        analyzed = api.analyze_variants(engine_variants()[0], name="Variant Analysis").data.variants
        page = call("page", result_id=view["result_id"], field="variants", offset=1, limit=2)
        self.assertEqual(page["total"], len(analyzed))
        self.assertEqual(page["items"], items_of(analyzed)[1:3])


class StateTests(unittest.TestCase):
    """`variants_state`: what the page needs to find the working set again (a reload, a cancel, a record switch)."""

    def test_an_empty_set_has_no_view_no_filter_and_no_contigs(self):
        begin()
        state = call("variants_state")
        self.assertIsNone(state["result_id"])
        self.assertIsNone(state["data"])
        self.assertIsNone(state["filter"])
        self.assertIsNone(state["criteria"])
        self.assertEqual((state["contigs"], state["mapped_contig"]), ([], None))
        # The filter form starts from the engine's own defaults, sets as lists.
        self.assertEqual(state["filter_defaults"], to_jsonable(V.VariantFilter()))
        self.assertEqual(set(state["filter_defaults"]), {f.name for f in dataclasses.fields(V.VariantFilter)})

    def test_the_state_carries_the_analysis_contigs_and_nothing_is_logged(self):
        loaded()
        log = list(session_module.session.variant_set["log"])
        state = call("variants_state")
        variants, _, _ = engine_variants()
        self.assertEqual(state["contigs"], sorted({v.chromosome for v in variants}))
        self.assertEqual(state["data"]["variants"]["total"], len(variants))
        self.assertIsNone(state["filter"])
        self.assertEqual(call("variants_state")["result_id"], state["result_id"])
        self.assertEqual(session_module.session.variant_set["log"], log)

    def test_the_filter_view_is_served_again_from_the_logged_criteria(self):
        loaded()
        criteria = {"minimum_quality": 90, "require_pass": True}
        first = call("variants_filter", criteria=criteria)["filter"]
        log = list(session_module.session.variant_set["log"])
        state = call("variants_state")
        self.assertEqual(state["criteria"], criteria)
        self.assertEqual(state["filter"]["data"]["passed"]["total"], first["data"]["passed"]["total"])
        self.assertEqual(state["filter"]["data"]["failed"]["total"], first["data"]["failed"]["total"])
        page = call("page", result_id=state["filter"]["result_id"], field="failed", offset=0, limit=5)
        self.assertEqual(page["total"], first["data"]["failed"]["total"])
        self.assertEqual(session_module.session.variant_set["log"], log)

    def test_a_set_change_drops_the_filter_view(self):
        loaded()
        call("variants_filter", criteria={"minimum_quality": 90})
        call("variants_add", chromosome="chr1", position=5, reference="A", alternative="C")
        state = call("variants_state")
        self.assertIsNone(state["filter"])
        self.assertIsNone(state["criteria"])

    def test_a_restored_session_serves_the_filter_view_and_the_mapped_contig(self):
        PersistenceTests().build()
        state = json.loads(json.dumps(call("session_state")))
        self.assertEqual(call("restore", state=state)["warnings"], [])
        again = call("variants_state")
        self.assertEqual(again["mapped_contig"], CONTIG)
        self.assertEqual(again["criteria"], {"minimum_quality": 20})
        self.assertIsNotNone(again["filter"])

    def test_a_record_switch_drops_the_mapped_contig(self):
        PersistenceTests().build()
        call("load_text", filename="b.fasta", text=">b\nACGTACGTAC\n")
        self.assertEqual(call("variants_state")["mapped_contig"], CONTIG)
        call("select_record", index=1)
        self.assertIsNone(call("variants_state")["mapped_contig"])


class PersistenceTests(unittest.TestCase):
    def build(self):
        loaded(selected=True, text=pileup_vcf())
        call("variants_add", chromosome=CONTIG, position=40, reference="A", alternative="C", quality=9.5)
        call("variants_normalize", contig=CONTIG)
        call("variants_filter", criteria={"minimum_quality": 20})

    def test_the_log_holds_the_state_changing_calls_with_their_arguments(self):
        self.build()
        call("variants_statistics")
        call("variants_export", fmt="vcf")
        log = call("session_state")["variant_set"]["log"]
        json.dumps(log)
        self.assertEqual([step["op"] for step in log],
                         ["variants_load", "variants_add", "variants_normalize", "variants_filter"])
        self.assertEqual(log[0]["args"], {"filename": "test_variants.vcf", "text": pileup_vcf(),
                                          "split_multiallelic": True})
        self.assertEqual(log[1]["args"], {"chromosome": CONTIG, "position": 40, "reference": "A",
                                          "alternative": "C", "quality": 9.5})
        self.assertEqual(log[2]["args"], {"contig": CONTIG, "record": 0})

    def test_a_failing_call_is_not_logged(self):
        begin()
        error_of("variants_load", filename="x.vcf.gz", text="x")
        error_of("variants_add", chromosome="c", position="z", reference="A", alternative="T")
        self.assertEqual(call("session_state")["variant_set"]["log"], [])

    def test_restore_gives_the_same_workspace(self):
        self.build()
        before = workspace_digest()
        state = json.loads(json.dumps(call("session_state")))
        restored = call("restore", state=state)
        self.assertEqual(restored["warnings"], [])
        self.assertEqual(workspace_digest(), before)
        mapped = session_module.session.pipeline.context.mapped_variants
        self.assertEqual(mapped["contig"], CONTIG)
        self.assertEqual(call("session_state")["variant_set"], state["variant_set"])

    def test_restore_without_variant_set_opens_an_older_file(self):
        self.build()
        state = call("session_state")
        del state["variant_set"]
        restored = call("restore", state=state)
        self.assertEqual(restored["warnings"], [])
        self.assertEqual(session_module.session.variant_set["variants"], [])
        self.assertEqual(session_module.session.variant_set["log"], [])

    def test_restore_of_a_session_without_variants_starts_an_empty_set(self):
        self.build()
        call("restore", state={"records": [], "selected_record": None, "selected_orf_key": None, "params": {},
                               "declared": {}})
        self.assertEqual(session_module.session.variant_set,
                         {"variants": [], "metadata": [], "samples": [], "filtered": None, "log": []})

    def two_records(self):
        """pUC19 (record 0, the contig's reference) and a second record; the set normalized against record 0."""
        loaded(selected=True, text=pileup_vcf())
        call("load_text", filename="b.fasta", text=">b\nACGTACGTACGTACGTAAAACCCCGGGGTTTT\n")
        call("variants_normalize", contig=CONTIG)

    def test_normalize_logs_the_record_it_ran_against(self):
        self.two_records()
        last = session_module.session.variant_set["log"][-1]
        self.assertEqual((last["op"], last["args"]), ("variants_normalize", {"contig": CONTIG, "record": 0}))
        begin()
        loaded(text=pileup_vcf())
        call("variants_normalize", contig=None)
        self.assertEqual(session_module.session.variant_set["log"][-1]["args"], {"contig": None, "record": None})

    def test_restore_after_a_record_switch_has_the_live_state_and_no_mapping_on_the_new_record(self):
        self.two_records()
        call("select_record", index=1)
        live = workspace_digest()
        state = json.loads(json.dumps(call("session_state")))
        self.assertEqual(state["selected_record"], 1)
        self.assertEqual(call("restore", state=state)["warnings"], [])
        self.assertEqual(workspace_digest(), live)
        self.assertIsNone(session_module.session.pipeline.context.mapped_variants)

    def test_restore_with_the_normalized_record_selected_maps_the_variants_on_it(self):
        self.two_records()
        state = json.loads(json.dumps(call("session_state")))
        self.assertEqual(state["selected_record"], 0)
        live = workspace_digest()
        self.assertEqual(call("restore", state=state)["warnings"], [])
        self.assertEqual(workspace_digest(), live)
        self.assertEqual(session_module.session.pipeline.context.mapped_variants["contig"], CONTIG)

    def test_a_logged_record_that_no_longer_exists_is_a_failed_step(self):
        self.two_records()
        state = json.loads(json.dumps(call("session_state")))
        state["variant_set"]["log"][-1]["args"]["record"] = 9
        warnings = call("restore", state=state)["warnings"]
        self.assertEqual(warnings, ["The variant set could not be fully restored (step 2: variants_normalize)."])

    def test_an_older_log_without_record_replays_against_the_selected_record(self):
        self.two_records()
        state = json.loads(json.dumps(call("session_state")))
        del state["variant_set"]["log"][-1]["args"]["record"]
        self.assertEqual(call("restore", state=state)["warnings"], [])
        self.assertEqual(session_module.session.pipeline.context.mapped_variants["contig"], CONTIG)
        self.assertEqual(session_module.session.variant_set["log"][-1]["args"], {"contig": CONTIG, "record": 0})

    def test_the_log_stays_short(self):
        self.build()
        for quality in (10, 20, 30):
            call("variants_filter", criteria={"minimum_quality": quality})
        log = session_module.session.variant_set["log"]
        # A filter replaces the earlier filters since the last step that changed the set.
        self.assertEqual([step["op"] for step in log], ["variants_load", "variants_add", "variants_normalize", "variants_filter"])
        self.assertEqual(log[-1]["args"], {"criteria": {"minimum_quality": 30}})
        # A step that changes the set drops the filter view, so the filter step before it is dead.
        call("variants_add", chromosome=CONTIG, position=50, reference="A", alternative="G")
        self.assertEqual([step["op"] for step in log], ["variants_load", "variants_add", "variants_normalize", "variants_add"])
        # A load replaces the whole set: it drops every earlier step.
        for _ in range(4):
            call("variants_load", filename="again.vcf", text=pileup_vcf())
            call("variants_filter", criteria={"minimum_quality": 1})
        self.assertEqual([step["op"] for step in session_module.session.variant_set["log"]],
                         ["variants_load", "variants_filter"])

    def test_a_compacted_log_replays_to_the_live_state_and_an_old_long_log_to_the_same_one(self):
        self.build()
        call("variants_filter", criteria={"minimum_quality": 30})
        live = workspace_digest()
        state = json.loads(json.dumps(call("session_state")))
        self.assertEqual(call("restore", state=state)["warnings"], [])
        self.assertEqual(workspace_digest(), live)
        # A log written before the compaction: earlier sets, dead filters. It replays to the same state, and the filter
        # view is built once.
        load = state["variant_set"]["log"][0]
        old = [load, {"op": "variants_filter", "args": {"criteria": {"minimum_quality": 1}}},
               {"op": "variants_load", "args": {**load["args"], "filename": "older.vcf"}},
               {"op": "variants_load", "args": load["args"]}, *state["variant_set"]["log"][1:]]
        old.insert(-1, {"op": "variants_filter", "args": {"criteria": {"minimum_quality": 2}}})
        state["variant_set"]["log"] = old
        with mock.patch.object(modules_variant.api, "filter_variants", wraps=modules_variant.api.filter_variants) as spy:
            self.assertEqual(call("restore", state=state)["warnings"], [])
        self.assertEqual(spy.call_count, 1)
        self.assertEqual(workspace_digest(), live)

    def test_a_load_clears_the_mapping_of_the_set_it_replaces(self):
        loaded(selected=True, text=pileup_vcf())
        call("variants_normalize", contig=CONTIG)
        self.assertEqual(call("variants_state")["mapped_contig"], CONTIG)
        call("variants_load", filename="b.vcf", text=pileup_vcf())
        self.assertIsNone(session_module.session.pipeline.context.mapped_variants)
        live = workspace_digest()
        self.assertEqual(call("restore", state=json.loads(json.dumps(call("session_state"))))["warnings"], [])
        self.assertEqual(workspace_digest(), live)
        self.assertIsNone(session_module.session.pipeline.context.mapped_variants)

    def test_a_normalize_before_a_selection_that_dropped_the_mapping_does_not_map_again(self):
        self.two_records()
        self.assertEqual(call("variants_state")["mapped_contig"], CONTIG)
        # Selecting a record builds a new pipeline, also the same record again: the mapping is gone.
        call("select_record", index=1)
        call("select_record", index=0)
        self.assertIsNone(call("variants_state")["mapped_contig"])
        live = workspace_digest()
        state = json.loads(json.dumps(call("session_state")))
        self.assertEqual(state["selected_record"], 0)
        self.assertIsInstance(state["variant_set"]["epoch"], int)
        self.assertEqual(call("restore", state=state)["warnings"], [])
        self.assertIsNone(session_module.session.pipeline.context.mapped_variants)
        self.assertEqual(call("variants_state")["mapped_contig"], None)
        self.assertEqual(workspace_digest(), live)
        # The epoch is kept: another restore and a normalize after it still behave like the live session.
        self.assertEqual(call("session_state")["variant_set"]["epoch"], state["variant_set"]["epoch"])
        call("variants_normalize", contig=CONTIG)
        self.assertEqual(call("variants_state")["mapped_contig"], CONTIG)

    def test_the_replay_stores_the_analysis_in_the_pipeline_only_when_the_live_one_did(self):
        loaded(selected=True, text=pileup_vcf())
        call("load_text", filename="b.fasta", text=">b\nACGTACGTAC\n")
        self.assertIn("variant", session_module.session.pipeline.results)
        # Same selection: the restore stores it again.
        state = json.loads(json.dumps(call("session_state")))
        call("restore", state=state)
        self.assertIn("variant", session_module.session.pipeline.results)
        # After a record switch the live pipeline holds none (the set is re-registered, not stored), and so does the replay.
        call("select_record", index=1)
        call("variants_analyze")
        self.assertNotIn("variant", session_module.session.pipeline.results)
        state = json.loads(json.dumps(call("session_state")))
        call("restore", state=state)
        self.assertNotIn("variant", session_module.session.pipeline.results)
        self.assertNotIn("variant", [entry["key"] for entry in call("pipeline_status")["analyses"] if entry["stored"]])
        self.assertTrue(session_module.session.variant_set["variants"])

    def test_reset_forgets_the_current_analysis(self):
        loaded()
        self.assertTrue(modules_variant._current)
        session_module.reset()
        self.assertEqual(modules_variant._current, {})
        loaded()
        call("restore", state={"records": [], "selected_record": None, "selected_orf_key": None, "params": {},
                               "declared": {}})
        self.assertEqual(modules_variant._current, {})

    def test_a_record_switch_does_not_analyze_again(self):
        begin(True)
        call("load_text", filename="b.fasta", text=">b\nACGTACGTAC\n")
        call("variants_load", filename="a.vcf", text=pileup_vcf())
        call("variants_add", chromosome="c", position=3, reference="A", alternative="G", quality=-1)
        before = workspace_digest()
        warnings = [v.annotation.get("validation_warnings") for v in session_module.session.variant_set["variants"]]
        self.assertTrue(any(warnings))
        first = call("variants_analyze")
        call("select_record", index=1)
        view = call("variants_analyze")
        self.assertNotEqual(view["result_id"], first["result_id"])
        self.assertEqual(view["data"]["variants"], first["data"]["variants"])
        after = [v.annotation.get("validation_warnings") for v in session_module.session.variant_set["variants"]]
        self.assertEqual(after, warnings)
        self.assertEqual(workspace_digest(), before)
        # Not stored in the new record's pipeline; the page still pages the re-registered result.
        self.assertNotIn("variant", session_module.session.pipeline.results)
        page = call("page", result_id=view["result_id"], field="variants", offset=0, limit=2)
        self.assertEqual(page["items"], view["data"]["variants"]["first"][:2])
        # A live workspace and its replay agree, validation warnings included (the digest hashes them).
        state = json.loads(json.dumps(call("session_state")))
        call("restore", state=state)
        self.assertEqual(workspace_digest(), before)

    def test_a_failing_step_stops_the_replay_with_a_warning(self):
        self.build()
        state = json.loads(json.dumps(call("session_state")))
        state["variant_set"]["log"][1]["args"]["position"] = "not a number"
        restored = call("restore", state=state)
        self.assertEqual(restored["warnings"], ["The variant set could not be fully restored (step 2: variants_add)."])
        # The step before it was replayed; the failed step and the ones after it stay in the log, so a later autosave
        # does not lose them.
        self.assertEqual([step["op"] for step in session_module.session.variant_set["log"]],
                         ["variants_load", "variants_add", "variants_normalize", "variants_filter"])
        self.assertEqual(session_module.session.variant_set["log"][1]["args"]["position"], "not a number")
        self.assertEqual(call("session_state")["variant_set"]["log"], state["variant_set"]["log"])
        # Restoring the saved-again state shows the same WARNING.
        again = call("restore", state=json.loads(json.dumps(call("session_state"))))
        self.assertEqual(again["warnings"], restored["warnings"])
        self.assertEqual(len(session_module.session.variant_set["variants"]), len(V.parse_vcf(pileup_vcf())[0]))

    def test_an_unknown_or_unsafe_op_in_the_log_is_a_failed_step(self):
        self.build()
        for step in ({"op": "load_text", "args": {"filename": "x", "text": "y"}}, {"op": "variants_export", "args": {}},
                     {"args": {}}, "variants_load", {"op": "variants_load", "args": {"nope": 1}}):
            with self.subTest(step=step):
                state = json.loads(json.dumps(call("session_state")))
                state["variant_set"]["log"] = [step]
                restored = call("restore", state=state)
                self.assertEqual(len(restored["warnings"]), 1)
                self.assertIn("step 1", restored["warnings"][0])
                self.assertEqual(session_module.session.variant_set["variants"], [])


def binding_vcf(contig, position):
    """A VCF with one variant at `position` of `contig`; REF is read from the record, ALT is another base."""
    ref = record_sequence()[position - 1]
    alt = "A" if ref != "A" else "C"
    header = "##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
    return f"{header}{contig}\t{position}\t.\t{ref}\t{alt}\t50\tPASS\t.\n"


class BindingSiteTests(unittest.TestCase):
    CONTIG = "plasmid1"

    def design(self):
        view = call("run_primers", target_start=380, target_end=480)
        return view["result_id"], session_module.session.results[view["result_id"]]

    def map_variant(self, position):
        call("variants_load", filename="binding.vcf", text=binding_vcf(self.CONTIG, position))
        call("variants_normalize", contig=self.CONTIG)

    def mapped_primer(self):
        """pUC19, a design on target 380-480, and a variant in the first primer's 3' window (from the engine's feature)."""
        start()
        result_id, result = self.design()
        position = api.binding_features("primer", result.data, top_n=5)[0]["critical"][0]
        self.map_variant(position)
        return result_id, result, position

    def test_registered(self):
        self.assertIn("variants_in_binding_sites", REGISTRY)

    def test_no_mapping_is_none(self):
        start()
        result_id, _ = self.design()
        self.assertIsNone(call("variants_in_binding_sites", result_id=result_id))

    def test_primer_findings_equal_the_engines(self):
        result_id, result, position = self.mapped_primer()
        reply = call("variants_in_binding_sites", result_id=result_id)
        mapping = session_module.session.pipeline.context.mapped_variants
        expected = api.cross_check_variants(result, mapping["variants"], chromosome=self.CONTIG, top_n=5)
        self.assertEqual(reply, {"contig": self.CONTIG, "variants_on_contig": len(mapping["variants"]),
                                 "designs_checked": "top 5 primer pairs", "findings": to_jsonable(expected)})
        self.assertTrue(any(f["position"] == position and f["severity"] == "HIGH" for f in reply["findings"]))

    def test_a_variant_outside_every_site_gives_no_findings(self):
        start()
        result_id, result = self.design()
        features = api.binding_features("primer", result.data, top_n=5)
        self.map_variant(max(f["end"] for f in features) + 20)
        self.assertEqual(call("variants_in_binding_sites", result_id=result_id)["findings"], [])

    def test_top_n_is_passed_on(self):
        result_id, result, _ = self.mapped_primer()
        reply = call("variants_in_binding_sites", result_id=result_id, top_n=1)
        mapping = session_module.session.pipeline.context.mapped_variants
        self.assertEqual(reply["designs_checked"], "top 1 primer pairs")
        self.assertEqual(reply["findings"], to_jsonable(
            api.cross_check_variants(result, mapping["variants"], chromosome=self.CONTIG, top_n=1)))

    def test_guides_are_checked_as_guides(self):
        start()
        view = call("run_crispr")
        result = session_module.session.results[view["result_id"]]
        self.map_variant(api.binding_features("crispr", result.data, top_n=5)[0]["critical"][0])
        reply = call("variants_in_binding_sites", result_id=view["result_id"])
        mapping = session_module.session.pipeline.context.mapped_variants
        self.assertEqual(reply["designs_checked"], "top 5 guides")
        self.assertEqual(reply["findings"], to_jsonable(
            api.cross_check_variants(result, mapping["variants"], chromosome=self.CONTIG, top_n=5)))
        self.assertTrue(reply["findings"])

    def test_an_orf_restricted_guide_design_is_not_checked(self):
        start()
        orfs = call("run_orfs", genetic_code=11)
        call("select_orf", key=orfs["data"]["orfs"][0]["key"])
        view = call("run_crispr", use_selected_orf=True)
        result = session_module.session.results[view["result_id"]]
        self.assertTrue(result.parameters["orf_restricted"])
        self.map_variant(api.binding_features("crispr", result.data, top_n=5)[0]["critical"][0])
        self.assertIsNone(call("variants_in_binding_sites", result_id=view["result_id"]))

    def test_a_design_around_a_restriction_site_is_checked_as_primers(self):
        start()
        site = call("primer_sites", enzyme="EcoRI")["sites"][0]["site_start"]
        view = call("run_primers_site", enzyme="EcoRI", site_start=site)
        result = session_module.session.results[view["result_id"]]
        features = api.binding_features("primer", result.data, top_n=5)
        self.assertTrue(features)
        self.map_variant(features[0]["critical"][0])
        reply = call("variants_in_binding_sites", result_id=view["result_id"])
        mapping = session_module.session.pipeline.context.mapped_variants
        self.assertEqual(reply["designs_checked"], "top 5 primer pairs")
        self.assertEqual(reply["findings"], to_jsonable(
            api.cross_check_variants(result, mapping["variants"], chromosome=self.CONTIG, top_n=5)))
        self.assertTrue(reply["findings"])

    def test_after_a_record_switch_there_is_no_check(self):
        result_id, _, _ = self.mapped_primer()
        call("select_record", index=0)
        # The result of the old record is gone; a design on the new pipeline has no mapping.
        self.assertIn("No result", error_of("variants_in_binding_sites", result_id=result_id)["message"])
        fresh, _ = self.design()
        self.assertIsNone(call("variants_in_binding_sites", result_id=fresh))

    def test_a_result_that_is_no_design_is_refused(self):
        start()
        view = call("analyze_primer", sequence="AGCGGATAACAATTTCACACAGGA")
        self.assertIn("primer or CRISPR", error_of("variants_in_binding_sites", result_id=view["result_id"])["message"])


if __name__ == "__main__":
    unittest.main()
