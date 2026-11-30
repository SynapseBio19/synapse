# SPDX-License-Identifier: AGPL-3.0-or-later
"""IUPAC motif search (core.api.find_motif): coordinates, strands, origin, limits."""

import unittest
from pathlib import Path

from core import api
from core.models import SequenceRecord

PROJECT_ROOT = Path(__file__).resolve().parents[1]
PUC19 = PROJECT_ROOT / "tests" / "fixtures" / "pUC19_L09137.2.fasta"


def _hits(result):
    return [(h["start_0based"], h["strand"], h["matched"]) for h in result.data["hits"]]


class MotifOnPuc19Tests(unittest.TestCase):
    def test_ecori_site_matches_the_restriction_digest(self):
        record = api.load_records(str(PUC19))[0]
        digest = api.restriction_digest(record, ["EcoRI"])
        sites = sorted(cut["site_position_0based"] for cut in digest.data["cuts"])
        result = api.find_motif(record, "GAATTC")
        self.assertEqual(result.module, "motif")
        plus = sorted(h["start_0based"] for h in result.data["hits"] if h["strand"] == "+")
        minus = sorted(h["start_0based"] for h in result.data["hits"] if h["strand"] == "-")
        self.assertEqual(plus, sites)
        # GAATTC is its own reverse complement: one hit per strand at one position.
        self.assertEqual(minus, sites)
        self.assertEqual(result.data["hit_total"], 2 * len(sites))
        self.assertEqual({h["matched"] for h in result.data["hits"]}, {"GAATTC"})

    def test_one_strand_only(self):
        record = api.load_records(str(PUC19))[0]
        result = api.find_motif(record, "GAATTC", both_strands=False)
        self.assertEqual({h["strand"] for h in result.data["hits"]}, {"+"})
        self.assertEqual(result.parameters["both_strands"], False)


class MotifSyntheticTests(unittest.TestCase):
    def test_palindrome_is_reported_once_per_strand(self):
        # TTGAATTCAA: GAATTC at 0-based 2..7 on both strands.
        result = api.find_motif("TTGAATTCAA", "GAATTC")
        self.assertEqual(_hits(result), [(2, "+", "GAATTC"), (2, "-", "GAATTC")])
        hit = result.data["hits"][0]
        self.assertEqual((hit["start_1_based"], hit["end_1_based"], hit["end_0based_inclusive"]),
                         (3, 8, 7))
        self.assertEqual(result.data["pattern_length"], 6)
        self.assertFalse(result.data["truncated"])
        self.assertFalse(result.data["wraps_origin_searched"])

    def test_rttn_on_a_twenty_base_sequence(self):
        # Index: 0 A,1 T,2 T,3 A,4 G,5 T,6 T,7 C,8 C,9 G,10 T,11 T,12 T,13 A,14 A,15 C,16 A,17 T,18 T,19 G
        # RTTN (R = A/G): plus windows starting with A/G, then TT:
        #   0 ATTA, 4 GTTC, 9 GTTT, 16 ATTG   (3 AG, 13 AA, 14 AC fail the TT test)
        # Reverse complement of RTTN is NAAY (Y = C/T): windows with AA at +1,+2 and C/T at +3:
        #   the only AA is at 13-14, so the window starts at 12: TAAC.
        sequence = "ATTAGTTCCGTTTAACATTG"
        result = api.find_motif(sequence, "RTTN")
        self.assertEqual(_hits(result), [
            (0, "+", "ATTA"), (4, "+", "GTTC"), (9, "+", "GTTT"),
            (12, "-", "TAAC"), (16, "+", "ATTG")])
        self.assertEqual(result.data["hit_total"], 5)

    def test_n_in_the_sequence_matches_every_pattern_symbol(self):
        # ACNNGT, pattern GG. Plus: windows matching GG: NN (2), NG (3).
        # Minus: reverse complement CC: CN (1), NN (2). AC, GT match neither.
        result = api.find_motif("ACNNGT", "GG")
        self.assertEqual(_hits(result), [
            (1, "-", "CN"), (2, "+", "NN"), (2, "-", "NN"), (3, "+", "NG")])

    def test_origin_spanning_hit_on_a_circular_record(self):
        # TCAAAAGA circular (length 8): GATC starts at 6 (G A) and continues T C at 0-1.
        record = SequenceRecord(identifier="toy", sequence="TCAAAAGA", topology="circular")
        result = api.find_motif(record, "GATC")
        self.assertEqual(_hits(result), [(6, "+", "GATC"), (6, "-", "GATC")])
        hit = result.data["hits"][0]
        self.assertEqual((hit["end_0based_inclusive"], hit["start_1_based"], hit["end_1_based"]),
                         (1, 7, 2))
        self.assertLess(hit["end_0based_inclusive"], hit["start_0based"])
        self.assertTrue(result.data["wraps_origin_searched"])
        # The same sequence as a linear record has no such hit.
        linear = api.find_motif("TCAAAAGA", "GATC")
        self.assertEqual(linear.data["hits"], [])
        self.assertEqual(linear.data["hit_total"], 0)

    def test_pattern_longer_than_a_circle_finds_nothing(self):
        record = SequenceRecord(identifier="toy", sequence="ACG", topology="circular")
        self.assertEqual(api.find_motif(record, "ACGT").data["hit_total"], 0)

    def test_max_hits_truncates_and_counts_everything(self):
        result = api.find_motif("A" * 10, "AA", max_hits=3)
        self.assertEqual(len(result.data["hits"]), 3)
        self.assertEqual([h["start_0based"] for h in result.data["hits"]], [0, 1, 2])
        self.assertEqual(result.data["hit_total"], 9)
        self.assertTrue(result.data["truncated"])
        exact = api.find_motif("A" * 10, "AA", max_hits=9)
        self.assertFalse(exact.data["truncated"])

    def test_rna_pattern_and_sequence_read_u_as_t(self):
        result = api.find_motif("UUGAAUUCAA", "GAAUUC", sequence_type="rna")
        self.assertEqual(result.data["pattern"], "GAATTC")
        self.assertEqual(_hits(result), [(2, "+", "GAATTC"), (2, "-", "GAATTC")])
        self.assertTrue(result.warnings)

    def test_lower_case_pattern_and_parameters(self):
        result = api.find_motif("TTGAATTCAA", "gaattc", max_hits=5)
        self.assertEqual(result.data["pattern"], "GAATTC")
        self.assertEqual(result.parameters["pattern"], "GAATTC")
        self.assertEqual(result.parameters["max_hits"], 5)


class MotifRefusalTests(unittest.TestCase):
    def test_empty_pattern(self):
        with self.assertRaisesRegex(ValueError, "empty"):
            api.find_motif("ACGT", "")
        with self.assertRaisesRegex(ValueError, "empty"):
            api.find_motif("ACGT", "   ")

    def test_non_iupac_symbol_is_named(self):
        with self.assertRaises(ValueError) as caught:
            api.find_motif("ACGT", "GAXTC")
        self.assertIn("'X'", str(caught.exception))
        self.assertIn("position 3", str(caught.exception))

    def test_negative_max_hits(self):
        with self.assertRaises(ValueError):
            api.find_motif("ACGT", "AC", max_hits=-1)


if __name__ == "__main__":
    unittest.main()
