# SPDX-License-Identifier: AGPL-3.0-or-later
import json
import os
import tempfile
import unittest
from pathlib import Path

from core import api
from core.models import sha256_text
from core.report import to_jsonable
from synapse_bridge import session as session_module
from synapse_bridge.dispatch import handle

ROOT = Path(__file__).resolve().parents[3]
PUC19 = ROOT / "data" / "examples" / "pUC19.fasta"
DNA = ROOT / "data" / "examples" / "dna.fasta"


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    if "error" in reply:
        raise AssertionError(reply["error"])
    return reply["ok"]


def error_kind(fn, **args):
    return handle({"id": 1, "fn": fn, "args": args})["error"]["kind"]


def load_puc19():
    return call("load_text", filename="pUC19.fasta", text=PUC19.read_text(encoding="utf-8"))


class SessionTests(unittest.TestCase):
    def setUp(self):
        session_module.reset()
        self.record = api.load_records(str(PUC19))[0]

    def test_load_puc19(self):
        records = load_puc19()["records"]
        self.assertEqual(len(records), 1)
        info = records[0]
        self.assertEqual(info["length"], 2686)
        self.assertEqual(info["topology"], "circular")
        self.assertEqual(info["source_name"], "pUC19.fasta")
        self.assertEqual(info["index"], 0)
        self.assertEqual(info["sha256"], sha256_text(self.record.sequence))
        json.dumps(records)

    def test_load_text_without_header(self):
        text = "acgt acgt\n"
        info = call("load_text", filename="paste", text=text)["records"][0]
        self.assertEqual(info["identifier"], "pasted-sequence")
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "x.fasta")
            with open(path, "w", encoding="utf-8") as out:
                out.write(">pasted-sequence\n" + text)
            expected = api.load_records(path)[0]
        self.assertEqual(info["length"], expected.length)
        self.assertEqual(info["sha256"], expected.sequence_sha256)

    def test_load_appends_records(self):
        load_puc19()
        second = call("load_text", filename="dna.fasta", text=DNA.read_text(encoding="utf-8"))
        self.assertEqual(second["records"][0]["index"], 1)
        self.assertEqual(len(session_module.session.records), 1 + len(second["records"]))

    def test_overview_matches_api(self):
        load_puc19()
        call("select_record", index=0)
        view = call("run_overview")
        expected = api.sequence_overview(self.record).data
        self.assertEqual(view["data"]["gc_content"], expected["gc_content"])
        self.assertEqual(view["data"]["gc_profile_statistics"],
                         to_jsonable(expected["gc_profile_statistics"]))
        profile = view["data"]["gc_profile"]
        self.assertLessEqual(len(profile["points"]), 2000)
        self.assertEqual(profile["shown"], len(profile["points"]))
        self.assertEqual(profile["total_windows"], len(expected["gc_profile"]))
        self.assertEqual(profile["points"][0], [1, expected["gc_profile"][0]["gc_content"]])
        complexity = view["data"]["complexity_profile"]
        self.assertEqual(complexity["total_windows"], len(expected["complexity_profile"]))
        self.assertEqual(complexity["points"][0], [1, expected["complexity_profile"][0]["complexity"]])
        json.dumps(view)

    def test_overview_decimates_long_profiles(self):
        load_puc19()
        call("select_record", index=0)
        profile = call("run_overview")["data"]["gc_profile"]
        self.assertEqual(profile["total_windows"], 2587)
        self.assertEqual(profile["shown"], 2000)
        starts = [point[0] for point in profile["points"]]
        self.assertEqual(starts, sorted(starts))
        self.assertEqual(starts[0], 1)
        self.assertEqual(starts[-1], 2587)

    def test_orfs_match_api(self):
        load_puc19()
        call("select_record", index=0)
        view = call("run_orfs", genetic_code=11)
        first = view["data"]["orfs"][0]
        self.assertEqual((first["strand"], first["start"], first["stop"], first["length"]),
                         ("-", 1625, 2485, 861))
        self.assertEqual(first["key"], "--3:1625-2485")
        expected = to_jsonable(api.find_orfs(self.record, genetic_code=11).data)
        data = dict(view["data"])
        self.assertEqual(data.pop("orf_total"), len(expected["orfs"]))
        shown = data.pop("orfs")
        for orf in shown:
            orf.pop("key")
        self.assertEqual(shown, expected.pop("orfs")[:500])
        self.assertEqual(data, expected)

    def test_page(self):
        load_puc19()
        call("select_record", index=0)
        view = call("run_orfs", genetic_code=11)
        page = call("page", result_id=view["result_id"], field="orfs", offset=1, limit=3)
        self.assertEqual(page["total"], view["data"]["orf_total"])
        self.assertEqual(page["items"], view["data"]["orfs"][1:4])
        self.assertEqual(error_kind("page", result_id=view["result_id"], field="orfs",
                                    offset=0, limit=501), "input")
        self.assertEqual(error_kind("page", result_id="nope", field="orfs",
                                    offset=0, limit=5), "input")

    def test_select_orf_feeds_pipeline(self):
        load_puc19()
        call("select_record", index=0)
        view = call("run_orfs", genetic_code=11)
        key = view["data"]["orfs"][0]["key"]
        selected = call("select_orf", key=key)
        self.assertEqual(selected["key"], key)
        self.assertEqual(selected["rank"], 1)
        self.assertEqual(selected["genetic_code"], 11)
        self.assertEqual(session_module.session.pipeline.get_rna_source_dna()[1], "Selected ORF")
        self.assertIsNone(call("select_orf", key=None))
        self.assertNotEqual(session_module.session.pipeline.get_rna_source_dna()[1], "Selected ORF")

    def test_select_record_clears_orf(self):
        load_puc19()
        call("select_record", index=0)
        key = call("run_orfs")["data"]["orfs"][0]["key"]
        call("select_orf", key=key)
        call("select_record", index=0)
        self.assertIsNone(call("session_state")["selected_orf_key"])
        self.assertNotEqual(session_module.session.pipeline.get_rna_source_dna()[1], "Selected ORF")

    def test_results_keep_only_the_latest_per_module(self):
        load_puc19()
        call("select_record", index=0)
        call("run_overview")
        call("run_orfs", genetic_code=11)
        latest = call("run_orfs", genetic_code=11, min_length=300)
        held = session_module.session.results
        self.assertEqual(sorted(held), sorted(["overview-1", latest["result_id"]]))
        # The current ORF run still pages and selects.
        page = call("page", result_id=latest["result_id"], field="orfs", offset=0, limit=2)
        self.assertEqual(page["items"], latest["data"]["orfs"][:2])
        self.assertEqual(call("select_orf", key=latest["data"]["orfs"][0]["key"])["rank"], 1)
        # A record switch drops the results of the previous record.
        call("select_record", index=0)
        self.assertEqual(session_module.session.results, {})
        call("run_orfs")
        modules = [result_id.split("-")[0] for result_id in session_module.session.results]
        self.assertEqual(modules, ["orfs"])

    def test_select_unknown_orf_is_input_error(self):
        load_puc19()
        call("select_record", index=0)
        self.assertEqual(error_kind("select_orf", key="nope"), "input")

    def test_restore_round_trip(self):
        load_puc19()
        call("select_record", index=0)
        key = call("run_orfs", genetic_code=11)["data"]["orfs"][0]["key"]
        call("select_orf", key=key)
        state = call("session_state")
        json.dumps(state)
        self.assertEqual(state["selected_orf_key"], key)
        self.assertEqual(state["selected_record"], 0)
        self.assertEqual(state["params"]["orfs"]["genetic_code"], 11)
        self.assertEqual(state["records"][0]["filename"], "pUC19.fasta")
        restored = call("restore", state=state)
        self.assertEqual(restored["records"][0]["sha256"], sha256_text(self.record.sequence))
        self.assertEqual(restored["selected_record"], 0)
        self.assertEqual(restored["selected_orf"]["key"], key)
        self.assertEqual(restored["warnings"], [])
        self.assertEqual(call("session_state")["selected_orf_key"], key)

    def test_restore_missing_orf_warns(self):
        load_puc19()
        call("select_record", index=0)
        state = call("session_state")
        state["selected_orf_key"] = "+1:1-3"
        state["params"] = {"orfs": {"genetic_code": 11}}
        restored = call("restore", state=state)
        self.assertIsNone(restored["selected_orf"])
        self.assertEqual(len(restored["warnings"]), 1)

    def test_orf_on_protein_record_is_input_error(self):
        call("load_text", filename="p.fasta", text=">prot\nMKVLAAGIVGLLLAQPSQAWRHEDFKLMNPQ\n")
        call("select_record", index=0)
        self.assertEqual(error_kind("run_orfs"), "input")

    def test_rna_record_reaches_pipeline_in_dna_alphabet(self):
        text = ">rna\nAUGGCUUACGAUGGCUUACGAUGGCUUACGAUGGCUUACGAUGGCUUACG\n"
        info = call("load_text", filename="r.fasta", text=text)["records"][0]
        self.assertEqual(info["alphabet"], "RNA")
        call("select_record", index=0)
        record = session_module.session.records[0]
        self.assertIn("U", record.sequence)
        self.assertEqual(session_module.session.pipeline.context.sequence,
                         record.sequence.replace("U", "T"))

    def test_run_without_record_is_input_error(self):
        self.assertEqual(error_kind("run_overview"), "input")

    def test_genetic_codes_and_orf_options_come_from_the_engine(self):
        import inspect

        from analyses import orf as O
        from core.seqtools import available_genetic_codes

        options = call("genetic_codes")
        json.dumps(options)
        expected = [{"id": code.table_id, "name": code.name} for code in available_genetic_codes()]
        self.assertEqual(options["genetic_codes"], expected)
        self.assertEqual(len(options["genetic_codes"]), 27)
        self.assertEqual(options["genetic_codes"][0], {"id": 1, "name": "Standard"})
        self.assertEqual(options["genetic_codes"][-1]["id"], 33)
        self.assertEqual(options["start_codon_policies"], list(O.START_CODON_POLICIES) + ["table_starts"])
        self.assertEqual(options["rankings"], list(O.ORF_RANKING_MODES))
        signature = inspect.signature(api.find_orfs).parameters
        self.assertEqual(options["defaults"], {
            "genetic_code": signature["genetic_code"].default,
            "start_codon_policy": O.DEFAULT_START_CODON_POLICY,
            "min_length": O.DEFAULT_MIN_ORF_LENGTH,
            "nested": O.DEFAULT_REPORT_NESTED,
            "include_partial": signature["include_partial"].default,
            "ranking": O.DEFAULT_RANKING,
        })
        # Read-only: no session state is touched.
        self.assertEqual(session_module.session.records, [])
        self.assertIsNone(session_module.session.selected_index)

    def test_every_start_codon_policy_is_accepted_by_the_engine(self):
        load_puc19()
        call("select_record", index=0)
        for policy in call("genetic_codes")["start_codon_policies"]:
            view = call("run_orfs", genetic_code=11, start_codon_policy=policy)
            self.assertEqual(view["data"]["parameters"]["start_codon_policy"], policy)

