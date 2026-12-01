# SPDX-License-Identifier: AGPL-3.0-or-later
"""The protein labels and summaries the terminal computed in ui/protein_menu.py (moved, design §6.3a).

The terminal now calls these functions; tests/test_rendered_menus.py (ProteinViewSnapshotTests) proves its
rendered views unchanged against a snapshot taken before the move.
"""

import json
import unittest

from analyses.protein import (
    analyze_complete_protein,
    charge_interpretation,
    flexibility_summary,
    hydropathy_interpretation,
    interpret_protein,
    most_abundant_residue,
    sequence_applicability,
    stability_interpretation,
)


class SequenceApplicabilityTests(unittest.TestCase):
    def test_levels_by_length(self):
        self.assertEqual(sequence_applicability(14)[0], "LOW")
        self.assertEqual(sequence_applicability(15)[0], "MODERATE")
        self.assertEqual(sequence_applicability(29)[0], "MODERATE")
        self.assertEqual(sequence_applicability(30)[0], "STANDARD")

    def test_reasons(self):
        self.assertEqual(sequence_applicability(1)[1], "Very short sequence; individual residues can strongly "
                                                       "affect sequence-derived descriptors.")
        self.assertEqual(sequence_applicability(20)[1], "Short sequence; sequence-derived descriptors should be "
                                                        "interpreted cautiously.")
        self.assertEqual(sequence_applicability(286)[1], "Sequence length is more suitable for the displayed "
                                                         "sequence-level descriptors.")


class LabelTests(unittest.TestCase):
    def test_hydropathy(self):
        cases = [(None, "Unavailable"), (1.0, "Strong hydrophobic tendency"), (0.3, "Moderate hydrophobic tendency"),
                 (0.29, "Mixed hydrophobic / hydrophilic character"), (-0.3, "Mixed hydrophobic / hydrophilic character"),
                 (-0.31, "Hydrophilic tendency"), (-1.0, "Strong hydrophilic tendency")]
        for gravy, label in cases:
            with self.subTest(gravy=gravy):
                self.assertEqual(hydropathy_interpretation(gravy), label)

    def test_charge_reads_ph_7_4_then_7_0(self):
        self.assertEqual(charge_interpretation({"7.4": 1.5, "7.0": -3}), "Net positive tendency near neutral pH")
        self.assertEqual(charge_interpretation({"7.4": -1.5}), "Net negative tendency near neutral pH")
        self.assertEqual(charge_interpretation({"7.4": 1.0}), "Approximately neutral near neutral pH")
        self.assertEqual(charge_interpretation({"7.0": -2}), "Net negative tendency near neutral pH")
        self.assertEqual(charge_interpretation({}), "Unavailable")
        self.assertEqual(charge_interpretation(None), "Unavailable")

    def test_stability(self):
        self.assertEqual(stability_interpretation(None), "Unavailable - fewer than 2 resolved residues")
        self.assertEqual(stability_interpretation(39.99), "Sequence-based stable tendency (II < 40)")
        self.assertEqual(stability_interpretation(40), "Sequence-based unstable tendency (II >= 40)")


class SummaryTests(unittest.TestCase):
    def test_most_abundant_takes_the_first_of_equal_counts(self):
        self.assertEqual(most_abundant_residue({"A": 2, "L": 3, "K": 3}), ("L", 3))
        self.assertIsNone(most_abundant_residue({}))

    def test_flexibility_summary(self):
        profile = [{"score": 0.9}, {"score": 1.1}, {"score": 1.0}]
        summary = flexibility_summary(profile)
        self.assertEqual(summary, {"average": sum([0.9, 1.1, 1.0]) / 3, "minimum": 0.9, "maximum": 1.1})
        self.assertIsNone(flexibility_summary([]))

    def test_interpret_protein_collects_every_label_json_safe(self):
        analysis = analyze_complete_protein("MKTAYIAKQRQISFVKSHFSRQ")
        labels = interpret_protein(analysis)
        json.dumps(labels)
        level, reason = sequence_applicability(22)
        self.assertEqual(labels["applicability"], {"level": level, "reason": reason})
        self.assertEqual(labels["hydropathy"], hydropathy_interpretation(analysis["gravy"]))
        self.assertEqual(labels["charge"], charge_interpretation(analysis["charges"]))
        self.assertEqual(labels["stability"], stability_interpretation(analysis["instability_index"]))
        abundant = most_abundant_residue(analysis["composition"]["counts"])
        assert abundant is not None
        residue, count = abundant
        self.assertEqual(labels["most_abundant"], {"residue": residue, "count": count})
        self.assertEqual(labels["flexibility"], flexibility_summary(analysis["flexibility"]))

    def test_a_short_protein_has_no_flexibility_summary(self):
        self.assertIsNone(interpret_protein(analyze_complete_protein("MAG"))["flexibility"])


if __name__ == "__main__":
    unittest.main()
