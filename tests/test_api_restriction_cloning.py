# SPDX-License-Identifier: AGPL-3.0-or-later
"""core.api wrappers of the terminal's restriction overview and its two cloning analyses (web plan 2, task 7).

`restriction_analysis` (Restriction Overview, Restriction Map, Complete Restriction Report), `design_cloning`
(Single-Enzyme Analysis, "Select enzyme") and `evaluate_cloning` (Two-Enzyme Strategy Analysis) return exactly
what the engine call of the terminal returns for the same inputs.
"""

import unittest

from analyses.cloning import analyze_cloning, evaluate_cloning_strategy
from analyses.restriction import analyze_restriction, create_restriction_map, get_restriction_map
from core import api
from core.alphabets import SequenceTypeError
from core.report import to_jsonable
from data.restriction_enzymes import ENZYME_DATABASE_VERSION, RESTRICTION_ENZYMES
from tests._support import PROJECT_ROOT
from tests.test_rendered_menus import INSERT, VECTOR

PUC19 = PROJECT_ROOT / "data" / "examples" / "pUC19.fasta"
# The terminal's two-enzyme case (tests/test_rendered_menus.py "cloning_two"): enzymes 1 and 2 of its list for
# both ends of vector and insert.
FIRST, SECOND = list(RESTRICTION_ENZYMES)[:2]


def puc19():
    return api.load_records(str(PUC19))[0]


class RestrictionAnalysisTests(unittest.TestCase):
    def test_equals_the_terminals_analysis_on_puc19(self):
        record = puc19()
        result = api.restriction_analysis(record, ["EcoRI", "HindIII"])
        self.assertEqual(result.module, "restriction")
        expected = analyze_restriction(record.sequence, ["EcoRI", "HindIII"], "circular")
        self.assertEqual(to_jsonable(result.data), to_jsonable(expected))
        self.assertEqual([f["length"] for f in result.data["digest"]["fragments"]], [51, 2635])
        self.assertEqual(result.parameters, {"enzymes": ["EcoRI", "HindIII"], "topology": "circular",
                                             "enzyme_database_version": ENZYME_DATABASE_VERSION})
        self.assertEqual(result.input_sequence_sha256, record.sequence_sha256)
        self.assertEqual(result.warnings, [])
        self.assertEqual(result.limitations, [
            "Methylation notes are informational; blocking by methylation and star activity are not modeled."])

    def test_the_map_is_the_terminals_restriction_map(self):
        record = puc19()
        result = api.restriction_analysis(record, ["EcoRI", "HindIII", "PstI"], topology="linear")
        expected = get_restriction_map(record.sequence, enzyme_names=["EcoRI", "HindIII", "PstI"], topology="linear")
        self.assertEqual(to_jsonable(result.data["restriction_map"]), to_jsonable(expected))
        self.assertEqual(to_jsonable(result.data["restriction_map"]),
                         to_jsonable(create_restriction_map(record.sequence, ["EcoRI", "HindIII", "PstI"], "linear")))

    def test_the_digest_part_equals_restriction_digest(self):
        record = puc19()
        analysis = api.restriction_analysis(record, ["EcoRI", "HindIII"])
        digest = api.restriction_digest(record, ["EcoRI", "HindIII"])
        self.assertEqual(to_jsonable(analysis.data["digest"]), to_jsonable(digest.data))

    def test_every_enzyme_when_none_are_named(self):
        # The terminal's "ALL" passes the whole Type II list.
        record = puc19()
        result = api.restriction_analysis(record)
        expected = analyze_restriction(record.sequence, list(RESTRICTION_ENZYMES), "circular")
        self.assertEqual(to_jsonable(result.data), to_jsonable(expected))
        self.assertIsNone(result.parameters["enzymes"])

    def test_the_topology_can_be_changed(self):
        record = puc19()
        result = api.restriction_analysis(record, ["EcoRI"], topology="linear")
        self.assertEqual(result.data["topology"], "linear")
        self.assertEqual(result.parameters["topology"], "linear")

    def test_unknown_and_type_iis_enzymes_are_refused_in_the_engines_words(self):
        for name in ("FooI", "BsaI"):
            with self.subTest(enzyme=name), self.assertRaisesRegex(
                    ValueError, rf"^Unknown restriction enzyme\(s\): {name}$"):
                api.restriction_analysis(puc19(), [name])

    def test_rna_and_protein_are_refused(self):
        with self.assertRaises(SequenceTypeError):
            api.restriction_analysis("ACGUACGUGAAUUC", ["EcoRI"], sequence_type="RNA")
        with self.assertRaises(SequenceTypeError):
            api.restriction_analysis("MKTAYIAKQR", ["EcoRI"], sequence_type="PROTEIN")


