# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes mutation-engine-fixture.json: the bridge's own mutation views for data/examples/dna.fasta as the engine
computed them (record 1 is the reference). Per comparison: the view, the report text, the HGVS texts the engine writes
(analyses.mutation.mutation_hgvs_c / mutation_hgvs_p) and, for the missense variant, the coding view and its report.
  missense      reference 1 against record 3 (one missense SNP)
  transitions   record 6 (only transitions: the Ti/Tv ratio is infinite)
  insertion     record 8 (an in-frame insertion: no Ti/Tv ratio)
  compound      record 13 (three changes)
  identical     reference 1 against itself (no mutations)
  selfTest      mutation_self_test
Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_mutation_fixture.py
"""
import json
import sys
from pathlib import Path

sys.path.append("web/engine")
from analyses.mutation import mutation_hgvs_c, mutation_hgvs_p  # noqa: E402
from synapse_bridge import modules_mutation  # noqa: E402
from synapse_bridge import session as session_module  # noqa: E402
from synapse_bridge.dispatch import handle  # noqa: E402


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def report_text():
    reply = call("mutation_report")
    total, text = reply["text"]["total"], ""
    while len(text) < total:
        text += call("text_window", result_id=reply["result_id"], field="report_text", start=len(text), length=20000)["text"]
    return reply["result_id"], text


def hgvs_of(result_id):
    """What the engine writes for each mutation of the comparison: c. (3' rule, with the ungapped reference) and p."""
    result = session_module.session.results[result_id]
    comparison = result.data
    reference = comparison.aligned_reference.replace("-", "") or None
    return {str(m.mutation_id): {"c": mutation_hgvs_c(m, reference), "p": mutation_hgvs_p(m)} for m in comparison.mutations}


call("load_text", filename="dna.fasta", text=Path("data/examples/dna.fasta").read_text(encoding="utf-8"))
call("select_record", index=0)
fixture = {}
for key, variant in (("missense", 2), ("transitions", 5), ("insertion", 7), ("compound", 11), ("identical", 0)):
    view = call("run_mutation", reference_index=0, variant_index=variant)
    entry = {"compare": view, "hgvs": hgvs_of(view["result_id"])}
    entry["report_id"], entry["report"] = report_text()
    if key == "missense":
        coding = call("run_coding")
        entry["coding"] = coding
        entry["coded_report_id"], entry["coded_report"] = report_text()
    fixture[key] = entry
fixture["selfTest"] = call("mutation_self_test")
assert modules_mutation  # the bridge module is registered by the import above
Path("web/tests/unit/mutation-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
