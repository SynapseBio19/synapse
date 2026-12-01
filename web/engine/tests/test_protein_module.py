# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Protein module bridge: the terminal's protein (selected ORF or protein record), the engine's data."""

import builtins
import contextlib
import copy
import io
import json
import unittest
from pathlib import Path
from unittest import mock

from analyses.protein import interpret_protein
from core import api
from core.pipeline import create_pipeline
from core.report import to_jsonable
from data.amino_acids import AMINO_ACIDS
from synapse_bridge import modules_protein
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import handle

ROOT = Path(__file__).resolve().parents[3]
PUC19 = ROOT / "data" / "examples" / "pUC19.fasta"

SHOWN = 500
# Lists that grow with the protein: {"total", "first"} in the view.
LISTS = ["translation.codon_records", "hydropathy", "flexibility", "hydrophobic_regions", "transmembrane_domains",
         "quality.invalid_positions"]
# Texts as long as the protein (or its coding RNA): {"total", "first"}.
TEXTS = ["protein", "translation.rna", "translation.protein"]
ADDED = ["source_label", "selected_orf", "interpretation", "amino_acids"]
# The terminal's note with the web app's sidebar entry ("ORFs", modules.ts) in line 2.
NO_ORF = ("No ORF has been selected.\n"
          "Please run ORFs first and select an ORF.\n"
          "Protein Analysis will not use the full DNA sequence as a fallback.")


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


def get(data, path):
    for part in path.split("."):
        if data is None:
            return None
        data = data.get(part)
    return data


def split_view(testcase, data, expected):
    """Check every reshaped field against `expected`, remove it from both and return the rest."""
    data, expected = copy.deepcopy(data), copy.deepcopy(expected)
    for path in LISTS + TEXTS:
        *parents, key = path.split(".")
        parent = get(expected, ".".join(parents)) if parents else expected
        shown_parent = get(data, ".".join(parents)) if parents else data
        if parent is None:  # no translation for a protein record
            testcase.assertIsNone(shown_parent, path)
            continue
        value = parent.pop(key)
        testcase.assertEqual(shown_parent.pop(key), {"total": len(value), "first": value[:SHOWN]}, path)
    for key in ADDED:
        data.pop(key)
    return data, expected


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


def terminal_analysis(entry):
    """The analysis the terminal's protein menu shows and the one it stores in its pipeline, driven through its
    own entry (`entry(pipeline)`) with the overview opened once: (shown analysis, shown keywords, stored)."""
    from ui import protein_menu

    shown = {}

    def record(analysis, **keywords):
        shown["analysis"], shown["keywords"] = analysis, keywords

    answers = iter(["1", "", "0"])
    pipeline = create_pipeline("ACGT", "terminal", 0, "linear")
    with mock.patch.object(protein_menu, "_print_protein_overview", record), \
            mock.patch.object(builtins, "input", lambda prompt="": next(answers)), \
            contextlib.redirect_stdout(io.StringIO()):
        entry(pipeline)
    return shown["analysis"], shown["keywords"], pipeline.context.protein_analysis


