# SPDX-License-Identifier: AGPL-3.0-or-later
"""The RNA module bridge: the terminal's RNA source, the engine's data, large lists paged."""

import copy
import json
import unittest
from pathlib import Path
from unittest import mock

from analyses import rna_structure as rna_structure_module
from analyses.rna import (RNA_AMBIGUOUS_CODES, analyze_rna_from_pipeline, analyze_rna_three_frames,
                          create_rna_preview)
from analyses.rna_structure import predict_secondary_structure
from core import api
from core.report import to_jsonable
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import handle

ROOT = Path(__file__).resolve().parents[3]
PUC19 = ROOT / "data" / "examples" / "pUC19.fasta"

SHOWN = 500
# Lists that grow with the sequence: {"total", "first"} in the view ("*" = every item of a list).
LISTS = ["gc_profile", "complexity_profile", "homopolymers", "poly_a", "poly_u", "structure.hairpins",
         "structure.homopolymers", "start_stop.starts", "start_stop.stops", "ambiguity.ambiguous_positions",
         "quality.invalid_positions", "codon_usage.ambiguous_codons", "translation_frames.frames.*.codons",
         "translation_frames.best_frame.codons"]
# Texts as long as the input: {"total", "first", "preview"}; protein texts: {"total", "first"}.
SEQUENCES = ["rna", "complement", "reverse_complement"]
PROTEINS = ["translation_frames.frames.*.protein", "translation_frames.best_frame.protein"]
ADDED = ["source_label", "selected_orf", "iupac_meanings", "dna_preview"]


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    if "error" in reply:
        raise AssertionError(reply["error"])
    return reply["ok"]


def error_of(fn, **args):
    return handle({"id": 1, "fn": fn, "args": args})["error"]


def start(text=None, name="pUC19.fasta"):
    session_module.reset()
    call("load_text", filename=name, text=text if text is not None else PUC19.read_text(encoding="utf-8"))
    call("select_record", index=0)


def select_first_orf():
    view = call("run_orfs", genetic_code=11)
    return call("select_orf", key=view["data"]["orfs"][0]["key"])


def leaves(data, path):
    """(container, key) pairs for a dotted path with "*" over list items; absent or None paths give none."""
    parts = path.split(".")
    nodes = [(None, None, data)]
    for part in parts:
        following = []
        for _parent, _key, node in nodes:
            if part == "*" and isinstance(node, list):
                following.extend((node, index, item) for index, item in enumerate(node))
            elif isinstance(node, dict) and node.get(part) is not None:
                following.append((node, part, node[part]))
        nodes = following
    return [(parent, key) for parent, key, _node in nodes]


def split_view(testcase, data, expected):
    """Check every reshaped field against `expected` and remove it from both; return the rest of `data`."""
    data, expected = copy.deepcopy(data), copy.deepcopy(expected)
    for kind, paths in (("list", LISTS), ("sequence", SEQUENCES), ("protein", PROTEINS)):
        for path in paths:
            pairs = leaves(expected, path)
            testcase.assertTrue(pairs, f"{path} is absent from the engine data")
            for (parent, key), (shown_parent, shown_key) in zip(pairs, leaves(data, path)):
                value = parent.pop(key)
                shown = shown_parent.pop(shown_key)
                wanted = {"total": len(value), "first": value[:SHOWN]}
                if kind == "sequence":
                    wanted["preview"] = create_rna_preview(value)
                testcase.assertEqual(shown, wanted, path)
    for key in ADDED:
        data.pop(key)
    return data, expected


def bounded(testcase, value, path="data"):
    """No list or text longer than SHOWN anywhere in a view."""
    if isinstance(value, dict):
        for key, item in value.items():
            bounded(testcase, item, f"{path}.{key}")
    elif isinstance(value, list):
        testcase.assertLessEqual(len(value), SHOWN, path)
        for index, item in enumerate(value):
            bounded(testcase, item, f"{path}.{index}")
    elif isinstance(value, str):
        testcase.assertLessEqual(len(value), SHOWN, path)


