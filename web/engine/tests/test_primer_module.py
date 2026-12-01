# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Primer bridge: the terminal's primer design, design around a restriction site and single-primer dialogs.

Every bridge function is compared with what the terminal's own dialog computes and returns for the same input (the
dialogs are driven with scripted answers) and with the `core.api` result it wraps. The target 396-447 of pUC19 is the
user guide's example (step 6, the multiple cloning site).
"""

import builtins
import contextlib
import dataclasses
import inspect
import io
import json
import unittest
from unittest import mock

from analyses.primer import (
    NN_PARAMETER_SETS,
    SALT_MODELS,
    PrimerDesignConfig,
    ProfessionalPrimerConfig,
    ThermodynamicConfig,
    calculate_effective_ionic_strength,
    restriction_site_choices,
    salt_model_description,
)
from core import api
from core.report import to_jsonable
from data.restriction_enzymes import RESTRICTION_ENZYMES, TYPE_IIS_ENZYMES
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import REGISTRY
from tests.test_restriction_module import SHOWN, bounded, call, error_of, record_dna, shaped, start, terminal

PRIMER = "AGCGGATAACAATTTCACACAGGA"  # M13 reverse-style 24-mer (tests/test_primer_and_overview_dialogs.py)
# What the bridge reshapes into {"total", "first"} (paths; "*" stands for every item of a list). The amplicon text of
# a pair is as long as the amplicon (up to the configured maximum); the nested paths come before the lists.
DESIGN_PATHS = ["ranked_pairs.*.pair.amplicon_sequence", "ranked_pairs"]
SITE_PATHS = ["report.ranked_pairs.*.pair.amplicon_sequence", "report.ranked_pairs",
              "amplicon_digests.*.fragment_lengths", "amplicon_digests"]


def record():
    return session_module.session.records[0]


def prompted(dialog, answers):
    """Run a terminal dialog with scripted answers: (what it returns, the prompts it asked, in one text)."""
    asked = []

    def answer(prompt=""):
        asked.append(prompt)
        return next(pending)

    pending = iter(answers)
    with mock.patch.object(builtins, "input", answer), contextlib.redirect_stdout(io.StringIO()):
        result = dialog()
    return result, "\n".join(asked)


def notes_of(conditions):
    """What the terminal prints beside the conditions: the effective salt, the salt model's citation, the NN reference."""
    return {
        "effective_salt_mM": calculate_effective_ionic_strength(
            sodium_mM=conditions.sodium_mM, magnesium_mM=conditions.magnesium_mM, dntp_mM=conditions.dntp_mM,
            salt_model=conditions.salt_model),
        "salt_model_note": salt_model_description(conditions.salt_model),
        "nn_reference": NN_PARAMETER_SETS[conditions.nn_parameter_set]["reference"],
    }


def design_view(report, paths=DESIGN_PATHS):
    expected = shaped(to_jsonable(report), paths)
    expected["thermodynamic_notes"] = notes_of(getattr(report, "report", report).thermodynamic_conditions)
    return expected


class RegistrationTests(unittest.TestCase):
    def test_the_store_names_and_the_module_names_are_registered(self):
        for name in ("primer_config_defaults", "primer_sites", "run_primers", "run_primers_site", "analyze_primer",
                     "run_primer", "run_primer_site", "run_primer_single", "primer_binding_sites"):
            with self.subTest(function=name):
                self.assertIn(name, REGISTRY)
        # The store runs a module as run_<module id>: they are the same functions.
        self.assertIs(REGISTRY["run_primer"], REGISTRY["run_primers"])
        self.assertIs(REGISTRY["run_primer_site"], REGISTRY["run_primers_site"])
        self.assertIs(REGISTRY["run_primer_single"], REGISTRY["analyze_primer"])


