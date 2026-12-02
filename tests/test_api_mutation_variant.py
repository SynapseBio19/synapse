# SPDX-License-Identifier: AGPL-3.0-or-later
"""core.api.coding_consequences: the terminal's choice 3 of the mutation menu (ui/mutation_menu.py), UI-free.

The wrapper is compared with a native replay of the terminal's calls in the terminal's order, on records 1 and 3 of
data/examples/dna.fasta (TEST_8_REFERENCE and TEST_8_SNP_MISSENSE).
"""

import copy
import unittest
from pathlib import Path

from analyses.mutation import (
    CODING_FRAME_ASSUMPTION,
    annotate_mutations_with_coding_consequences,
    assess_coding_frame,
    calculate_mutation_statistics,
    compare_sequences as native_compare,
    orf_reference_cds,
)
from core import api
from core.report import to_jsonable

EXAMPLES = Path(__file__).resolve().parents[1] / "data" / "examples" / "dna.fasta"
RECORDS = api.load_records(str(EXAMPLES))
REFERENCE, MISSENSE, INSERTION = (RECORDS[0], RECORDS[2], RECORDS[7])
REF_SEQ, MIS_SEQ, INS_SEQ = REFERENCE.sequence, MISSENSE.sequence, INSERTION.sequence


def terminal_choice_3(reference, variant, ref_cds=None, var_cds=None):
    """The calls of choice 3 on a fresh comparison, in the terminal's order (no ORF)."""
    result = native_compare(reference, variant, reference_name="r", variant_name="v")
    ref_cds = ref_cds or result.aligned_reference.replace("-", "")
    var_cds = var_cds or result.aligned_variant.replace("-", "")
    coding = annotate_mutations_with_coding_consequences(result.mutations, ref_cds, var_cds)
    frame_warnings = assess_coding_frame(ref_cds)
    coding.notes.append(CODING_FRAME_ASSUMPTION)
    coding.notes.extend(f"Reference CDS: {warning}" for warning in frame_warnings)
    result.coding_analysis = coding
    result.statistics = calculate_mutation_statistics(result.mutations, reference_length=result.reference_length)
    return result, frame_warnings


class CodingConsequencesTests(unittest.TestCase):
    def test_equals_a_native_replay_of_the_terminals_choice_3(self):
        comparison = api.compare_sequences(REF_SEQ, MIS_SEQ, reference_name="r", variant_name="v")
        before = to_jsonable(comparison.data)
        result = api.coding_consequences(comparison)
        native, frame_warnings = terminal_choice_3(REFERENCE.sequence, MISSENSE.sequence)
        self.assertEqual(result.module, "mutation_coding")
        self.assertEqual(to_jsonable(result.data["comparison"]), to_jsonable(native))
        self.assertEqual(result.data["frame_warnings"], frame_warnings)
        self.assertIsNone(result.data["cds_source"])
        self.assertEqual(to_jsonable(result.data["coding"]), to_jsonable(native.coding_analysis))
        self.assertEqual(result.warnings, [f"Coding frame assumption: {w}" for w in frame_warnings])
        self.assertEqual(result.limitations, comparison.limitations)
        self.assertEqual(result.input_sequence_sha256, comparison.input_sequence_sha256)
        self.assertEqual(result.data["coding"].missense_count, 1)
        # The comparison given in is not changed (the wrapper works on a deep copy).
        self.assertEqual(to_jsonable(comparison.data), before)
        self.assertIsNone(comparison.data.coding_analysis)

    def test_entered_cds_replace_the_aligned_sequences(self):
        comparison = api.compare_sequences(REF_SEQ, MIS_SEQ)
        ref_cds, var_cds = REFERENCE.sequence[:-3], MISSENSE.sequence[:-3]
        result = api.coding_consequences(comparison, reference_cds=ref_cds, variant_cds=var_cds)
        native, frame_warnings = terminal_choice_3(REFERENCE.sequence, MISSENSE.sequence, ref_cds, var_cds)
        native.reference_name, native.variant_name = "Reference", "Variant"
        self.assertEqual(to_jsonable(result.data["coding"]), to_jsonable(native.coding_analysis))
        self.assertEqual(result.data["frame_warnings"], frame_warnings)

    def test_selected_orf_gives_the_cds_and_its_source(self):
        orf = api.find_orfs(REFERENCE).data["orfs"][0]
        comparison = api.compare_sequences(REF_SEQ, MIS_SEQ)
        result = api.coding_consequences(comparison, selected_orf=orf)
        ref_cds, var_cds, text = orf_reference_cds(orf, REF_SEQ, MIS_SEQ)
        assert var_cds is not None
        self.assertEqual(result.data["cds_source"], text)
        coding = annotate_mutations_with_coding_consequences(
            copy.deepcopy(comparison.data.mutations), ref_cds, var_cds)
        self.assertEqual(result.data["coding"].reference_protein, coding.reference_protein)
        self.assertEqual(result.data["coding"].alternative_protein, coding.alternative_protein)

    def test_orf_with_a_variant_of_another_length_asks_for_the_variant_cds(self):
        orf = api.find_orfs(REFERENCE).data["orfs"][0]
        comparison = api.compare_sequences(REF_SEQ, INS_SEQ)
        with self.assertRaises(ValueError) as caught:
            api.coding_consequences(comparison, selected_orf=orf)
        self.assertEqual(
            str(caught.exception),
            "Variant length differs from the reference: enter the variant CDS explicitly "
            "(ORF coordinates do not carry over).")
        # With the variant CDS entered, the same call succeeds.
        result = api.coding_consequences(comparison, selected_orf=orf, variant_cds=INSERTION.sequence)
        self.assertEqual(result.module, "mutation_coding")


if __name__ == "__main__":
    unittest.main()