class RunRnaTests(unittest.TestCase):
    def setUp(self):
        start()
        self.record = api.load_records(str(PUC19))[0]

    def test_selected_dna_matches_api(self):
        view = call("run_rna")
        json.dumps(view)
        data = view["data"]
        self.assertEqual(view["module"], "rna")
        self.assertEqual(data["source_label"], "Selected DNA")
        self.assertIsNone(data["selected_orf"])
        self.assertEqual(data["length"], 2686)
        source, label = session_module.session.pipeline.get_rna_source_dna()
        self.assertEqual(label, "Selected DNA")
        expected = to_jsonable(api.analyze_rna(source).data)
        rest, expected_rest = split_view(self, data, expected)
        self.assertEqual(rest, expected_rest)
        self.assertEqual(data["dna_preview"], create_rna_preview(source))
        self.assertEqual(data["iupac_meanings"], {})
        self.assertEqual(view["parameters"], {"profile_window": 100, "profile_step": 1, "genetic_code": 1})

    def test_selected_orf_matches_api(self):
        selected = select_first_orf()
        view = call("run_rna")
        data = view["data"]
        self.assertEqual(data["source_label"], "Selected ORF")
        self.assertEqual(data["length"], 861)
        self.assertEqual(data["selected_orf"], selected)
        self.assertEqual(data["genetic_code"], 11)
        source, label = session_module.session.pipeline.get_rna_source_dna()
        self.assertEqual((label, len(source)), ("Selected ORF", 861))
        expected = to_jsonable(api.analyze_rna(source, genetic_code=11).data)
        rest, expected_rest = split_view(self, data, expected)
        self.assertEqual(rest, expected_rest)
        self.assertEqual(view["parameters"]["genetic_code"], 11)

    def test_clearing_the_orf_returns_to_the_selected_dna(self):
        select_first_orf()
        self.assertEqual(call("run_rna")["data"]["length"], 861)
        call("select_orf", key=None)
        data = call("run_rna")["data"]
        self.assertEqual((data["source_label"], data["length"]), ("Selected DNA", 2686))

    def test_terminal_pipeline_function_agrees_with_api_for_both_sources(self):
        # analyze_rna_from_pipeline (the terminal's call) adds pipeline_input; every shared field is equal.
        whole, _label = session_module.session.pipeline.get_rna_source_dna()
        terminal = analyze_rna_from_pipeline(whole)
        info = terminal.pop("pipeline_input")
        self.assertEqual((info["mode"], info["dna_length"]), ("full_sequence", 2686))
        self.assertEqual(to_jsonable(terminal), to_jsonable(api.analyze_rna(whole).data))
        select_first_orf()
        orf = session_module.session.pipeline.context.selected_orf
        terminal = analyze_rna_from_pipeline(self.record.sequence, selected_orf=orf)
        info = terminal.pop("pipeline_input")
        self.assertEqual((info["source"], info["mode"], info["dna_length"]), ("Selected ORF", "orf", 861))
        source, _label = session_module.session.pipeline.get_rna_source_dna()
        self.assertEqual(info["dna"], source)
        self.assertEqual(to_jsonable(terminal), to_jsonable(api.analyze_rna(source, genetic_code=11).data))

    def test_translation_view_recomputation_equals_the_stored_frames(self):
        # The terminal's Translation view recomputes the frames; they equal translation_frames.
        select_first_orf()
        source, _label = session_module.session.pipeline.get_rna_source_dna()
        data = api.analyze_rna(source, genetic_code=11).data
        self.assertEqual(analyze_rna_three_frames(data["rna"], genetic_code=data["genetic_code"]),
                         data["translation_frames"])

    def test_view_is_bounded(self):
        bounded(self, call("run_rna")["data"])

    def test_hairpin_paging_returns_the_engine_items_in_order(self):
        view = call("run_rna")
        hairpins = view["data"]["structure"]["hairpins"]
        self.assertEqual(hairpins["total"], 2060)
        source, _label = session_module.session.pipeline.get_rna_source_dna()
        expected = to_jsonable(api.analyze_rna(source).data["structure"]["hairpins"])
        collected = []
        for offset in range(0, hairpins["total"], 500):
            page = call("page", result_id=view["result_id"], field="structure.hairpins", offset=offset, limit=500)
            self.assertEqual(page["total"], 2060)
            collected.extend(page["items"])
        self.assertEqual(collected, expected)
        slim = call("page", result_id=view["result_id"], field="structure.hairpins", offset=3, limit=2,
                    fields=["start", "end"])
        self.assertEqual(slim["items"], [{"start": h["start"], "end": h["end"]} for h in expected[3:5]])

    def test_list_index_in_a_paged_path(self):
        view = call("run_rna")
        source, _label = session_module.session.pipeline.get_rna_source_dna()
        frames = api.analyze_rna(source).data["translation_frames"]["frames"]
        page = call("page", result_id=view["result_id"], field="translation_frames.frames.1.codons",
                    offset=0, limit=10)
        self.assertEqual(page, {"items": frames[1]["codons"][:10], "total": len(frames[1]["codons"])})

    def test_text_window_reads_the_rna(self):
        view = call("run_rna")
        source, _label = session_module.session.pipeline.get_rna_source_dna()
        rna = api.analyze_rna(source).data["rna"]
        window = call("text_window", result_id=view["result_id"], field="rna", start=2600, length=200)
        self.assertEqual(window, {"start": 2600, "text": rna[2600:], "total_length": 2686})
        self.assertEqual(error_of("text_window", result_id=view["result_id"], field="rna", start=0,
                                  length=20_001)["kind"], "input")
        self.assertEqual(error_of("text_window", result_id=view["result_id"], field="rna", start=2686,
                                  length=1)["kind"], "input")
        self.assertEqual(error_of("text_window", result_id=view["result_id"], field="structure.hairpins",
                                  start=0, length=1)["kind"], "input")

    def test_iupac_meanings_for_the_codes_present(self):
        start(">amb\nATGNNRYACGTAGCTAGCTAGGATTTTTAAACCCGGGT\n", "amb.fasta")
        call("declare_type", index=0, declared="DNA")
        call("select_record", index=0)
        data = call("run_rna")["data"]
        self.assertEqual(data["iupac_meanings"], {code: RNA_AMBIGUOUS_CODES[code] for code in ("N", "R", "Y")})

    def test_rna_record_reads_u_as_t(self):
        text = PUC19.read_text(encoding="utf-8")
        header, *lines = text.splitlines()
        rna_text = "\n".join([header] + [line.replace("T", "U") for line in lines]) + "\n"
        start(rna_text, "puc19-rna.fasta")
        view = call("run_rna")
        data = view["data"]
        self.assertEqual(data["source_label"], "Selected DNA")
        self.assertEqual(data["genetic_code"], 1)
        self.assertEqual(view["parameters"]["genetic_code"], 1)
        self.assertIn("RNA input was analyzed in the DNA alphabet (U read as T).", view["warnings"])
        dna_record = api.load_records(str(PUC19))[0]
        expected = to_jsonable(api.analyze_rna(dna_record).data)
        rest, expected_rest = split_view(self, data, expected)
        self.assertEqual(rest, expected_rest)
        self.assertEqual(data["dna_preview"], create_rna_preview(dna_record.sequence))

    def test_protein_record_is_an_input_error(self):
        start(">prot\nMKVLAAGIVGLLLAQSTWEDRFHPKY\n", "prot.fasta")
        error = error_of("run_rna")
        self.assertEqual(error["kind"], "input")
        self.assertIn("RNA analysis needs", error["message"])

    def test_bad_profile_settings_are_input_errors(self):
        self.assertEqual(error_of("run_rna", profile_window=0)["kind"], "input")
        self.assertEqual(error_of("run_rna", profile_step=True)["kind"], "input")

    def test_pipeline_keeps_one_rna_result(self):
        call("run_rna")
        view = call("run_rna", profile_window=50)
        stored = session_module.session.pipeline.results["rna"]
        self.assertEqual(len(stored), 1)
        self.assertIs(stored[0], session_module.session.results[view["result_id"]])
        self.assertEqual(session_module.session.params["rna"], {"profile_window": 50, "profile_step": 1})


