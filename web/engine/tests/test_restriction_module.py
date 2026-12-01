# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Restriction & cloning bridge: the terminal's restriction and cloning dialogs, the engine's data.

Every bridge function is compared with what the terminal's own dialog computes and returns for the same input
(the dialogs are driven with scripted answers), and with the `core.api` result it wraps.
"""

import ast
import builtins
import contextlib
import copy
import io
import json
import random
import re
import unittest
from pathlib import Path
from unittest import mock

from analyses.restriction import get_gel_band_prediction, type_iis_cut_offsets
from core import api
from core.report import to_jsonable
from data.restriction_enzymes import (
    ENZYME_DATABASE_VERSION,
    RESTRICTION_ENZYMES,
    TYPE_IIS_DATABASE_VERSION,
    TYPE_IIS_ENZYMES,
)
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import handle

ROOT = Path(__file__).resolve().parents[3]
PUC19 = ROOT / "data" / "examples" / "pUC19.fasta"
SHOWN = 500


def _menu_pair():
    """VECTOR and INSERT of tests/test_rendered_menus.py (the cloning dialogs' pair), read from that file, and the
    suite's deterministic DNA generator (tests/_support.py; both files are parsed, not imported, because this suite's
    own `tests` package would shadow the repository's)."""
    namespace = {}
    support = ast.parse((ROOT / "tests" / "_support.py").read_text(encoding="utf-8"))
    maker = next(node for node in support.body if isinstance(node, ast.FunctionDef) and node.name == "deterministic_dna")
    exec(compile(ast.Module([maker], []), "_support.py", "exec"), namespace)
    menus = ast.parse((ROOT / "tests" / "test_rendered_menus.py").read_text(encoding="utf-8"))
    wanted = ("DNA", "VECTOR", "INSERT")
    for node in menus.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1 and getattr(node.targets[0], "id", None) in wanted:
            exec(compile(ast.Module([node], []), "test_rendered_menus.py", "exec"), namespace)
    return namespace["VECTOR"], namespace["INSERT"], namespace["deterministic_dna"]


VECTOR, INSERT, long_dna = _menu_pair()

# What the bridge reshapes into {"total", "first"} (paths; "*" stands for every item of a list or dict).
ANALYSIS_LISTS = [
    "restriction_map", "enzyme_results.*.sites", "digest.cuts", "digest.cut_positions", "digest.fragments",
    "digest.possible_cuts", "gel_bands", "internal_sites.*.positions", "sequence_status.ambiguous_positions",
    "sequence_status.invalid_positions",
]
ANALYSIS_TEXTS = ["sequence_status.sequence"]
DIGEST_LISTS = ["cuts", "cut_positions", "fragments", "possible_cuts"]
SITE_LISTS = ["sites", "possible_sites", "site_matches"]
VALIDATION_LISTS = ["invalid_positions", "invalid_symbols", "ambiguous_symbols"]


def planner_lists():
    lists = strategy_lists("best.") + strategy_lists("strategies.*.") + strategy_lists("valid_strategies.*.")
    lists += ["strategies", "valid_strategies"]
    lists += [f"diagnostics.{molecule}.enzyme_diagnostics.*.{name}" for molecule in ("vector", "insert")
              for name in ("sites", "possible_sites")]
    lists += [f"{molecule}_validation.{name}" for molecule in ("vector", "insert") for name in VALIDATION_LISTS]
    return lists


def strategy_lists(prefix=""):
    """The lists of one strategy record that grow with a molecule (relative to `prefix`)."""
    paths = []
    for molecule in ("vector", "insert"):
        for side in ("left", "right"):
            paths += [f"{molecule}_definition.{side}_analysis.{name}" for name in SITE_LISTS]
        paths.append(f"{molecule}_internal_sites.additional_sites")
        paths += [f"digest.{molecule}.{name}" for name in ("cuts", "unique_cut_positions", "fragments")]
    return [prefix + path for path in paths]


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    if "error" in reply:
        raise AssertionError(reply["error"])
    return reply["ok"]


def error_of(fn, **args):
    return handle({"id": 1, "fn": fn, "args": args})["error"]


def load(name, text):
    return call("load_text", filename=name, text=text)["records"]


def start(text=None, name="pUC19.fasta"):
    session_module.reset()
    load(name, text if text is not None else PUC19.read_text(encoding="utf-8"))
    call("select_record", index=0)


def start_cloning():
    """pUC19 selected, the menu pair as two more records in two more files (indexes 0-based: 0, 1, 2)."""
    start()
    load("vector.fasta", f">vector\n{VECTOR}\n")
    load("insert.fasta", f">insert\n{INSERT}\n")


def shaped(expected, lists=(), texts=()):
    """A copy of the engine's data with `lists` and `texts` replaced as the view replaces them."""

    def walk(node, parts, convert):
        if not parts:
            return convert(node)
        head, rest = parts[0], parts[1:]
        if head == "*":
            if isinstance(node, dict):
                return {key: walk(value, rest, convert) for key, value in node.items()}
            return [walk(value, rest, convert) for value in node]
        if isinstance(node, dict) and node.get(head) is not None:
            return {**node, head: walk(node[head], rest, convert)}
        return node

    def first(value):
        return {"total": len(value), "first": value[:SHOWN]}

    expected = copy.deepcopy(expected)
    for path in list(lists) + list(texts):
        expected = walk(expected, path.split("."), first)
    return expected


def terminal(dialog, answers):
    """Run one of the terminal's dialogs with scripted answers: (what it returns, what it printed)."""
    pending = iter(answers)

    def answer(prompt=""):
        try:
            return next(pending)
        except StopIteration:
            raise AssertionError(f"The dialog asked for more input: {prompt!r}") from None

    out = io.StringIO()
    with mock.patch.object(builtins, "input", answer), contextlib.redirect_stdout(out):
        result = dialog()
    return result, out.getvalue()


def bounded(testcase, value, path="data"):
    if isinstance(value, dict):
        for key, item in value.items():
            bounded(testcase, item, f"{path}.{key}")
    elif isinstance(value, list):
        testcase.assertLessEqual(len(value), SHOWN, path)
        for index, item in enumerate(value):
            bounded(testcase, item, f"{path}.{index}")
    elif isinstance(value, str):
        testcase.assertLessEqual(len(value), SHOWN, path)


def random_dna(length):
    """Uniform pseudo-random DNA (the suite generator repeats its sizes too often for many distinct bands)."""
    return "".join(random.Random(7).choices("ACGT", k=length))


def record_dna(index=0):
    return session_module.session.records[index].sequence


class EnzymeListTests(unittest.TestCase):
    def test_lists_equal_the_engines_database(self):
        data = call("enzymes")
        json.dumps(data)
        self.assertEqual(data["database_version"], ENZYME_DATABASE_VERSION)
        self.assertEqual(data["type_iis_database_version"], TYPE_IIS_DATABASE_VERSION)
        self.assertEqual([item["name"] for item in data["type_ii"]], list(RESTRICTION_ENZYMES))
        self.assertEqual([item["name"] for item in data["type_iis"]], list(TYPE_IIS_ENZYMES))
        for item in data["type_ii"] + data["type_iis"]:
            entry = {**RESTRICTION_ENZYMES, **TYPE_IIS_ENZYMES}[item["name"]]
            with self.subTest(enzyme=item["name"]):
                self.assertEqual(item["recognition_sequence"], entry["recognition_sequence"])
                self.assertEqual((item["cut_top"], item["cut_bottom"]), (entry["cut_top"], entry["cut_bottom"]))
                self.assertEqual((item["overhang_type"], item["overhang_length"], item["is_blunt"]),
                                 (entry["overhang_type"], entry["overhang_length"], entry["is_blunt"]))
                self.assertEqual(item["methylation_note"], entry.get("methylation_note"))

    def test_the_lists_are_what_the_terminal_prints(self):
        from ui import restriction_menu

        _, plain = terminal(lambda: restriction_menu._synapse_ui_select_enzymes(), ["0"])
        _, with_iis = terminal(lambda: restriction_menu._synapse_ui_select_enzymes(
            allow_all=False, minimum=1, include_type_iis=True), ["0"])
        data = call("enzymes")
        printed = re.findall(r"^\s*(\d+)\. (\S+)\s+([A-Z]+)(?:\((\d+)/(\d+)\))?$", with_iis, re.MULTILINE)
        self.assertEqual([name for _, name, *_ in printed], [item["name"] for item in data["type_ii"] + data["type_iis"]])
        self.assertEqual([number for number, *_ in printed],
                         [str(i) for i in range(1, len(data["type_ii"]) + len(data["type_iis"]) + 1)])
        # The Type II list of the overview, map and report is the first part of the digest's list.
        self.assertEqual(len(re.findall(r"^\s*\d+\. \S+\s+[A-Z]+$", plain, re.MULTILINE)), len(data["type_ii"]))
        for number, name, site, top, bottom in printed:
            item = next(entry for entry in data["type_ii"] + data["type_iis"] if entry["name"] == name)
            self.assertEqual(item["recognition_sequence"], site)
            if name in TYPE_IIS_ENZYMES:
                self.assertEqual(item["cut_offsets"], [int(top), int(bottom)])
                self.assertEqual(item["cut_offsets"], list(type_iis_cut_offsets(TYPE_IIS_ENZYMES[name])))
            else:
                self.assertIsNone(item.get("cut_offsets"))


class RestrictionAnalysisTests(unittest.TestCase):
    def setUp(self):
        start()

    def test_overview_equals_the_terminals_overview_and_the_api(self):
        from ui import restriction_menu

        view = call("run_restriction_analysis", enzymes=["EcoRI", "HindIII"], topology="circular")
        json.dumps(view)
        self.assertEqual(view["module"], "restriction")
        self.assertEqual(view["result_id"].split("-")[0], "restriction_analysis")
        analysis, _ = terminal(lambda: restriction_menu._restriction_overview_ui(
            record_dna(), topology="circular"), ["EcoRI,HindIII", "", ""])
        result = api.restriction_analysis(session_module.session.records[0], ["EcoRI", "HindIII"],
                                          topology="circular")
        self.assertEqual(to_jsonable(analysis), to_jsonable(result.data))
        self.assertEqual(view["data"], shaped(to_jsonable(result.data), ANALYSIS_LISTS, ANALYSIS_TEXTS))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertEqual(view["parameters"]["enzyme_database_version"], ENZYME_DATABASE_VERSION)
        self.assertEqual(view["limitations"], result.limitations)
        self.assertEqual([f["length"] for f in view["data"]["digest"]["fragments"]["first"]], [51, 2635])

    def test_report_with_all_enzymes_equals_the_terminals_report(self):
        from ui import restriction_menu

        view = call("run_restriction_analysis")
        analysis, _ = terminal(lambda: restriction_menu._restriction_complete_report_ui(
            record_dna(), topology="circular"), ["ALL", "", ""])
        self.assertEqual(view["data"], shaped(to_jsonable(analysis), ANALYSIS_LISTS, ANALYSIS_TEXTS))
        self.assertIsNone(view["parameters"]["enzymes"])
        self.assertEqual(view["parameters"]["topology"], "circular")

    def test_the_map_equals_the_terminals_map(self):
        from ui import restriction_menu

        view = call("run_restriction_analysis", enzymes=["EcoRI", "HindIII", "PstI"], topology="linear")
        sites, _ = terminal(lambda: restriction_menu._restriction_map_ui(record_dna(), topology="circular"),
                            ["EcoRI,HindIII,PstI", "1", ""])
        self.assertEqual(view["data"]["topology"], "linear")
        self.assertEqual(view["data"]["restriction_map"], {"total": len(sites), "first": to_jsonable(sites)})

    def test_the_record_topology_is_the_default(self):
        self.assertEqual(call("run_restriction_analysis", enzymes=["EcoRI"])["data"]["topology"], "circular")
        self.assertEqual(call("run_restriction_analysis", enzymes=["EcoRI"], topology="linear")["data"]["topology"],
                         "linear")
        self.assertEqual(error_of("run_restriction_analysis", topology="ring")["message"],
                         "Topology must be 'linear' or 'circular'.")

    def test_unknown_and_type_iis_enzymes_are_refused_in_the_engines_words(self):
        self.assertEqual(error_of("run_restriction_analysis", enzymes=["FooI"]),
                         {"kind": "input", "message": "Unknown restriction enzyme(s): FooI"})
        # The terminal offers Type IIS enzymes in the digest only.
        self.assertEqual(error_of("run_restriction_analysis", enzymes=["EcoRI", "BsaI"])["message"],
                         "Unknown restriction enzyme(s): BsaI")

    def test_an_rna_record_is_an_input_error(self):
        start(">rna\nACGUACGUGAAUUCACGUAC\n", "rna.fasta")
        with self.assertRaises(ValueError) as expected:
            api.restriction_analysis(session_module.session.records[0], ["EcoRI"])
        error = error_of("run_restriction_analysis", enzymes=["EcoRI"])
        self.assertEqual(error, {"kind": "input", "message": str(expected.exception)})
        self.assertIn("RNA", error["message"])

    def test_no_record_is_an_input_error(self):
        session_module.reset()
        self.assertEqual(error_of("run_restriction_analysis")["kind"], "input")

    def test_the_view_is_bounded_and_the_lists_page(self):
        start(f">long\n{long_dna(30_000)}\n", "long.fasta")
        view = call("run_restriction_analysis", topology="linear")
        bounded(self, view["data"])
        record = session_module.session.records[0]
        expected = to_jsonable(api.restriction_analysis(record, topology="linear").data)
        self.assertGreater(len(expected["restriction_map"]), SHOWN)
        self.assertEqual(view["data"], shaped(expected, ANALYSIS_LISTS, ANALYSIS_TEXTS))
        page = call("page", result_id=view["result_id"], field="restriction_map", offset=SHOWN, limit=SHOWN)
        self.assertEqual(page, {"items": expected["restriction_map"][SHOWN:2 * SHOWN],
                                "total": len(expected["restriction_map"])})
        busiest = max(expected["enzyme_results"], key=lambda name: len(expected["enzyme_results"][name]["sites"]))
        page = call("page", result_id=view["result_id"], field=f"enzyme_results.{busiest}.sites", offset=0, limit=3)
        self.assertEqual(page["items"], expected["enzyme_results"][busiest]["sites"][:3])
        window = call("text_window", result_id=view["result_id"], field="sequence_status.sequence", start=29_990,
                      length=100)
        self.assertEqual(window["text"], expected["sequence_status"]["sequence"][29_990:])

    def test_pipeline_and_session_keep_one_result(self):
        call("run_restriction_analysis", enzymes=["EcoRI"])
        view = call("run_restriction_analysis", enzymes=["HindIII"])
        stored = session_module.session.pipeline.results["restriction"]
        self.assertEqual(len(stored), 1)
        self.assertIs(stored[0], session_module.session.results[view["result_id"]])
        self.assertEqual([key for key in session_module.session.results if key.startswith("restriction_analysis-")],
                         [view["result_id"]])


class DigestTests(unittest.TestCase):
    def setUp(self):
        start()

    def test_puc19_ecori_hindiii_gives_51_and_2635_bp(self):
        # Guide step 5: EcoRI + HindIII cut pUC19 into 51 bp and 2,635 bp.
        view = call("run_digest", enzymes=["EcoRI", "HindIII"], topology="circular")
        json.dumps(view)
        data = view["data"]
        self.assertEqual(view["module"], "restriction")
        self.assertEqual(view["result_id"].split("-")[0], "restriction")
        self.assertEqual([f["length"] for f in data["fragments"]["first"]], [51, 2635])
        self.assertEqual([(band["size"], band["copies"]) for band in data["gel_bands"]["first"]],
                         [(2635, 1), (51, 1)])

    def test_equals_the_terminals_digest_and_gel_and_the_api(self):
        from ui import restriction_menu

        view = call("run_digest", enzymes=["EcoRI", "HindIII"], topology="circular")
        shown, _ = terminal(lambda: restriction_menu._restriction_digest_gel_ui(record_dna(), topology="circular"),
                            ["EcoRI,HindIII", "", ""])
        result = api.restriction_digest(session_module.session.records[0], ["EcoRI", "HindIII"], topology="circular")
        self.assertEqual(to_jsonable(shown["digest"]), to_jsonable(result.data))
        bands = to_jsonable(shown["gel_bands"])
        self.assertEqual(bands, to_jsonable(get_gel_band_prediction(result.data)))
        data = view["data"]
        self.assertEqual(data["gel_bands"], {"total": len(bands), "first": bands})
        rest = {key: value for key, value in data.items() if key not in ("gel_bands", "type_iis_cuts", "methylation_notes")}
        self.assertEqual(rest, shaped(to_jsonable(result.data), DIGEST_LISTS))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertEqual(view["parameters"], {"enzymes": ["EcoRI", "HindIII"], "topology": "circular",
                                              "include_possible": False,
                                              "enzyme_database_version": ENZYME_DATABASE_VERSION})
        self.assertEqual(view["limitations"], result.limitations)

    def test_type_iis_enzymes_and_their_cut_table(self):
        from ui import restriction_menu

        view = call("run_digest", enzymes=["EcoRI", "BsaI"], topology="circular")
        shown, printed = terminal(lambda: restriction_menu._restriction_digest_gel_ui(record_dna(), topology="circular"),
                                  ["EcoRI,BsaI", "", ""])
        result = api.restriction_digest(session_module.session.records[0], ["EcoRI", "BsaI"], topology="circular")
        data = view["data"]
        self.assertEqual(data["cuts"]["first"], to_jsonable(result.data["cuts"]))
        iis = [cut for cut in to_jsonable(shown["digest"]["cuts"]) if "strand" in cut]
        self.assertEqual(len(iis), 1)
        self.assertEqual(data["type_iis_cuts"], {"total": 1, "first": iis})
        self.assertIn("TYPE IIS CUTS", printed)
        # The terminal's table: 1-based site, "after N" cut positions, the top-strand overhang.
        cut = iis[0]
        self.assertIn(f"{cut['site_position_1based']}", printed)
        self.assertIn(f"after {cut['top_cut_0based']}", printed)
        self.assertEqual(cut["cut_info"]["overhang"], "ACCG")

    def test_methylation_notes_of_the_chosen_enzymes(self):
        from data.restriction_enzymes import get_restriction_enzyme

        data = call("run_digest", enzymes=["EcoRI", "XbaI", "ClaI", "BsaI"])["data"]
        expected = {name: get_restriction_enzyme(name)["methylation_note"] for name in ("XbaI", "ClaI")}
        self.assertEqual(data["methylation_notes"], expected)
        self.assertEqual(call("run_digest", enzymes=["EcoRI"])["data"]["methylation_notes"], {})

    def test_possible_sites_and_topology(self):
        text = ">amb\nAAAAAAGAATTCAAAAAAAAAAAAAAGANTTCAAAAAAAAAA\n"
        start(text, "amb.fasta")
        view = call("run_digest", enzymes=["EcoRI"], include_possible=True, topology="linear")
        result = api.restriction_digest(session_module.session.records[0], ["EcoRI"], topology="linear",
                                        include_possible=True)
        self.assertEqual(view["data"]["cuts"]["first"], to_jsonable(result.data["cuts"]))
        self.assertEqual(view["parameters"]["include_possible"], True)
        plain = call("run_digest", enzymes=["EcoRI"], topology="linear")["data"]
        self.assertEqual(plain["possible_cuts"]["total"], 1)
        self.assertEqual(plain["cuts"]["total"], 1)

    def test_unknown_enzyme_is_refused_in_the_engines_words(self):
        self.assertEqual(error_of("run_digest", enzymes=["EcoRI", "FooI"]),
                         {"kind": "input", "message": "Unknown restriction enzyme(s): FooI"})

    def test_at_least_one_enzyme_like_the_terminal(self):
        self.assertEqual(error_of("run_digest", enzymes=[]),
                         {"kind": "input", "message": "Please select at least 1 enzyme(s)."})

    def test_an_rna_record_is_an_input_error(self):
        start(">rna\nACGUACGUGAAUUCACGUAC\n", "rna.fasta")
        with self.assertRaises(ValueError) as expected:
            api.restriction_digest(session_module.session.records[0], ["EcoRI"])
        self.assertEqual(error_of("run_digest", enzymes=["EcoRI"]),
                         {"kind": "input", "message": str(expected.exception)})

    def test_the_store_calls_run_restriction(self):
        view = call("run_restriction", enzymes=["EcoRI"])
        self.assertEqual(view["result_id"].split("-")[0], "restriction")
        self.assertEqual(view["data"]["fragment_count"], 1)

    def test_the_view_is_bounded_and_the_fragments_page(self):
        start(f">long\n{long_dna(60_000)}\n", "long.fasta")
        enzymes = ["AluI", "HaeIII", "MspI", "TaqI", "DpnI"]
        view = call("run_digest", enzymes=enzymes, topology="linear")
        bounded(self, view["data"])
        expected = to_jsonable(api.restriction_digest(session_module.session.records[0], enzymes,
                                                      topology="linear").data)
        self.assertGreater(len(expected["fragments"]), SHOWN)
        self.assertEqual(view["data"]["fragments"]["total"], len(expected["fragments"]))
        page = call("page", result_id=view["result_id"], field="fragments", offset=SHOWN, limit=5)
        self.assertEqual(page["items"], expected["fragments"][SHOWN:SHOWN + 5])
        bands = to_jsonable(get_gel_band_prediction(expected))
        self.assertEqual(view["data"]["gel_bands"], {"total": len(bands), "first": bands[:SHOWN]})


class PlannerTests(unittest.TestCase):
    def setUp(self):
        start_cloning()

    def test_best_and_top_strategies_equal_the_terminals_planner(self):
        from ui import cloning_menu

        view = call("run_cloning", vector_index=1, insert_index=2, top_n=5)
        json.dumps(view)
        self.assertEqual(view["module"], "cloning")
        self.assertEqual(view["result_id"].split("-")[0], "cloning")
        top, _ = terminal(lambda: cloning_menu._cloning_ui_automatic_planner(VECTOR, INSERT), ["2", "5", ""])
        best, _ = terminal(lambda: cloning_menu._cloning_ui_automatic_planner(VECTOR, INSERT), ["1", ""])
        result = api.plan_cloning(VECTOR, INSERT, top_n=5)
        data = view["data"]
        self.assertEqual(to_jsonable(top), to_jsonable(result.data))
        self.assertEqual(to_jsonable(best)["best"], to_jsonable(result.data)["best"])
        self.assertEqual(to_jsonable(best)["strategies"], to_jsonable(result.data)["strategies"][:1])
        lists = strategy_lists("best.") + strategy_lists("strategies.*.") + strategy_lists("valid_strategies.*.")
        lists += ["strategies", "valid_strategies"] + [f"vector_validation.{n}" for n in VALIDATION_LISTS] \
            + [f"insert_validation.{n}" for n in VALIDATION_LISTS]
        texts = ["vector_validation.sequence", "insert_validation.sequence"]
        added = ("design_reasons", "vector_record", "insert_record")
        rest = {key: value for key, value in data.items() if key not in added}
        self.assertEqual(rest, shaped(to_jsonable(result.data), lists, texts))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertEqual(view["parameters"], {"enzymes": None, "top_n": 5, "vector_topology": "linear",
                                              "insert_topology": "linear",
                                              "enzyme_database_version": ENZYME_DATABASE_VERSION})
        self.assertEqual(data["best"]["vector"]["left"]["enzyme"], "EcoRI")
        self.assertEqual(data["best"]["vector"]["right"]["enzyme"], "BamHI")
        self.assertEqual(data["strategies"]["total"], 5)

    def test_design_reasons_and_the_two_records(self):
        from analyses.cloning import get_design_reasons

        data = call("run_cloning", vector_index=1, insert_index=2)["data"]
        best = to_jsonable(api.plan_cloning(VECTOR, INSERT).data["best"])
        self.assertEqual(data["design_reasons"], to_jsonable(get_design_reasons(best)))
        self.assertEqual(data["vector_record"], {"index": 1, "identifier": "vector", "length": len(VECTOR),
                                                 "topology": "linear"})
        self.assertEqual(data["insert_record"], {"index": 2, "identifier": "insert", "length": len(INSERT),
                                                 "topology": "linear"})

    def test_a_circular_vector_from_any_file(self):
        view = call("run_cloning", vector_index=0, insert_index=2, top_n=3)
        self.assertEqual(view["parameters"]["vector_topology"], "circular")
        self.assertEqual(view["parameters"]["insert_topology"], "linear")
        record = session_module.session.records[0]
        result = api.plan_cloning(record, INSERT, top_n=3)
        rest = {key: value for key, value in view["data"].items() if key not in ("design_reasons", "vector_record",
                                                                                   "insert_record")}
        self.assertEqual(rest, shaped(to_jsonable(result.data), planner_lists(),
                                      ["vector_validation.sequence", "insert_validation.sequence"]))
        self.assertEqual(view["data"]["vector_record"]["topology"], "circular")

    def test_an_enzyme_subset(self):
        view = call("run_cloning", vector_index=1, insert_index=2, enzymes=["EcoRI", "BamHI"])
        result = api.plan_cloning(VECTOR, INSERT, ["EcoRI", "BamHI"])
        self.assertEqual(view["parameters"]["enzymes"], ["EcoRI", "BamHI"])
        self.assertEqual(view["data"]["evaluated_count"], result.data["evaluated_count"])

    def test_no_strategy_has_no_design_reasons(self):
        view = call("run_cloning", vector_index=1, insert_index=2, enzymes=["EcoRI"])
        result = api.plan_cloning(VECTOR, INSERT, ["EcoRI"])
        self.assertIsNone(result.data["best"])
        self.assertIsNone(view["data"]["best"])
        self.assertIsNone(view["data"]["design_reasons"])
        lists = ["diagnostics.vector.enzyme_diagnostics.*.sites", "diagnostics.insert.enzyme_diagnostics.*.sites",
                 "diagnostics.vector.enzyme_diagnostics.*.possible_sites",
                 "diagnostics.insert.enzyme_diagnostics.*.possible_sites"]
        self.assertEqual(view["data"]["diagnostics"],
                         shaped(to_jsonable(result.data), lists)["diagnostics"])
        self.assertEqual(view["data"]["diagnostics"]["vector"]["enzyme_diagnostics"][0]["sites"],
                         {"total": 1, "first": [401]})

    def test_the_inputs_are_checked(self):
        self.assertEqual(error_of("run_cloning", vector_index=1, insert_index=1)["message"],
                         "The insert must be another record than the vector.")
        self.assertEqual(error_of("run_cloning", vector_index=1, insert_index=9)["message"], "No record with index 9.")
        self.assertEqual(error_of("run_cloning", vector_index=-1, insert_index=2)["message"], "No record with index -1.")
        self.assertEqual(error_of("run_cloning", vector_index=1, insert_index=2, top_n=0),
                         {"kind": "input", "message": "Please enter a positive integer."})

    def test_an_unknown_enzyme_is_the_planners_own_status(self):
        # The planner does not raise for names it does not know; the engine reports NO_ENZYMES_AVAILABLE.
        result = api.plan_cloning(VECTOR, INSERT, ["FooI"])
        data = call("run_cloning", vector_index=1, insert_index=2, enzymes=["FooI"])["data"]
        self.assertEqual(data["status"], "NO_ENZYMES_AVAILABLE")
        self.assertEqual(data["diagnostics"], to_jsonable(result.data["diagnostics"]))
        self.assertEqual(error_of("run_cloning", vector_index=1, insert_index=2, enzymes="EcoRI")["message"],
                         "enzymes must be a list of enzyme names.")

    def test_an_rna_record_is_an_input_error_as_vector_and_as_insert(self):
        load("rna.fasta", ">rna\nACGUACGUGAAUUCACGUAC\n")
        rna = session_module.session.records[3]
        for vector, insert, label in ((3, 2, "vector"), (1, 3, "insert")):
            with self.subTest(rna_as=label):
                with self.assertRaises(ValueError) as expected:
                    api.plan_cloning(*[session_module.session.records[i] for i in (vector, insert)])
                error = error_of("run_cloning", vector_index=vector, insert_index=insert)
                self.assertEqual(error, {"kind": "input", "message": str(expected.exception)})
                self.assertIn("RNA", error["message"])
        self.assertEqual(rna.alphabet, "RNA")

    def test_the_view_is_bounded(self):
        bounded(self, call("run_cloning", vector_index=1, insert_index=2, top_n=500)["data"])

    def test_pipeline_and_session_keep_one_result_per_kind(self):
        first = call("run_cloning", vector_index=1, insert_index=2)
        second = call("run_cloning", vector_index=1, insert_index=2, top_n=2)
        design = call("run_cloning_design", vector_index=1, insert_index=2, vector_enzyme="EcoRI",
                      insert_enzyme="EcoRI")
        ids = list(session_module.session.results)
        self.assertNotIn(first["result_id"], ids)
        self.assertIn(second["result_id"], ids)
        self.assertIn(design["result_id"], ids)
        self.assertEqual(len(session_module.session.pipeline.results["cloning"]), 1)


class DesignTests(unittest.TestCase):
    def setUp(self):
        start_cloning()

    def test_equals_the_terminals_single_enzyme_analysis(self):
        from ui import cloning_menu

        view = call("run_cloning_design", vector_index=1, insert_index=2, vector_enzyme="EcoRI",
                    insert_enzyme="EcoRI")
        json.dumps(view)
        self.assertEqual(view["result_id"].split("-")[0], "cloning_design")
        shown, _ = terminal(lambda: cloning_menu._cloning_ui_single_enzyme(VECTOR, INSERT), ["1", "1", ""])
        result = api.design_cloning(VECTOR, INSERT, "EcoRI", "EcoRI")
        self.assertEqual(to_jsonable(shown), to_jsonable(result.data))
        added = ("vector_record", "insert_record")
        rest = {key: value for key, value in view["data"].items() if key not in added}
        lists = [f"{m}.{n}" for m in ("vector", "insert") for n in SITE_LISTS]
        lists += [f"{m}_validation.{n}" for m in ("vector", "insert") for n in VALIDATION_LISTS]
        self.assertEqual(rest, shaped(to_jsonable(result.data), lists, ["vector_validation.sequence",
                                                                          "insert_validation.sequence"]))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertEqual(view["data"]["mode"], "single-enzyme")
        self.assertTrue(view["data"]["validity"]["valid"])
        self.assertEqual(view["data"]["vector_site"]["position"], 401)
        self.assertEqual(view["data"]["insert_site"]["position"], 1)

    def test_an_enzyme_that_cuts_often_pages_its_sites(self):
        view = call("run_cloning_design", vector_index=0, insert_index=2, vector_enzyme="AluI", insert_enzyme="AluI")
        record = session_module.session.records[0]
        expected = to_jsonable(api.design_cloning(record, INSERT, "AluI", "AluI").data)
        self.assertEqual(view["data"]["vector"]["sites"], {"total": len(expected["vector"]["sites"]),
                                                          "first": expected["vector"]["sites"][:SHOWN]})
        page = call("page", result_id=view["result_id"], field="vector.sites", offset=0, limit=500)
        self.assertEqual(page["items"], expected["vector"]["sites"])

    def test_unknown_enzyme_and_rna(self):
        self.assertEqual(error_of("run_cloning_design", vector_index=1, insert_index=2, vector_enzyme="FooI",
                                  insert_enzyme="FooI"),
                         {"kind": "input", "message": "Unknown restriction enzyme: FooI"})
        load("rna.fasta", ">rna\nACGUACGUGAAUUCACGUAC\n")
        with self.assertRaises(ValueError) as expected:
            api.design_cloning(session_module.session.records[3], INSERT, "EcoRI", "EcoRI")
        self.assertEqual(error_of("run_cloning_design", vector_index=3, insert_index=2, vector_enzyme="EcoRI",
                                  insert_enzyme="EcoRI")["message"], str(expected.exception))


class EvaluationTests(unittest.TestCase):
    def setUp(self):
        start_cloning()

    def test_equals_the_terminals_two_enzyme_strategy(self):
        from ui import cloning_menu

        view = call("run_cloning_evaluation", vector_index=1, insert_index=2, vector_left="EcoRI",
                    vector_right="BamHI", insert_left="EcoRI", insert_right="BamHI")
        json.dumps(view)
        self.assertEqual(view["result_id"].split("-")[0], "cloning_evaluation")
        shown, _ = terminal(lambda: cloning_menu._cloning_ui_two_enzyme_strategy(VECTOR, INSERT),
                            ["1", "1", "2", "1", "2", "1", ""])
        result = api.evaluate_cloning(VECTOR, INSERT, "EcoRI", "BamHI", "EcoRI", "BamHI")
        self.assertEqual(to_jsonable(shown), to_jsonable(result.data))
        from analyses.cloning import get_design_reasons

        added = ("design_reasons", "vector_record", "insert_record")
        rest = {key: value for key, value in view["data"].items() if key not in added}
        lists = strategy_lists() + [f"{m}_validation.{n}" for m in ("vector", "insert") for n in VALIDATION_LISTS]
        self.assertEqual(rest, shaped(to_jsonable(result.data), lists, ["vector_validation.sequence",
                                                                          "insert_validation.sequence"]))
        self.assertEqual(view["data"]["design_reasons"], to_jsonable(get_design_reasons(result.data)))
        self.assertEqual(view["parameters"], to_jsonable(result.parameters))
        self.assertTrue(view["data"]["valid"])
        # It is the planner's best strategy.
        self.assertEqual(rest["score"], to_jsonable(api.plan_cloning(VECTOR, INSERT).data["best"]["score"]))

    def test_an_invalid_architecture_is_reported_by_the_engine(self):
        view = call("run_cloning_evaluation", vector_index=1, insert_index=2, vector_left="EcoRI",
                    vector_right="EcoRI", insert_left="EcoRI", insert_right="BamHI")
        result = api.evaluate_cloning(VECTOR, INSERT, "EcoRI", "EcoRI", "EcoRI", "BamHI")
        self.assertEqual(view["data"]["status"], result.data["status"])
        self.assertFalse(view["data"]["valid"])

    def test_unknown_enzyme_and_equal_indexes(self):
        with self.assertRaises(ValueError) as expected:
            api.evaluate_cloning(VECTOR, INSERT, "FooI", "BamHI", "EcoRI", "BamHI")
        self.assertEqual(error_of("run_cloning_evaluation", vector_index=1, insert_index=2, vector_left="FooI",
                                  vector_right="BamHI", insert_left="EcoRI", insert_right="BamHI"),
                         {"kind": "input", "message": str(expected.exception)})
        self.assertEqual(error_of("run_cloning_evaluation", vector_index=2, insert_index=2, vector_left="EcoRI",
                                  vector_right="BamHI", insert_left="EcoRI", insert_right="BamHI")["message"],
                         "The insert must be another record than the vector.")


class DigestPagingTests(unittest.TestCase):
    def test_gel_bands_page_past_500(self):
        start(f">long\n{random_dna(1_000_000)}\n", "long.fasta")
        enzymes = ["EcoRI", "BamHI", "HindIII", "XhoI"]
        view = call("run_digest", enzymes=enzymes, topology="linear")
        digest = to_jsonable(api.restriction_digest(session_module.session.records[0], enzymes,
                                                    topology="linear").data)
        bands = to_jsonable(get_gel_band_prediction(digest))
        self.assertGreater(len(bands), SHOWN)
        self.assertEqual(view["data"]["gel_bands"]["total"], len(bands))
        page = call("page", result_id=view["result_id"], field="gel_bands", offset=SHOWN, limit=SHOWN)
        self.assertEqual(page, {"items": bands[SHOWN:2 * SHOWN], "total": len(bands)})

    def test_type_iis_cuts_page_past_500(self):
        filler = long_dna(40)
        start(f">iis\n{''.join('GGTCTCA' + filler for _ in range(700))}\n", "iis.fasta")
        view = call("run_digest", enzymes=["BsaI"], topology="linear")
        cuts = [cut for cut in to_jsonable(api.restriction_digest(
            session_module.session.records[0], ["BsaI"], topology="linear").data["cuts"]) if "strand" in cut]
        self.assertGreater(len(cuts), SHOWN)
        self.assertEqual(view["data"]["type_iis_cuts"], {"total": len(cuts), "first": cuts[:SHOWN]})
        page = call("page", result_id=view["result_id"], field="type_iis_cuts", offset=SHOWN, limit=10)
        self.assertEqual(page, {"items": cuts[SHOWN:SHOWN + 10], "total": len(cuts)})

    def test_the_pageable_lists_go_with_their_result(self):
        start()
        first = call("run_digest", enzymes=["EcoRI", "HindIII"])
        second = call("run_digest", enzymes=["EcoRI"])
        self.assertEqual(error_of("page", result_id=first["result_id"], field="gel_bands", offset=0, limit=5)["kind"],
                         "input")
        self.assertEqual(call("page", result_id=second["result_id"], field="gel_bands", offset=0, limit=5)["total"], 1)
        call("select_record", index=0)
        self.assertEqual(error_of("page", result_id=second["result_id"], field="gel_bands", offset=0, limit=5)["kind"],
                         "input")


class PipelineSlotTests(unittest.TestCase):
    """The terminal stores restriction results under one module key and cloning results under one; the web keeps
    that: the newest result of the module is what the pipeline (and a report) holds."""

    def test_digest_then_overview_leaves_the_overview(self):
        start()
        call("run_digest", enzymes=["EcoRI"])
        overview = call("run_restriction_analysis", enzymes=["HindIII"])
        stored = session_module.session.pipeline.results["restriction"]
        self.assertEqual(len(stored), 1)
        self.assertIs(stored[0], session_module.session.results[overview["result_id"]])
        self.assertIn("restriction_map", stored[0].data)
        # Both views keep their own result in the session.
        self.assertEqual(sorted(key.rsplit("-", 1)[0] for key in session_module.session.results),
                         ["restriction", "restriction_analysis"])

    def test_overview_then_digest_leaves_the_digest(self):
        start()
        call("run_restriction_analysis", enzymes=["HindIII"])
        digest = call("run_digest", enzymes=["EcoRI"])
        stored = session_module.session.pipeline.results["restriction"]
        self.assertEqual(len(stored), 1)
        self.assertIs(stored[0], session_module.session.results[digest["result_id"]])
        self.assertNotIn("restriction_map", stored[0].data)

    def test_planner_then_design_leaves_the_design(self):
        start_cloning()
        call("run_cloning", vector_index=1, insert_index=2)
        design = call("run_cloning_design", vector_index=1, insert_index=2, vector_enzyme="EcoRI",
                      insert_enzyme="EcoRI")
        stored = session_module.session.pipeline.results["cloning"]
        self.assertEqual(len(stored), 1)
        self.assertIs(stored[0], session_module.session.results[design["result_id"]])
        self.assertEqual(stored[0].data["mode"], "single-enzyme")
        evaluation = call("run_cloning_evaluation", vector_index=1, insert_index=2, vector_left="EcoRI",
                          vector_right="BamHI", insert_left="EcoRI", insert_right="BamHI")
        self.assertIs(session_module.session.pipeline.results["cloning"][0],
                      session_module.session.results[evaluation["result_id"]])
        self.assertEqual(len(session_module.session.pipeline.results["cloning"]), 1)


if __name__ == "__main__":
    unittest.main()