class SelectedOrfTests(unittest.TestCase):
    def setUp(self):
        start()

    def test_selected_orf_matches_api(self):
        selected = select_first_orf()
        view = call("run_protein")
        json.dumps(view)
        data = view["data"]
        self.assertEqual(view["module"], "protein")
        self.assertEqual(data["source_label"], "Selected ORF")
        self.assertEqual(data["selected_orf"], selected)
        self.assertEqual(data["length"], 286)
        self.assertEqual(view["parameters"], {"initiator_start": True, "genetic_code": 11})
        orf = session_module.session.pipeline.context.selected_orf
        result = api.analyze_protein_from_cds(orf)
        expected = to_jsonable(result.data)
        rest, expected_rest = split_view(self, data, expected)
        self.assertEqual(rest, expected_rest)
        self.assertEqual(view["warnings"], result.warnings)
        self.assertEqual(view["limitations"], result.limitations)
        self.assertEqual(data["interpretation"], to_jsonable(interpret_protein(result.data)))

    def test_terminal_computation_agrees_with_api(self):
        # synapse_gen.app.run_protein_step: the terminal's entry for the selected ORF.
        from synapse_gen.app import run_protein_step

        select_first_orf()
        orf = session_module.session.pipeline.context.selected_orf
        shown, keywords, stored = terminal_analysis(lambda pipeline: run_protein_step(pipeline, orf))
        api_data = to_jsonable(api.analyze_protein_from_cds(orf).data)
        # What the terminal stores is the api's data exactly.
        self.assertEqual(to_jsonable(stored), api_data)
        # What it shows differs in one field only: it labels the translation with the ORF's own reading frame
        # (the api translates the CDS in its frame +1); the web view takes that frame from selected_orf.
        shown = to_jsonable(shown)
        self.assertEqual(shown["translation"].pop("reading_frame"), orf["frame"])
        self.assertEqual(api_data["translation"].pop("reading_frame"), "+1")
        self.assertEqual(shown, api_data)
        self.assertEqual((keywords["source"], keywords["orf_id"], keywords["strand"], keywords["orf_status"],
                          keywords["reading_frame"]), ("Selected ORF", "ORF-001", "-", "Complete", -3))
        self.assertEqual(call("run_protein")["data"]["selected_orf"]["frame"], -3)

    def test_no_selected_orf_is_the_terminals_note(self):
        error = error_of("run_protein")
        self.assertEqual(error, {"kind": "input", "message": NO_ORF})
        self.assertEqual(modules_protein.NO_ORF_SELECTED, NO_ORF)
        # Lines 1 and 3 are the terminal's own NOTE lines word for word; line 2 replaces its menu reference.
        from synapse_gen.app import show_protein_requires_orf
        from ui import style

        buffer = io.StringIO()
        with mock.patch.object(builtins, "input", lambda prompt="": ""), contextlib.redirect_stdout(buffer):
            show_protein_requires_orf()
        terminal = [line[len(style.NOTE_PREFIX) + 1:] for line in buffer.getvalue().splitlines()
                    if line.startswith(style.NOTE_PREFIX)]
        self.assertEqual(len(terminal), 3)
        lines = NO_ORF.split("\n")
        self.assertEqual((lines[0], lines[2]), (terminal[0], terminal[2]))
        self.assertEqual(terminal[1], "Please run [2] ORF Analysis first and select an ORF.")

    def test_clearing_the_orf_returns_to_the_note(self):
        select_first_orf()
        self.assertEqual(call("run_protein")["data"]["length"], 286)
        call("select_orf", key=None)
        self.assertEqual(error_of("run_protein")["message"], NO_ORF)

    def test_another_orf_and_genetic_code(self):
        view = call("run_orfs")  # the engine's default genetic code (1)
        second = view["data"]["orfs"][1]
        selected = call("select_orf", key=second["key"])
        protein = call("run_protein")
        self.assertEqual(protein["data"]["selected_orf"], selected)
        self.assertEqual(protein["parameters"]["genetic_code"], second["genetic_code"])
        orf = session_module.session.pipeline.context.selected_orf
        rest, expected = split_view(self, protein["data"], to_jsonable(api.analyze_protein_from_cds(orf).data))
        self.assertEqual(rest, expected)
        self.assertEqual(protein["data"]["length"], second["protein_length"])

    def test_view_is_bounded(self):
        select_first_orf()
        bounded(self, call("run_protein")["data"])

    def test_codon_records_page_and_protein_text_window(self):
        select_first_orf()
        view = call("run_protein")
        orf = session_module.session.pipeline.context.selected_orf
        expected = to_jsonable(api.analyze_protein_from_cds(orf).data)
        records = expected["translation"]["codon_records"]
        page = call("page", result_id=view["result_id"], field="translation.codon_records", offset=280, limit=10)
        self.assertEqual(page, {"items": records[280:], "total": 287})
        window = call("text_window", result_id=view["result_id"], field="protein", start=240, length=60)
        self.assertEqual(window, {"start": 240, "text": expected["protein"][240:], "total_length": 286})

    def test_amino_acids_for_the_residues_present(self):
        select_first_orf()
        data = call("run_protein")["data"]
        counts = data["composition"]["counts"]
        self.assertEqual(sorted(data["amino_acids"]), sorted(counts))
        for code, info in data["amino_acids"].items():
            self.assertEqual(info, {"three_letter": AMINO_ACIDS[code]["three_letter"],
                                    "name": AMINO_ACIDS[code]["name"], "type": AMINO_ACIDS[code]["type"]})

    def test_pipeline_keeps_one_protein_result(self):
        select_first_orf()
        call("run_protein")
        view = call("run_protein")
        stored = session_module.session.pipeline.results["protein"]
        self.assertEqual(len(stored), 1)
        self.assertIs(stored[0], session_module.session.results[view["result_id"]])