class DefaultsTests(unittest.TestCase):
    def test_the_defaults_are_the_engines(self):
        data = call("primer_config_defaults")
        json.dumps(data)
        self.assertEqual(data["thermodynamics"], dataclasses.asdict(ThermodynamicConfig()))
        self.assertEqual(data["primer"], dataclasses.asdict(PrimerDesignConfig()))
        professional = ProfessionalPrimerConfig()
        self.assertEqual(data["design"], {
            "tm_method": professional.tm_method, "terminal_window": professional.terminal_window,
            "require_thermodynamic_tm": professional.require_thermodynamic_tm, "top_pairs": professional.top_pairs,
            "max_pair_candidates": professional.max_pair_candidates})
        self.assertEqual(data["flank"], inspect.signature(api.design_primers_for_restriction_site)
                         .parameters["flank"].default)
        self.assertEqual(data["salt_models"], [{"id": model, "note": salt_model_description(model)}
                                               for model in SALT_MODELS])
        self.assertEqual(data["nn_parameter_sets"], [{"id": name, "reference": entry["reference"]}
                                                     for name, entry in NN_PARAMETER_SETS.items()])

    def test_the_guides_values(self):
        # User guide step 6: nearest-neighbor model (SantaLucia 1998) at 50 mM Na+, 1.5 mM Mg2+, 0.2 mM dNTP, 250 nM.
        thermodynamics = call("primer_config_defaults")["thermodynamics"]
        self.assertEqual((thermodynamics["sodium_mM"], thermodynamics["magnesium_mM"], thermodynamics["dntp_mM"],
                          thermodynamics["primer_nM"]), (50.0, 1.5, 0.2, 250.0))
        self.assertEqual(thermodynamics["nn_parameter_set"], "santalucia_1998")
        self.assertEqual(call("primer_config_defaults")["design"]["tm_method"], "nearest_neighbor")
        self.assertIn("SantaLucia JR (1998)", call("primer_config_defaults")["nn_parameter_sets"][0]["reference"])
        self.assertEqual(call("primer_config_defaults")["flank"], 300)

    def test_the_terminals_defaults_are_the_engines(self):
        from ui import primer_menu

        data = call("primer_config_defaults")
        start()
        conditions, prompts = prompted(primer_menu._primer_ui_read_conditions, ["", "", "", ""])
        for name in ("sodium_mM", "magnesium_mM", "dntp_mM", "primer_nM"):
            self.assertEqual(getattr(conditions, name), data["thermodynamics"][name], name)
        self.assertEqual(conditions, ThermodynamicConfig())
        # The terminal's prompts show the same numbers (the unit after each).
        thermodynamics = data["thermodynamics"]
        for shown in (f"Na+ / salt [{thermodynamics['sodium_mM']} mM]", f"Mg2+ [{thermodynamics['magnesium_mM']} mM]",
                      f"dNTPs [{thermodynamics['dntp_mM']} mM]",
                      f"Primer concentration [{thermodynamics['primer_nM']:g} nM]"):
            self.assertIn(shown, prompts)
        _, prompts = prompted(lambda: primer_menu._primer_ui_restriction_site_design(record_dna(), None),
                              ["EcoRI", "1", "", "0"])
        self.assertIn(f"Bases searched on each side [{data['flank']}]", prompts)

    def test_the_tm_methods_are_the_terminals_menu(self):
        from ui import primer_menu

        methods = [terminal(primer_menu._primer_ui_select_tm_model, [choice])[0] for choice in ("1", "2", "3")]
        self.assertEqual(call("primer_config_defaults")["tm_methods"], methods)
        for method in methods:
            ProfessionalPrimerConfig(tm_method=method).validate()