class TypeEvidenceTests(unittest.TestCase):
    def setUp(self):
        session_module.reset()

    def test_invalid_record_reports_reasons_and_symbols(self):
        info = call("load_text", filename="p.txt", text="ACGT123!")["records"][0]
        self.assertEqual(info["type_evidence"], "INVALID")
        self.assertTrue(info["type_reasons"])
        self.assertEqual(info["invalid_symbol_count"], 4)
        self.assertEqual(info["invalid_symbols"][0], [5, "1"])
        json.dumps(info)

    def test_invalid_symbols_are_capped_at_20_but_counted(self):
        info = call("load_text", filename="p.txt", text="A" + "1" * 30)["records"][0]
        self.assertEqual(len(info["invalid_symbols"]), 20)
        self.assertEqual(info["invalid_symbol_count"], 30)

    def test_valid_record_has_no_invalid_symbols(self):
        info = load_puc19()["records"][0]
        self.assertEqual(info["invalid_symbols"], [])
        self.assertEqual(info["invalid_symbol_count"], 0)
        self.assertIsInstance(info["type_reasons"], list)

    def _ambiguous_index(self):
        infos = call("load_text", filename="dna.fasta", text=DNA.read_text(encoding="utf-8"))["records"]
        return next(i for i in infos if i["identifier"] == "TEST_8_AMBIGUOUS")

    def test_example_ambiguous_record_and_declare_type(self):
        info = self._ambiguous_index()
        self.assertEqual(info["type_evidence"], "AMBIGUOUS")
        self.assertTrue(info["type_reasons"])
        declared = call("declare_type", index=info["index"], declared="DNA")
        self.assertNotEqual(declared["type_evidence"], "AMBIGUOUS")
        self.assertEqual(declared["alphabet"], "DNA")
        self.assertEqual(session_module.session.records[info["index"]].alphabet, "DNA")

    def test_declare_impossible_type_is_input_error(self):
        info = self._ambiguous_index()
        reply = handle({"id": 1, "fn": "declare_type", "args": {"index": info["index"], "declared": "RNA"}})
        # A sequence with T cannot be RNA.
        self.assertEqual(reply["error"]["kind"], "input")
        self.assertTrue(reply["error"]["message"].startswith("Not possible: "))
        self.assertEqual(session_module.session.records[info["index"]].type_evidence, "AMBIGUOUS")

    def test_declare_unknown_index_is_input_error(self):
        self.assertEqual(error_kind("declare_type", index=3, declared="DNA"), "input")

    def test_declared_type_survives_restore(self):
        info = self._ambiguous_index()
        call("declare_type", index=info["index"], declared="DNA")
        state = json.loads(json.dumps(call("session_state")))
        self.assertEqual(state["declared"], {str(info["index"]): "DNA"})
        restored = call("restore", state=state)
        self.assertEqual(session_module.session.records[info["index"]].alphabet, "DNA")
        # The records the page takes from the restore carry the declared type too.
        self.assertEqual(restored["records"][info["index"]]["alphabet"], "DNA")
        self.assertEqual(restored["records"][info["index"]]["type_evidence"],
                         session_module.session.records[info["index"]].type_evidence)
        self.assertNotEqual(restored["records"][info["index"]]["type_evidence"], "AMBIGUOUS")

    def test_list_records_reports_what_the_engine_holds(self):
        self.assertEqual(call("list_records"), {"records": [], "selected_record": None})
        info = self._ambiguous_index()
        call("declare_type", index=info["index"], declared="DNA")
        call("select_record", index=1)
        listed = call("list_records")
        self.assertEqual(len(listed["records"]), len(session_module.session.records))
        self.assertEqual(listed["selected_record"], 1)
        self.assertEqual(listed["records"][info["index"]]["alphabet"], "DNA")


if __name__ == "__main__":
    unittest.main()
