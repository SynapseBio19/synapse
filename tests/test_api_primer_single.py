# SPDX-License-Identifier: AGPL-3.0-or-later
"""core.api wrapper of the terminal's single-primer analysis, and the three values that moved out of
ui/primer_menu.py into UI-free functions (web plan 2, task 10; design section 6.3a).

`analyze_primer` returns exactly what `analyze_primer_professional` returns for the same input, the call the
terminal makes for its nearest-neighbor choice; the terminal's Wallace and salt-adjusted choices print one Tm that is
the matching field of the same result. The moved values are compared with what the terminal's dialogs print and
return for the same input (the dialogs are driven with scripted answers).
"""

import unittest
from typing import Any, cast

from analyses.primer import (
    NN_PARAMETER_SETS,
    SALT_MODELS,
    ProfessionalPrimerConfig,
    ThermodynamicConfig,
    analyze_primer as legacy_analyze_primer,
    analyze_primer_professional,
    normalize_dna_sequence,
    resolve_enzyme_name,
    salt_model_description,
    target_interval,
    validate_target_region,
)
from core import api
from core.models import sha256_text
from core.report import to_jsonable
from data.restriction_enzymes import RESTRICTION_ENZYMES, TYPE_IIS_ENZYMES
from tests.test_rendered_menus import DNA, PRIMER_SEQUENCE, Session
from ui import primer_menu


class AnalyzePrimerWrapperTests(unittest.TestCase):
    def test_equals_the_direct_engine_call_with_the_default_conditions(self):
        result = api.analyze_primer(PRIMER_SEQUENCE)
        self.assertEqual(result.module, "primer_single")
        self.assertEqual(to_jsonable(result.data),
                         to_jsonable(analyze_primer_professional(normalize_dna_sequence(PRIMER_SEQUENCE),
                                                                 conditions=ThermodynamicConfig())))
        self.assertEqual(result.parameters["conditions"], ThermodynamicConfig())

    def test_equals_the_direct_engine_call_with_given_conditions(self):
        conditions = ThermodynamicConfig(sodium_mM=100.0, magnesium_mM=2.0, dntp_mM=0.4, primer_nM=500.0,
                                         nn_parameter_set="santalucia_2004", salt_model="na_only")
        result = api.analyze_primer(PRIMER_SEQUENCE.lower(), config=conditions)
        self.assertEqual(to_jsonable(result.data),
                         to_jsonable(analyze_primer_professional(PRIMER_SEQUENCE, conditions=conditions)))
        self.assertEqual(result.parameters["conditions"], conditions)

    def test_a_professional_config_gives_its_conditions(self):
        conditions = ThermodynamicConfig(sodium_mM=80.0)
        result = api.analyze_primer(PRIMER_SEQUENCE, config=ProfessionalPrimerConfig(thermodynamics=conditions))
        self.assertEqual(to_jsonable(result.data),
                         to_jsonable(analyze_primer_professional(PRIMER_SEQUENCE, conditions=conditions)))

    def test_the_metadata_names_the_input_and_the_model(self):
        result = api.analyze_primer(PRIMER_SEQUENCE)
        self.assertEqual(result.input_sequence_sha256, sha256_text(PRIMER_SEQUENCE))
        self.assertEqual(result.input_description, "primer")
        self.assertEqual(result.warnings, [])
        self.assertTrue(any("nearest-neighbor" in text for text in result.limitations))

    def test_the_input_errors_are_the_terminals(self):
        # The terminal's words (ui/primer_menu.py, _primer_ui_single_analysis).
        terminal = Session([""]).run(primer_menu._primer_ui_single_analysis).output
        self.assertIn("ERROR: Primer sequence is empty.", terminal)
        for empty in ("", "   "):
            with self.assertRaises(ValueError) as raised:
                api.analyze_primer(empty)
            self.assertEqual(str(raised.exception), "Primer sequence is empty.")
        terminal = Session(["ACGT-12"]).run(primer_menu._primer_ui_single_analysis).output
        with self.assertRaises(ValueError) as raised:
            api.analyze_primer("ACGT-12")
        self.assertIn(f"ERROR: {raised.exception}", terminal)
        with self.assertRaises(ValueError):
            api.analyze_primer(PRIMER_SEQUENCE, config=ThermodynamicConfig(sodium_mM=0.0))

    def test_equals_what_the_terminal_computes_for_every_tm_model(self):
        # Nearest-neighbor: the terminal calls analyze_primer_professional. Wallace and salt-adjusted: it calls the
        # legacy analyze_primer, whose one Tm is the matching field of the professional result (same inputs).
        for choice, method in (("1", "nearest_neighbor"), ("2", "wallace"), ("3", "salt_adjusted")):
            for answers in (["", "", "", ""], ["100", "2.0", "0.4", "500"], ["20", "", "", ""]):
                with self.subTest(method=method, answers=answers):
                    session = Session([PRIMER_SEQUENCE, choice, *answers]).run(primer_menu._primer_ui_single_analysis)
                    shown = session.result
                    assert shown is not None
                    names = ("sodium_mM", "magnesium_mM", "dntp_mM", "primer_nM")
                    conditions = ThermodynamicConfig(
                        **cast(Any, {name: float(value) for name, value in zip(names, answers) if value}))
                    wrapped = api.analyze_primer(PRIMER_SEQUENCE, config=conditions).data
                    if method == "nearest_neighbor":
                        self.assertEqual(to_jsonable(shown), to_jsonable(wrapped))
                        continue
                    self.assertEqual(shown["tm_model"], method)
                    self.assertEqual(shown["tm"], wrapped["wallace_tm" if method == "wallace" else "salt_adjusted_tm"])
                    for name in ("sequence", "length", "gc_percent", "gc_clamp", "max_homopolymer",
                                 "max_tandem_repeat_copies", "hairpin", "self_dimer"):
                        self.assertEqual(to_jsonable(shown[name]), to_jsonable(wrapped[name]), name)
                    # Both calls take the same conditions: the legacy call's keywords are the config's fields.
                    legacy = legacy_analyze_primer(
                        PRIMER_SEQUENCE, tm_method=method, salt_mM=conditions.sodium_mM,
                        mg_mM=conditions.magnesium_mM, dntp_mM=conditions.dntp_mM,
                        primer_concentration_nM=conditions.primer_nM)
                    self.assertEqual(to_jsonable(shown), to_jsonable(legacy))