class DesignTests(unittest.TestCase):
    def setUp(self):
        start()

    def test_the_guides_target_equals_the_terminals_design_and_the_api(self):
        from ui import primer_menu

        sequence = record_dna()
        # The terminal's own conversion of the user's 1-based inclusive positions.
        interval, _ = terminal(lambda: primer_menu._primer_ui_read_target(sequence), ["396", "447"])
        self.assertEqual(interval, (395, 447))
        view = call("run_primers", target_start=396, target_end=447)
        json.dumps(view)
        self.assertEqual(view["module"], "primer")
        self.assertEqual(view["result_id"].split("-")[0], "primer")
        shown, _ = terminal(lambda: primer_menu._primer_ui_design(sequence, *interval, None), ["", "", "", "", ""])
        result = api.design_primers(record(), *interval)
        self.assertEqual(to_jsonable(shown), to_jsonable(result.data))
        self.assertEqual(view["data"], design_view(result.data))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertEqual((view["parameters"]["target_start"], view["parameters"]["target_end"]), (395, 447))
        self.assertEqual((view["data"]["target_start"], view["data"]["target_end"], view["data"]["target_length"]),
                         (395, 447, 52))
        self.assertEqual(view["limitations"], result.limitations)
        self.assertEqual(view["input_sha256"], record().sequence_sha256)
        # The engine's own answer for the guide's example (a 52 bp target is shorter than the 80 bp amplicon minimum):
        # no pair, with the engine's reason (inventory, Primer, "Web deviations").
        self.assertEqual(view["data"]["ranked_pairs"], {"total": 0, "first": []})
        self.assertEqual(view["data"]["failure_reasons"], list(shown.failure_reasons))

    def test_a_wide_target_ranks_pairs_like_the_terminal(self):
        from ui import primer_menu

        sequence = record_dna()
        interval, _ = terminal(lambda: primer_menu._primer_ui_read_target(sequence), ["200", "800"])
        view = call("run_primers", target_start=200, target_end=800)
        shown, _ = terminal(lambda: primer_menu._primer_ui_design(sequence, *interval, None), ["", "", "", "", ""])
        self.assertGreater(shown.pairs_accepted, 0)
        self.assertEqual(view["data"], design_view(shown))
        pairs = view["data"]["ranked_pairs"]
        self.assertEqual(pairs["total"], shown.pairs_accepted)
        # Positions are the engine's, 0-based, end exclusive: the first base of a 1-based range is start + 1.
        first = shown.ranked_pairs[0].pair
        self.assertEqual((pairs["first"][0]["pair"]["forward"]["start"], pairs["first"][0]["pair"]["forward"]["end"]),
                         (first.forward.start, first.forward.end))
        self.assertEqual(pairs["first"][0]["pair"]["amplicon_start"], first.forward.start)
        self.assertEqual(pairs["first"][0]["pair"]["amplicon_end"], first.reverse.end)

    def test_the_complete_sequence_is_the_default_target(self):
        view = call("run_primers")
        length = record().length
        self.assertEqual(view["parameters"]["target_start"], 0)
        self.assertEqual(view["parameters"]["target_end"], length)
        self.assertEqual(view["data"], design_view(api.design_primers(record(), 0, length).data))
        self.assertEqual(call("run_primers", target_start=1, target_end=length)["data"], view["data"])
        self.assertEqual(call("run_primers", target_start=None, target_end=None)["data"], view["data"])

    def test_the_conditions_equal_the_terminals_dialog(self):
        from ui import primer_menu

        sequence = record_dna()
        config = {"tm_method": "wallace",
                  "thermodynamics": {"sodium_mM": 100.0, "magnesium_mM": 2.0, "dntp_mM": 0.4, "primer_nM": 500.0}}
        view = call("run_primers", target_start=200, target_end=800, config=config)
        shown, printed = terminal(lambda: primer_menu._primer_ui_design(sequence, 199, 800, None),
                                  ["2", "100", "2.0", "0.4", "500"])
        self.assertEqual(view["data"], design_view(shown))
        self.assertEqual(view["data"]["tm_method"], "wallace")
        self.assertEqual(view["data"]["thermodynamic_conditions"]["sodium_mM"], 100.0)
        # The values printed beside the conditions.
        notes = view["data"]["thermodynamic_notes"]
        self.assertIn(f"Effective salt:        {notes['effective_salt_mM']:.3f} mM", printed)
        self.assertIn(f"NN parameters:         santalucia_1998 - {notes['nn_reference']}", printed)
        self.assertIn("Salt model:             monovalent_equivalent (" + notes["salt_model_note"] + ")", printed)

    def test_every_engine_field_of_the_config_is_accepted(self):
        config = {"tm_method": "salt_adjusted", "terminal_window": 4, "require_thermodynamic_tm": False,
                  "top_pairs": 3, "max_pair_candidates": 40,
                  "thermodynamics": {"nn_parameter_set": "santalucia_2004", "salt_model": "na_only",
                                     "dna_concentration_mode": "duplex", "temperature_reference_C": 37.0},
                  "primer": {"min_length": 19, "max_length": 24, "min_tm": 55.0, "include_symmetry_correction": False}}
        view = call("run_primers", target_start=200, target_end=800, config=config)
        expected = ProfessionalPrimerConfig(
            tm_method="salt_adjusted", terminal_window=4, require_thermodynamic_tm=False, top_pairs=3,
            max_pair_candidates=40,
            thermodynamics=ThermodynamicConfig(nn_parameter_set="santalucia_2004", salt_model="na_only",
                                               temperature_reference_C=37.0),
            primer=PrimerDesignConfig(min_length=19, max_length=24, min_tm=55.0, include_symmetry_correction=False))
        self.assertEqual(view["data"], design_view(api.design_primers(record(), 199, 800, config=expected).data))
        self.assertEqual(view["parameters"]["config"], to_jsonable(expected))

    def test_the_target_errors_are_the_terminals(self):
        from ui import primer_menu

        length = record().length
        for first, last in ((0, 10), (50, 10), (1, length + 1), (-3, 10)):
            with self.subTest(first=first, last=last):
                _, printed = terminal(lambda: primer_menu._primer_ui_read_target(record_dna()),
                                      [str(first), str(last)])
                error = error_of("run_primers", target_start=first, target_end=last)
                self.assertEqual(error["kind"], "input")
                self.assertEqual(error["message"], f"Positions must satisfy 1 <= start <= end <= {length}.")
                self.assertIn(f"ERROR: {error['message']}", printed)
        for bad in ("10", 10.5, True):
            self.assertEqual(error_of("run_primers", target_start=bad, target_end=20),
                             {"kind": "input", "message": "Positions must be whole numbers."})
        # A target the engine refuses (min length) reports the engine's own words.
        with self.assertRaises(ValueError) as expected:
            api.design_primers(record(), 0, 10, config=ProfessionalPrimerConfig(top_pairs=0))
        self.assertEqual(error_of("run_primers", target_start=1, target_end=10, config={"top_pairs": 0}),
                         {"kind": "input", "message": str(expected.exception)})

    def test_unknown_and_invalid_settings_are_input_errors_naming_the_key(self):
        for config, message in (
            ({"melting": 1}, "Unknown primer setting: melting."),
            ({"thermodynamics": {"sodium": 50.0}}, "Unknown primer setting: thermodynamics.sodium."),
            ({"primer": {"min_len": 18}}, "Unknown primer setting: primer.min_len."),
            ({"thermodynamics": {"sodium_mM": "50"}}, "thermodynamics.sodium_mM must be a number."),
            ({"thermodynamics": {"sodium_mM": True}}, "thermodynamics.sodium_mM must be a number."),
            ({"top_pairs": 2.5}, "top_pairs must be a whole number."),
            ({"tm_method": 3}, "tm_method must be text."),
            ({"require_thermodynamic_tm": "yes"}, "require_thermodynamic_tm must be true or false."),
            ({"thermodynamics": 5}, "thermodynamics must be an object of settings."),
            ("wallace", "The settings must be an object."),
        ):
            with self.subTest(config=config):
                self.assertEqual(error_of("run_primers", target_start=1, target_end=100, config=config),
                                 {"kind": "input", "message": message})
        # Values the engine itself refuses keep the engine's words.
        for config, expected in (
            ({"thermodynamics": {"sodium_mM": 0.0}}, lambda: ThermodynamicConfig(sodium_mM=0.0).validate()),
            ({"tm_method": "wobble"}, lambda: ProfessionalPrimerConfig(tm_method="wobble").validate()),
            ({"thermodynamics": {"salt_model": "foo"}}, lambda: ThermodynamicConfig(salt_model="foo").validate()),
        ):
            with self.subTest(config=config), self.assertRaises(ValueError) as raised:
                expected()
            self.assertEqual(error_of("run_primers", target_start=1, target_end=100, config=config),
                             {"kind": "input", "message": str(raised.exception)})

    def test_no_record_and_a_protein_record_are_input_errors(self):
        session_module.reset()
        self.assertEqual(error_of("run_primers")["kind"], "input")
        start(">p\nMKKLLPTAAAGLLLLAAQPAMA\n", "protein.fasta")
        with self.assertRaises(ValueError) as expected:
            api.design_primers(record())
        self.assertEqual(error_of("run_primers"), {"kind": "input", "message": str(expected.exception)})

    def test_an_rna_record_is_designed_on_as_dna_like_the_terminal(self):
        from ui import primer_menu

        text = ">rna\n" + ("ACGUGCAUGCAUCGAUCGGAUCCGAUAGCUAGCUAGCAUGGCAUCGAUCGAUGCUAGCAUCG" * 4) + "\n"
        start(text, "rna.fasta")
        view = call("run_primers", target_start=1, target_end=200)
        dna = record().sequence.replace("U", "T")
        shown, _ = terminal(lambda: primer_menu._primer_ui_design(dna, 0, 200, None), ["", "", "", "", ""])
        self.assertEqual(view["data"], design_view(shown))
        self.assertTrue(view["warnings"])

    def test_pipeline_and_session_keep_one_result(self):
        call("run_primers", target_start=200, target_end=800)
        view = call("run_primers", target_start=200, target_end=600)
        stored = session_module.session.pipeline.results["primer"]
        self.assertEqual(len(stored), 1)
        self.assertIs(stored[0], session_module.session.results[view["result_id"]])
        self.assertEqual([key for key in session_module.session.results if key.startswith("primer-")],
                         [view["result_id"]])

    def test_the_view_is_bounded_and_the_lists_page(self):
        view = call("run_primers", target_start=1, target_end=2000,
                    config={"top_pairs": 6, "max_pair_candidates": 80, "primer": {"max_amplicon_length": 2000,
                                                                                    "optimal_amplicon_length": 900}})
        bounded(self, view["data"])
        expected = api.design_primers(record(), 0, 2000, config=ProfessionalPrimerConfig(
            top_pairs=6, primer=PrimerDesignConfig(max_amplicon_length=2000, optimal_amplicon_length=900))).data
        self.assertEqual(view["data"], design_view(expected))
        pairs = to_jsonable(expected.ranked_pairs)
        page = call("page", result_id=view["result_id"], field="ranked_pairs", offset=1, limit=2)
        self.assertEqual(page, {"items": pairs[1:3], "total": len(pairs)})
        longest = max(range(len(pairs)), key=lambda i: pairs[i]["pair"]["amplicon_length"])
        text = pairs[longest]["pair"]["amplicon_sequence"]
        self.assertGreater(len(text), SHOWN)
        shown = view["data"]["ranked_pairs"]["first"][longest]["pair"]["amplicon_sequence"]
        self.assertEqual(shown, {"total": len(text), "first": text[:SHOWN]})
        window = call("text_window", result_id=view["result_id"], field=f"ranked_pairs.{longest}.pair.amplicon_sequence",
                      start=len(text) - 10, length=100)
        self.assertEqual(window["text"], text[-10:])


