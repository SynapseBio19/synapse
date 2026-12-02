# SPDX-License-Identifier: AGPL-3.0-or-later
"""The CRISPR bridge (Limited): the engine's `design_crispr_guides`, its systems constant, the view's shape.

Expected values come from direct engine calls, never from typed numbers. The terminal's menu is read only
(inventory: docs/superpowers/plans/2026-12-02-web-03-inventory.md, section CRISPR).
"""

import copy
import unittest

from analyses.crispr import SYSTEM_DEFINITIONS, list_crispr_systems
from core import api
from core.report import to_jsonable
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import REGISTRY
from tests.test_restriction_module import bounded, call, error_of, load, shaped, start

SHOWN = 500
VIEW_KEYS = ("result_id", "module", "parameters", "warnings", "limitations", "input_sha256", "input_description",
             "synapse_version", "python_version", "created_at", "data")
ADDED = ("candidate_count", "high_quality_count", "selected_orf")
LISTS = ["candidates"]
TEXTS = ["region.sequence"]
RNA = ">rna\nAUGGCCAUUGUAAUGGGCCGCUGAAAGGGUGCCCGAUAGAUGGCCAUUGUAAUGGGCCGCUGAAAGGGUGCCCGAUAG\n"
PROTEIN = ">prot\nMKTAYIAKQRQISFVKSHFSRQLEERLGLIEVQAPILSRVGDGTQDNLSGAEKAVQVKVKALPDAQFEVV\n"


def record():
    return session_module.session.records[0]


def select_first_orf():
    view = call("run_orfs", genetic_code=11)
    return call("select_orf", key=view["data"]["orfs"][0]["key"])


def without_added(data):
    data = copy.deepcopy(data)
    for key in ADDED:
        data.pop(key)
    return data


def reverse_complement(text):
    return text.translate(str.maketrans("ACGT", "TGCA"))[::-1]


class RegistryTests(unittest.TestCase):
    def test_the_functions_are_registered(self):
        for name in ("crispr_systems", "run_crispr"):
            self.assertIn(name, REGISTRY)


class SystemsTests(unittest.TestCase):
    def test_names_and_descriptions_come_from_the_engines_constant(self):
        systems = call("crispr_systems")["systems"]
        self.assertEqual([s["name"] for s in systems], list(SYSTEM_DEFINITIONS))
        self.assertEqual([s["name"] for s in systems], [s.name for s in list_crispr_systems()])
        for entry in systems:
            definition = SYSTEM_DEFINITIONS[entry["name"]]
            self.assertEqual(entry["description"], definition["description"])
            self.assertEqual((entry["enzyme_family"], entry["pam"], entry["guide_length"], entry["pam_side"]),
                             (definition["enzyme_family"], definition["pam"], definition["guide_length"],
                              definition["pam_side"]))

    def test_needs_no_record(self):
        session_module.reset()
        self.assertGreater(len(call("crispr_systems")["systems"]), 0)