class DesignCloningTests(unittest.TestCase):
    def test_equals_the_terminals_single_enzyme_analysis(self):
        result = api.design_cloning(VECTOR, INSERT, "EcoRI", "EcoRI")
        self.assertEqual(result.module, "cloning")
        expected = analyze_cloning(VECTOR, INSERT, "EcoRI", "EcoRI", vector_topology="linear",
                                   insert_topology="linear")
        self.assertEqual(to_jsonable(result.data), to_jsonable(expected))
        self.assertEqual(result.data["mode"], "single-enzyme")
        self.assertTrue(result.data["validity"]["valid"])
        self.assertEqual(result.parameters, {
            "mode": "single enzyme", "vector_enzyme": "EcoRI", "insert_enzyme": "EcoRI",
            "vector_topology": "linear", "insert_topology": "linear",
            "enzyme_database_version": ENZYME_DATABASE_VERSION})
        self.assertEqual(result.input_description, "sequence + sequence")

    def test_topologies_come_from_the_records(self):
        vector = api.load_records(str(PUC19))[0]
        result = api.design_cloning(vector, INSERT, "EcoRI", "EcoRI")
        expected = analyze_cloning(vector.sequence, INSERT, "EcoRI", "EcoRI", vector_topology="circular",
                                   insert_topology="linear")
        self.assertEqual(to_jsonable(result.data), to_jsonable(expected))
        self.assertEqual(result.parameters["vector_topology"], "circular")
        override = api.design_cloning(vector, INSERT, "EcoRI", "EcoRI", vector_topology="linear")
        self.assertEqual(override.parameters["vector_topology"], "linear")

    def test_unknown_enzyme_is_refused_in_the_engines_words(self):
        with self.assertRaisesRegex(ValueError, r"^Unknown restriction enzyme: FooI$"):
            api.design_cloning(VECTOR, INSERT, "FooI", "FooI")

    def test_rna_is_refused(self):
        with self.assertRaises(SequenceTypeError):
            api.design_cloning(VECTOR, "GAAUUCACGUGGAUCC", "EcoRI", "EcoRI", sequence_type="RNA")


class EvaluateCloningTests(unittest.TestCase):
    def test_equals_the_terminals_two_enzyme_strategy(self):
        result = api.evaluate_cloning(VECTOR, INSERT, FIRST, SECOND, FIRST, SECOND)
        self.assertEqual(result.module, "cloning")
        expected = evaluate_cloning_strategy(VECTOR, INSERT, FIRST, SECOND, FIRST, SECOND,
                                             vector_topology="linear", insert_topology="linear")
        self.assertEqual(to_jsonable(result.data), to_jsonable(expected))
        self.assertEqual(result.parameters, {
            "mode": "two-enzyme strategy", "vector_enzymes": [FIRST, SECOND], "insert_enzymes": [FIRST, SECOND],
            "vector_topology": "linear", "insert_topology": "linear",
            "enzyme_database_version": ENZYME_DATABASE_VERSION})

    def test_ecori_bamhi_is_the_planners_best_strategy(self):
        result = api.evaluate_cloning(VECTOR, INSERT, "EcoRI", "BamHI", "EcoRI", "BamHI")
        best = api.plan_cloning(VECTOR, INSERT).data["best"]
        self.assertEqual(to_jsonable(result.data), to_jsonable(best))

    def test_unknown_enzyme_is_refused_in_the_engines_words(self):
        with self.assertRaisesRegex(ValueError, r"^Unknown restriction enzyme: FooI$"):
            api.evaluate_cloning(VECTOR, INSERT, "FooI", "EcoRI", "EcoRI", "BamHI")


if __name__ == "__main__":
    unittest.main()