class SiteTests(unittest.TestCase):
    def setUp(self):
        start()

    def test_the_site_list_equals_the_terminals(self):
        from ui import primer_menu

        data = call("primer_sites", enzyme="EcoRI")
        json.dumps(data)
        choices = restriction_site_choices(record_dna(), "EcoRI")
        self.assertEqual(data, {"enzyme": "EcoRI", "sites": to_jsonable(choices)})
        _, printed = terminal(lambda: primer_menu._primer_ui_restriction_site_design(record_dna(), None),
                              ["EcoRI", "0"])
        for number, item in enumerate(data["sites"], 1):
            # The terminal shows the 1-based start and end of the site and "cut after" the top-strand boundary.
            self.assertIn(f"[{number}] Position {item['site_start'] + 1}-{item['site_end']}  "
                          f"{item['site_sequence']}  (cut after {item['top_cut']})", printed)
        self.assertEqual((data["sites"][0]["site_start"], data["sites"][0]["site_end"]), (395, 401))

    def test_every_enzyme_of_both_databases_in_any_case(self):
        self.assertEqual(call("primer_sites", enzyme="ecori")["enzyme"], "EcoRI")
        self.assertEqual(call("primer_sites", enzyme="  HINDIII ")["enzyme"], "HindIII")
        for name in list(TYPE_IIS_ENZYMES):
            expected = restriction_site_choices(record_dna(), name)
            if expected:
                self.assertEqual(call("primer_sites", enzyme=name.lower())["sites"], to_jsonable(expected))

    def test_the_refusals_are_the_terminals(self):
        from ui import primer_menu

        without = next(name for name in RESTRICTION_ENZYMES if not restriction_site_choices(record_dna(), name))
        for answer in ("NoSuchI", "", without):
            with self.subTest(answer=answer):
                _, printed = terminal(lambda: primer_menu._primer_ui_restriction_site_design(record_dna(), None),
                                      [answer])
                error = error_of("primer_sites", enzyme=answer)
                self.assertEqual(error["kind"], "input")
                self.assertIn(f"ERROR: {error['message']}", printed)
        self.assertEqual(error_of("primer_sites", enzyme=without)["message"],
                         f"{without} has no confirmed site in this sequence.")
        session_module.reset()
        self.assertEqual(error_of("primer_sites", enzyme="EcoRI")["kind"], "input")

    def test_the_design_equals_the_terminals_and_the_api(self):
        from ui import primer_menu

        sequence = record_dna()
        site = restriction_site_choices(sequence, "EcoRI")[0]["site_start"]
        view = call("run_primers_site", enzyme="EcoRI", site_start=site)
        json.dumps(view)
        self.assertEqual(view["module"], "primer")
        self.assertEqual(view["result_id"].split("-")[0], "primer_site")
        shown, _ = terminal(lambda: primer_menu._primer_ui_restriction_site_design(sequence, None),
                            ["ecori", "1", "", "1", "", "", "", ""])
        result = api.design_primers_for_restriction_site(record(), "EcoRI", site)
        self.assertEqual(to_jsonable(shown), to_jsonable(result.data))
        self.assertEqual(view["data"], design_view(result.data, SITE_PATHS))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertEqual(view["warnings"], result.warnings)
        self.assertEqual(view["limitations"], result.limitations)
        # Positions are the engine's, 0-based: the site 396-401 (1-based) starts at 395.
        self.assertEqual((view["data"]["site_start"], view["data"]["site_end"]), (395, 401))
        self.assertEqual(view["data"]["flank"], 300)
        self.assertEqual((view["data"]["forward_region"], view["data"]["reverse_region"]), ([95, 395], [401, 701]))

    def test_a_given_flank_and_conditions_equal_the_terminals_dialog(self):
        from ui import primer_menu

        sequence = record_dna()
        site = restriction_site_choices(sequence, "EcoRI")[0]["site_start"]
        config = {"tm_method": "salt_adjusted", "thermodynamics": {"sodium_mM": 150.0}}
        view = call("run_primers_site", enzyme="EcoRI", site_start=site, flank=120, config=config)
        shown, printed = terminal(lambda: primer_menu._primer_ui_restriction_site_design(sequence, None),
                                  ["EcoRI", "1", "120", "3", "150", "", "", ""])
        self.assertEqual(view["data"], design_view(shown, SITE_PATHS))
        self.assertEqual(view["data"]["flank"], 120)
        notes = view["data"]["thermodynamic_notes"]
        self.assertIn(f"Effective salt:        {notes['effective_salt_mM']:.3f} mM", printed)

    def test_the_site_list_of_the_digest_and_the_terminals_choices(self):
        # The sites the digest shows are the engine's cuts; the terminal's picker lists the confirmed sites of the
        # linear template, which for pUC19's EcoRI is the digest's one site, at the same 0-based start.
        digest = call("run_digest", enzymes=["EcoRI"], topology="linear")
        starts = [cut["site_position_0based"] for cut in digest["data"]["cuts"]["first"]]
        self.assertEqual(starts, [item["site_start"] for item in call("primer_sites", enzyme="EcoRI")["sites"]])

    def test_the_errors_are_the_terminals_and_the_engines(self):
        from ui import primer_menu

        site = restriction_site_choices(record_dna(), "EcoRI")[0]["site_start"]
        _, printed = terminal(lambda: primer_menu._primer_ui_restriction_site_design(record_dna(), None),
                              ["EcoRI", "1", "many"])
        error = error_of("run_primers_site", enzyme="EcoRI", site_start=site, flank="many")
        self.assertEqual(error, {"kind": "input", "message": "The flank must be a whole number of bases."})
        self.assertIn(f"ERROR: {error['message']}", printed)
        self.assertEqual(error_of("run_primers_site", enzyme="EcoRI", site_start=site, flank=2.5)["message"],
                         "The flank must be a whole number of bases.")
        for kwargs in ({"site_start": 0}, {"site_start": site, "flank": 5}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError) as raised:
                api.design_primers_for_restriction_site(record(), "EcoRI", **{
                    "site_start": kwargs["site_start"], **({"flank": kwargs["flank"]} if "flank" in kwargs else {})})
            self.assertEqual(error_of("run_primers_site", enzyme="EcoRI", **kwargs),
                             {"kind": "input", "message": str(raised.exception)})
        self.assertEqual(error_of("run_primers_site", enzyme="NoSuchI", site_start=site),
                         {"kind": "input", "message": "Unknown restriction enzyme: NoSuchI."})
        self.assertEqual(error_of("run_primers_site", enzyme="EcoRI", site_start="395")["message"],
                         "The site start must be a whole number.")
        self.assertEqual(error_of("run_primers_site", enzyme="EcoRI", site_start=site, config={"x": 1})["message"],
                         "Unknown primer setting: x.")

    def test_pipeline_slot_is_shared_with_the_design_and_the_session_keeps_both(self):
        site = restriction_site_choices(record_dna(), "EcoRI")[0]["site_start"]
        design = call("run_primers", target_start=200, target_end=800)
        around = call("run_primers_site", enzyme="EcoRI", site_start=site)
        # The terminal stores both under the pipeline's "primer"; the bridge keeps the newest only.
        stored = session_module.session.pipeline.results["primer"]
        self.assertEqual(len(stored), 1)
        self.assertIs(stored[0], session_module.session.results[around["result_id"]])
        self.assertIn(design["result_id"], session_module.session.results)
        self.assertIn(around["result_id"], session_module.session.results)
        again = call("run_primers_site", enzyme="EcoRI", site_start=site, flank=100)
        self.assertEqual([key for key in session_module.session.results if key.startswith("primer_site-")],
                         [again["result_id"]])
        self.assertIn(design["result_id"], session_module.session.results)

    def test_the_digests_page(self):
        site = restriction_site_choices(record_dna(), "EcoRI")[0]["site_start"]
        view = call("run_primers_site", enzyme="EcoRI", site_start=site)
        bounded(self, view["data"])
        expected = to_jsonable(api.design_primers_for_restriction_site(record(), "EcoRI", site).data)
        page = call("page", result_id=view["result_id"], field="amplicon_digests", offset=2, limit=3)
        self.assertEqual(page, {"items": expected["amplicon_digests"][2:5], "total": len(expected["amplicon_digests"])})
        page = call("page", result_id=view["result_id"], field="report.ranked_pairs", offset=0, limit=2)
        self.assertEqual(page["items"], expected["report"]["ranked_pairs"][:2])