class RunTests(unittest.TestCase):
    def setUp(self):
        start()

    def test_the_view_equals_the_engines_design(self):
        view = call("run_crispr", system="SpCas9")
        self.assertEqual(tuple(view), VIEW_KEYS)
        result = api.design_crispr_guides(record(), system="SpCas9")
        self.assertEqual(view["module"], "crispr")
        self.assertEqual(view["result_id"].split("-")[0], "crispr")
        self.assertEqual(without_added(view["data"]), shaped(to_jsonable(result.data), LISTS, TEXTS))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertEqual(view["limitations"], result.limitations)
        self.assertEqual(view["warnings"], result.warnings)
        self.assertEqual(view["input_sha256"], record().sequence_sha256)
        self.assertEqual(view["data"]["candidate_count"], result.data.candidate_count)
        self.assertEqual(view["data"]["high_quality_count"], result.data.high_quality_count)
        self.assertIsNone(view["data"]["selected_orf"])
        self.assertEqual(view["data"]["candidates"]["total"], len(result.data.candidates))
        self.assertGreater(view["data"]["candidates"]["total"], 0)

    def test_the_defaults_are_spcas9_on_the_whole_record(self):
        self.assertEqual(call("run_crispr")["data"], call("run_crispr", system="SpCas9", use_selected_orf=False)["data"])
        self.assertEqual(call("run_crispr")["parameters"], {"system": "SpCas9", "orf_restricted": False})

    def test_the_candidates_page_equals_the_engines_list(self):
        view = call("run_crispr")
        expected = to_jsonable(api.design_crispr_guides(record()).data.candidates)
        self.assertEqual(view["data"]["candidates"]["first"], expected[:SHOWN])
        window = call("page", result_id=view["result_id"], field="candidates", offset=100, limit=50)
        self.assertEqual(window, {"items": expected[100:150], "total": len(expected)})
        slim = call("page", result_id=view["result_id"], field="candidates", offset=0, limit=3,
                    fields=["candidate_id", "guide_start"])
        self.assertEqual(slim["items"], [{"candidate_id": c["candidate_id"], "guide_start": c["guide_start"]}
                                         for c in expected[:3]])

    def test_positions_are_one_based_and_the_guide_is_the_record_text(self):
        data = call("run_crispr")["data"]
        sequence = record().sequence
        for candidate in data["candidates"]["first"][:50]:
            forward = sequence[candidate["guide_start"] - 1:candidate["guide_end"]]
            self.assertEqual(candidate["guide"] if candidate["strand"] == "+" else reverse_complement(candidate["guide"]),
                             forward)

    def test_every_system_runs_like_the_engine(self):
        for name in SYSTEM_DEFINITIONS:
            view = call("run_crispr", system=name)
            result = api.design_crispr_guides(record(), system=name)
            self.assertEqual(without_added(view["data"]), shaped(to_jsonable(result.data), LISTS, TEXTS), name)
            self.assertEqual(view["parameters"]["system"], name)

    def test_an_unknown_system_is_an_input_error(self):
        with self.assertRaises(ValueError) as expected:
            api.design_crispr_guides(record(), system="NoSuchCas")
        self.assertEqual(error_of("run_crispr", system="NoSuchCas"), {"kind": "input", "message": str(expected.exception)})
        self.assertEqual(error_of("run_crispr", system=5)["kind"], "input")
        self.assertEqual(error_of("run_crispr", use_selected_orf="yes")["kind"], "input")

    def test_the_result_is_stored_like_the_terminal_stores_it(self):
        view = call("run_crispr")
        pipeline = session_module.session.pipeline
        self.assertEqual(pipeline.results["crispr"][-1].module, "crispr")
        self.assertIn(view["result_id"], session_module.session.results)
        second = call("run_crispr", system="Cas12a")
        self.assertEqual(list(session_module.session.results), [second["result_id"]])
        self.assertEqual(len(pipeline.results["crispr"]), 1)

    def test_the_view_is_bounded(self):
        bounded(self, call("run_crispr")["data"])


class OrfTests(unittest.TestCase):
    def setUp(self):
        start()

    def test_the_selected_orf_gives_the_engine_its_raw_orf(self):
        selected = select_first_orf()
        orf = session_module.session.pipeline.context.selected_orf
        view = call("run_crispr", use_selected_orf=True)
        result = api.design_crispr_guides(record(), system="SpCas9", selected_orf=orf)
        self.assertEqual(without_added(view["data"]), shaped(to_jsonable(result.data), LISTS, TEXTS))
        self.assertEqual(view["data"]["selected_orf"], selected)
        self.assertEqual(view["parameters"], {"system": "SpCas9", "orf_restricted": True})
        self.assertEqual(view["data"]["region"]["feature_type"], "ORF")
        whole = call("run_crispr")["data"]
        self.assertLess(view["data"]["region"]["end"] - view["data"]["region"]["start"],
                        whole["region"]["end"] - whole["region"]["start"])

    def test_without_a_selected_orf_it_is_an_input_error_and_no_silent_fallback(self):
        message = error_of("run_crispr", use_selected_orf=True)
        self.assertEqual(message["kind"], "input")
        self.assertIn("No ORF has been selected.", message["message"])
        call("run_orfs", genetic_code=11)
        self.assertEqual(error_of("run_crispr", use_selected_orf=True), message)

    def test_clearing_the_orf_returns_to_the_error(self):
        select_first_orf()
        call("select_orf", key=None)
        self.assertEqual(error_of("run_crispr", use_selected_orf=True)["kind"], "input")


class RefusedInputTests(unittest.TestCase):
    def refused(self, text, name):
        session_module.reset()
        load(name, text)
        call("select_record", index=0)
        with self.assertRaises(ValueError) as expected:
            api.design_crispr_guides(record())
        return str(expected.exception)

    def test_an_rna_record_gets_the_engines_refusal(self):
        message = self.refused(RNA, "rna.fasta")
        self.assertEqual(error_of("run_crispr"), {"kind": "input", "message": message})
        # The refusal comes first, with or without the ORF option.
        self.assertEqual(error_of("run_crispr", use_selected_orf=True), {"kind": "input", "message": message})

    def test_a_protein_record_gets_the_engines_refusal(self):
        message = self.refused(PROTEIN, "protein.fasta")
        self.assertEqual(error_of("run_crispr"), {"kind": "input", "message": message})
        self.assertEqual(error_of("run_crispr", use_selected_orf=True), {"kind": "input", "message": message})

    def test_no_record_is_the_sessions_error(self):
        session_module.reset()
        self.assertIn("No record is selected", error_of("run_crispr")["message"])


if __name__ == "__main__":
    unittest.main()