class RnaStructureTests(unittest.TestCase):
    def setUp(self):
        start()

    def check_screen(self, view):
        """The hairpin screen is held under the structure result's own id and equals the RNA analysis' screen."""
        screen = view["data"]["hairpin_screen"]
        source, _label = session_module.session.pipeline.get_rna_source_dna()
        hairpins = to_jsonable(api.analyze_rna(source, sequence_type="DNA").data["structure"]["hairpins"])
        self.assertEqual(screen, {"total": len(hairpins), "first": hairpins[:SHOWN]})
        page = call("page", result_id=view["result_id"], field="hairpin_screen", offset=3, limit=7)
        self.assertEqual(page, {"items": hairpins[3:10], "total": len(hairpins)})

    def test_structure_equals_api_and_the_terminal_call(self):
        select_first_orf()
        view = call("rna_structure")
        self.assertEqual(view["module"], "rna_structure")
        data = dict(view["data"])
        self.assertEqual(data.pop("source_label"), "Selected ORF")
        self.check_screen(view)
        data.pop("hairpin_screen")
        source, _label = session_module.session.pipeline.get_rna_source_dna()
        expected = to_jsonable(api.rna_secondary_structure(source).data)
        # The terminal's call: predict_secondary_structure on the analysis' RNA with its hairpin screen.
        analysis = api.analyze_rna(source, genetic_code=11).data
        terminal = to_jsonable(predict_secondary_structure(analysis["rna"],
                                                           hairpin_candidates=analysis["structure"]["hairpins"]))
        self.assertEqual(terminal, expected)
        if "hairpin_candidates" in expected:  # ViennaRNA installed natively
            candidates = expected.pop("hairpin_candidates")
            self.assertEqual(data.pop("hairpin_candidates"),
                             {"total": len(candidates), "first": candidates[:SHOWN]})
        self.assertEqual(data, expected)
        # The dot-bracket string is as long as the folded RNA, which the engine limits to DEFAULT_MAX_LENGTH.
        shown = dict(view["data"])
        self.assertLessEqual(len(shown.pop("structure", "")), rna_structure_module.DEFAULT_MAX_LENGTH)
        bounded(self, shown)

    def test_without_viennarna_the_reason_and_the_screen(self):
        status = {"available": False, "version": None, "reason": "ViennaRNA is not installed."}
        with mock.patch.object(rna_structure_module, "viennarna_status", return_value=status):
            view = call("rna_structure")
            expected = to_jsonable(api.rna_secondary_structure(
                session_module.session.pipeline.get_rna_source_dna()[0]).data)
        data = view["data"]
        self.assertFalse(data["available"])
        self.assertEqual(data["reason"], "ViennaRNA is not installed.")
        self.assertEqual(data["source_label"], "Selected DNA")
        self.check_screen(view)
        rest = {key: value for key, value in data.items() if key not in ("source_label", "hairpin_screen")}
        self.assertEqual(rest, expected)

    def test_structure_and_rna_never_invalidate_each_other(self):
        rna_view = call("run_rna")
        select_first_orf()
        structure = call("rna_structure")
        # The structure run neither runs nor replaces the RNA result: the whole-record RNA id still pages.
        self.assertEqual([key for key in session_module.session.results if key.startswith("rna-")],
                         [rna_view["result_id"]])
        page = call("page", result_id=rna_view["result_id"], field="structure.hairpins", offset=0, limit=2)
        self.assertEqual(page["total"], 2060)
        self.assertEqual(session_module.session.results[structure["result_id"]].data["length"], 861)
        # A new RNA run keeps the structure result and its hairpin screen.
        call("run_rna")
        page = call("page", result_id=structure["result_id"], field="hairpin_screen", offset=0, limit=2)
        self.assertEqual(page["total"], structure["data"]["hairpin_screen"]["total"])
        # The pipeline holds the engine's own structure result.
        stored = session_module.session.pipeline.results["rna_structure"]
        self.assertEqual(len(stored), 1)
        self.assertNotIn("hairpin_screen", stored[0].data)

    def test_run_alias_for_the_store(self):
        select_first_orf()
        self.assertEqual(call("run_rna_structure")["module"], "rna_structure")

if __name__ == "__main__":
    unittest.main()