class SinglePrimerTests(unittest.TestCase):
    def test_equals_the_terminals_analysis_and_the_api(self):
        from ui import primer_menu

        session_module.reset()  # a single primer needs no record
        view = call("analyze_primer", sequence=PRIMER)
        json.dumps(view)
        self.assertEqual(view["module"], "primer_single")
        self.assertEqual(view["result_id"].split("-")[0], "primer_single")
        shown, _ = terminal(primer_menu._primer_ui_single_analysis, [PRIMER, "1", "", "", "", ""])
        result = api.analyze_primer(PRIMER)
        self.assertEqual(view["data"], to_jsonable(shown))
        self.assertEqual(view["data"], to_jsonable(result.data))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertEqual(view["limitations"], result.limitations)
        self.assertEqual(call("run_primer_single", sequence=PRIMER)["data"], view["data"])

    def test_the_conditions_equal_the_terminals_dialog_for_every_tm_model(self):
        from ui import primer_menu

        config = {"sodium_mM": 100.0, "magnesium_mM": 2.0, "dntp_mM": 0.4, "primer_nM": 500.0}
        view = call("analyze_primer", sequence=PRIMER.lower(), config=config)
        for choice, field in (("1", "nearest_neighbor_tm"), ("2", "wallace_tm"), ("3", "salt_adjusted_tm")):
            with self.subTest(choice=choice):
                shown, _ = terminal(primer_menu._primer_ui_single_analysis,
                                    [PRIMER, choice, "100", "2.0", "0.4", "500"])
                self.assertEqual(shown["tm" if choice != "1" else field], view["data"][field])
                for name in ("sequence", "length", "gc_percent", "gc_clamp", "max_homopolymer",
                             "max_tandem_repeat_copies", "hairpin", "self_dimer"):
                    self.assertEqual(to_jsonable(shown[name]), view["data"][name], name)
        self.assertEqual(view["parameters"]["conditions"]["sodium_mM"], 100.0)

    def test_every_thermodynamic_field_is_accepted(self):
        config = {"sodium_mM": 60.0, "magnesium_mM": 1.0, "dntp_mM": 0.1, "primer_nM": 300.0,
                  "dna_concentration_mode": "duplex", "temperature_reference_C": 37.0,
                  "salt_model": "na_only", "nn_parameter_set": "santalucia_2004"}
        view = call("analyze_primer", sequence=PRIMER, config=config)
        self.assertEqual(view["data"], to_jsonable(api.analyze_primer(PRIMER, config=ThermodynamicConfig(**config)).data))

    def test_the_errors_are_the_terminals_and_the_engines(self):
        from ui import primer_menu

        _, printed = terminal(primer_menu._primer_ui_single_analysis, [""])
        error = error_of("analyze_primer", sequence="")
        self.assertEqual(error, {"kind": "input", "message": "Primer sequence is empty."})
        self.assertIn(f"ERROR: {error['message']}", printed)
        _, printed = terminal(primer_menu._primer_ui_single_analysis, ["ACGT-12"])
        error = error_of("analyze_primer", sequence="ACGT-12")
        self.assertEqual(error["kind"], "input")
        self.assertIn(f"ERROR: {error['message']}", printed)
        self.assertEqual(error_of("analyze_primer", sequence=12)["message"], "The primer must be text.")
        for config, message in (
            ({"sodium": 50}, "Unknown primer setting: sodium."),
            ({"tm_method": "wallace"}, "Unknown primer setting: tm_method."),
            ({"sodium_mM": "50"}, "sodium_mM must be a number."),
            ({"salt_model": 3}, "salt_model must be text."),
            (["sodium_mM"], "The settings must be an object."),
        ):
            with self.subTest(config=config):
                self.assertEqual(error_of("analyze_primer", sequence=PRIMER, config=config),
                                 {"kind": "input", "message": message})
        with self.assertRaises(ValueError) as raised:
            ThermodynamicConfig(sodium_mM=-1.0).validate()
        self.assertEqual(error_of("analyze_primer", sequence=PRIMER, config={"sodium_mM": -1.0}),
                         {"kind": "input", "message": str(raised.exception)})

    def test_it_is_kept_beside_the_designs_and_not_stored_in_the_pipeline_like_the_terminal(self):
        start()
        design = call("run_primers", target_start=200, target_end=800)
        single = call("analyze_primer", sequence=PRIMER)
        again = call("analyze_primer", sequence=PRIMER, config={"sodium_mM": 80.0})
        # The terminal's single-primer analysis never reaches the pipeline (it stores design reports only).
        self.assertNotIn("primer_single", session_module.session.pipeline.results)
        self.assertEqual([key for key in session_module.session.results if key.startswith("primer_single-")],
                         [again["result_id"]])
        self.assertNotIn(single["result_id"], session_module.session.results)
        self.assertIn(design["result_id"], session_module.session.results)


