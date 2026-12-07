# SPDX-License-Identifier: AGPL-3.0-or-later
"""The BLAST menu's printed output for the result screens, the privacy notice, the resume question and the notes.

The expected texts in tests/fixtures/blast_menu were captured from the menu BEFORE its fixed phrases and the taxonomy
numbers moved into `analyses._blast` (web plan 4, task 7), from the code of commit 9a563dc; the menu must print them
unchanged. The searches are answered by stand-ins, so nothing is requested.
"""

import builtins
import contextlib
import copy
import io
import unittest
from pathlib import Path
from unittest import mock

from analyses import blast as B
from ui import blast_menu

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "blast_menu"
DNA = "ATGCGTACGTACGTACGTAC"
SUBMITTED = "2026-01-01T00:00:00+00:00"
COMPLETED = "2026-01-01T00:05:00+00:00"


def _run(name: str, rid: str, variant: str) -> B.BlastRun:
    query = B.build_query(DNA, name=name, sequence_type="DNA", source="Selected Synapse Sequence")
    parameters = B.BlastParameters(program="blastn", database="nt")
    run = B.parse_blast_xml(B.SAMPLE_XML, query=query, rid=rid, parameters=parameters,
                            submitted_at=SUBMITTED, completed_at=COMPLETED)
    first = run.hits[0]
    if variant == "none":
        run.hits = []
        return run
    coli = copy.deepcopy(first)
    coli.hit_id, coli.accession, coli.definition = "ref|NC_000913|", "NC_000913", "Escherichia coli str. K-12"
    coli.scientific_names, coli.taxonomy_ids = ["Escherichia coli"], ["83333"]
    coli.hsps[0].bit_score = 90.0
    inferred = copy.deepcopy(first)
    inferred.hit_id, inferred.accession = "ref|XM_1|", "XM_1"
    inferred.definition = "PREDICTED: Nicrophorus vespilloides protein UBASH3A homolog"
    inferred.scientific_names, inferred.taxonomy_ids = ["Nicrophorus vespilloides"], []
    inferred.hsps[0].bit_score = 80.0
    named = copy.deepcopy(first)
    named.hit_id, named.accession, named.definition = "ref|NM_2|", "NM_2", "Example mRNA"
    named.scientific_names, named.taxonomy_ids = ["Homo sapiens"], []
    named.hsps[0].bit_score = 70.0
    bare = copy.deepcopy(first)
    bare.hit_id, bare.accession, bare.definition, bare.hsps = "ref|NM_3|", "NM_3", "No alignment kept", []
    if variant == "a":
        run.hits = [first, coli, inferred, named, bare]
    else:
        other = copy.deepcopy(coli)
        other.hit_id, other.accession = "ref|NC_999|", "NC_999"
        run.hits = [first, coli, other]
    return run


def drive(answers: list[str], resumes=(), search=None) -> str:
    pending = list(answers)
    queue = list(resumes)

    def answer(prompt=""):
        if not pending:
            raise EOFError("script exhausted")
        return pending.pop(0)

    def resume(self, rid, **_):
        return queue.pop(0)

    def run(self, query, parameters):
        return search

    buffer = io.StringIO()
    with mock.patch.object(builtins, "input", answer), mock.patch.object(B.NCBIBlastClient, "resume", resume), \
            mock.patch.object(B.NCBIBlastClient, "run", run), contextlib.redirect_stdout(buffer):
        blast_menu.blast_menu(DNA, "demo")
    return buffer.getvalue()


def scenarios() -> dict[str, str]:
    return {
        # Two resumed runs, then summary, hit detail, evidence profile, taxonomic overview, comparison, report.
        "result_screens": drive(["2", "RIDB", "y", "2", "RIDA", "y", "5", "6", "1", "7", "8", "9", "11", "0"],
                                resumes=[_run("query_B", "RIDB", "b"), _run("query_A", "RIDA", "a")]),
        # One run only: the comparison asks for a second one; the taxonomy without any label.
        "single_run": drive(["2", "RIDA", "y", "9", "8", "0"], resumes=[_run("query_A", "RIDA", "none")]),
        # The privacy notice and the note for a search without hits (NCBI, BLASTN, nt, defaults).
        "search_no_hits": drive(["1", "1", "2", "1", "2", "", "", "y", "0"], search=_run("query_A", "RIDS", "none")),
        # The resume question, declined.
        "resume_declined": drive(["2", "RIDA", "n", "0"]),
    }


class BlastMenuOutputTest(unittest.TestCase):
    def test_output_is_unchanged(self):
        for name, output in scenarios().items():
            with self.subTest(scenario=name):
                expected = (FIXTURES / f"{name}.txt").read_bytes().decode("utf-8")
                self.assertEqual(output, expected)


if __name__ == "__main__":
    unittest.main()