class TargetIntervalTests(unittest.TestCase):
    def test_the_conversion_is_the_terminals(self):
        # The user's 1-based inclusive positions become a 0-based, half-open interval: (first - 1, last).
        self.assertEqual(target_interval(900, 396, 447), (395, 447))
        self.assertEqual(target_interval(900, 1, 900), (0, 900))
        self.assertEqual(target_interval(900, 5, 5), (4, 5))
        for first, last in ((396, 447), (1, 900), (5, 5), (900, 900)):
            terminal = Session([str(first), str(last)]).run(lambda: primer_menu._primer_ui_read_target(DNA))
            self.assertEqual(terminal.result, target_interval(900, first, last))
            assert terminal.result is not None
            validate_target_region(DNA, *terminal.result)

    def test_the_refusals_are_the_terminals(self):
        for first, last in ((0, 10), (50, 10), (1, 901), (-3, 10), (901, 901)):
            terminal = Session([str(first), str(last)]).run(lambda: primer_menu._primer_ui_read_target(DNA))
            self.assertIsNone(terminal.result)
            with self.assertRaises(ValueError) as raised:
                target_interval(900, first, last)
            self.assertEqual(str(raised.exception), "Positions must satisfy 1 <= start <= end <= 900.")
            self.assertIn(f"ERROR: {raised.exception}", terminal.output)


class EnzymeNameTests(unittest.TestCase):
    def test_every_enzyme_of_both_databases_in_any_case(self):
        for name in list(RESTRICTION_ENZYMES) + list(TYPE_IIS_ENZYMES):
            for spelling in (name, name.upper(), name.lower(), f" {name} "):
                with self.subTest(enzyme=name, spelling=spelling):
                    self.assertEqual(resolve_enzyme_name(spelling), name)

    def test_the_refusals_are_the_terminals(self):
        for answer, shown in (("NoSuchI", "NoSuchI"), ("", "(none)"), ("   ", "(none)")):
            terminal = Session([answer]).run(lambda: primer_menu._primer_ui_restriction_site_design(DNA, None))
            with self.assertRaises(ValueError) as raised:
                resolve_enzyme_name(answer)
            self.assertEqual(str(raised.exception), f"Unknown restriction enzyme: {shown}.")
            self.assertIn(f"ERROR: {raised.exception}", terminal.output)


class SaltModelDescriptionTests(unittest.TestCase):
    def test_equals_what_the_conditions_block_prints(self):
        for model in SALT_MODELS:
            with self.subTest(model=model):
                shown = Session([]).run(lambda: primer_menu._print_thermodynamic_conditions(
                    ThermodynamicConfig(salt_model=model))).output
                line = next(text for text in shown.splitlines() if text.startswith("Salt model:"))
                note = salt_model_description(model)
                self.assertEqual(line, f"Salt model:             {model}" + (f" ({note})" if note else ""))
        self.assertEqual(salt_model_description("monovalent_equivalent"),
                         "von Ahsen et al. 2001: Na + 120*sqrt(Mg - dNTP)")
        self.assertEqual(salt_model_description("na_only"), "")

    def test_the_nearest_neighbor_reference_is_the_engines(self):
        for name, entry in NN_PARAMETER_SETS.items():
            shown = Session([]).run(lambda: primer_menu._print_thermodynamic_conditions(
                ThermodynamicConfig(nn_parameter_set=name))).output
            self.assertIn(f"NN parameters:         {name} - {entry['reference']}", shown)


if __name__ == "__main__":
    unittest.main()