if __name__ == "__main__":
    unittest.main()


class BindingSitesTests(unittest.TestCase):
    """The binding sites of the top pairs: `api.binding_features`, 1-based inclusive, for the page's sequence strip."""

    def setUp(self):
        start()

    def test_equal_the_apis_binding_features_of_the_stored_design(self):
        view = call("run_primers", target_start=380, target_end=480)
        self.assertGreater(view["data"]["ranked_pairs"]["total"], 1)
        stored = session_module.session.results[view["result_id"]]
        expected = api.binding_features("primer", stored.data, top_n=5)
        data = call("primer_binding_sites", result_id=view["result_id"])
        json.dumps(data)
        self.assertEqual(data, {"features": to_jsonable(expected)})
        self.assertEqual(len(data["features"]), 10)
        first = stored.data.ranked_pairs[0].pair
        self.assertEqual((data["features"][0]["name"], data["features"][0]["start"], data["features"][0]["end"]),
                         ("pair 1 forward primer", first.forward.start + 1, first.forward.end))
        self.assertEqual(call("primer_binding_sites", result_id=view["result_id"], top_n=2),
                         {"features": to_jsonable(api.binding_features("primer", stored.data, top_n=2))})

    def test_a_design_around_a_site_and_the_empty_design(self):
        site = restriction_site_choices(record_dna(), "EcoRI")[0]["site_start"]
        around = call("run_primers_site", enzyme="EcoRI", site_start=site)
        stored = session_module.session.results[around["result_id"]]
        self.assertEqual(call("primer_binding_sites", result_id=around["result_id"]),
                         {"features": to_jsonable(api.binding_features("primer", stored.data, top_n=5))})
        none = call("run_primers", target_start=396, target_end=447)
        self.assertEqual(call("primer_binding_sites", result_id=none["result_id"]), {"features": []})

    def test_the_errors(self):
        single = call("analyze_primer", sequence=PRIMER)
        self.assertEqual(error_of("primer_binding_sites", result_id=single["result_id"])["kind"], "input")
        self.assertEqual(error_of("primer_binding_sites", result_id="primer-99")["message"],
                         "No result with id primer-99.")
        design = call("run_primers", target_start=380, target_end=480)
        self.assertEqual(error_of("primer_binding_sites", result_id=design["result_id"], top_n=0)["message"],
                         "The number of pairs must be a whole number from 1 to 100.")