class ProteinRecordTests(unittest.TestCase):
    def setUp(self):
        # The bla protein of pUC19 ORF 1, computed natively, as a protein FASTA.
        record = api.load_records(str(PUC19))[0]
        orf = api.find_orfs(record, genetic_code=11).data["orfs"][0]
        self.protein = api.analyze_protein_from_cds(orf).data["protein"]
        start(f">bla\n{self.protein}\n", "bla.fasta")

    def test_protein_record_matches_api(self):
        view = call("run_protein")
        data = view["data"]
        self.assertEqual(data["source_label"], "Protein record")
        self.assertIsNone(data["selected_orf"])
        self.assertIsNone(data["translation"])
        self.assertEqual(data["length"], 286)
        record = session_module.session.records[0]
        result = api.analyze_protein(record)
        rest, expected = split_view(self, data, to_jsonable(result.data))
        self.assertEqual(rest, expected)
        self.assertEqual(view["parameters"], {})
        self.assertEqual(view["input_description"], "bla")
        self.assertEqual(data["interpretation"], to_jsonable(interpret_protein(result.data)))

    def test_terminal_computation_agrees_with_api(self):
        from ui.protein_menu import run_protein_analysis_from_record

        record = session_module.session.records[0]
        shown, keywords, stored = terminal_analysis(lambda pipeline: run_protein_analysis_from_record(
            record.sequence, name=record.identifier, pipeline=pipeline))
        expected = to_jsonable(api.analyze_protein(record).data)
        self.assertEqual(to_jsonable(stored), expected)
        self.assertEqual(to_jsonable(shown), expected)
        self.assertEqual((keywords["source"], keywords["orf_id"]), ("Protein record", "bla"))

    def test_view_is_bounded(self):
        bounded(self, call("run_protein")["data"])


class OtherInputTests(unittest.TestCase):
    def test_undetermined_record_is_refused_in_the_engines_words(self):
        start(">amb\nACGTRYACGT\n", "amb.fasta")
        error = error_of("run_protein")
        self.assertEqual(error["kind"], "input")
        record = session_module.session.records[0]
        with self.assertRaises(ValueError) as raised:
            api.analyze_protein(record)
        self.assertEqual(error["message"], str(raised.exception))

    def test_protein_with_x_has_an_undetermined_molecular_weight(self):
        start(">xprot\nMKTAYIAKQXRQISFVKSHFSRQ\n", "xprot.fasta")
        record = session_module.session.records[0]
        self.assertEqual(record.alphabet, "PROTEIN")
        view = call("run_protein")
        result = api.analyze_protein(record)
        rest, expected = split_view(self, view["data"], to_jsonable(result.data))
        self.assertEqual(rest, expected)
        weight = view["data"]["molecular_weight"]
        engine = result.data["molecular_weight"]
        self.assertEqual(weight, to_jsonable(engine))
        self.assertIsNone(weight["min"])
        self.assertIsNone(weight["max"])
        self.assertTrue(weight["undetermined"])
        self.assertEqual(weight["known_mass"], engine["known_mass"])

    def test_no_record(self):
        session_module.reset()
        self.assertEqual(error_of("run_protein")["kind"], "input")


if __name__ == "__main__":
    unittest.main()
