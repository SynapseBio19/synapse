# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes cloning-engine-fixture.json: the bridge's own cloning views for the rendered-menu vector and insert
(tests/test_rendered_menus.py: EcoRI and BamHI sites) as the engine computed them.
  planner     run_cloning, top_n 3
  design      run_cloning_design, EcoRI
  evaluation  run_cloning_evaluation, EcoRI + BamHI on both
  invalid     run_cloning_evaluation with an architecture the engine rejects (XhoI occurs twice in the vector)
  none        run_cloning with only XhoI: no strategy could be evaluated
Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_cloning_fixture.py
"""
import json
import sys
from pathlib import Path

sys.path.append("web/engine")
from tests.test_rendered_menus import INSERT, VECTOR  # noqa: E402
from synapse_bridge.dispatch import handle  # noqa: E402

KEPT = ("parameters", "warnings", "limitations", "input_description", "data")


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def kept(view):
    return {key: view[key] for key in KEPT}


call("load_text", filename="pair.fasta", text=f">vec\n{VECTOR}\n>ins\n{INSERT}\n")
call("select_record", index=0)
pair = {"vector_index": 0, "insert_index": 1}
fixture = {
    "planner": kept(call("run_cloning", **pair, top_n=3)),
    "design": kept(call("run_cloning_design", **pair, vector_enzyme="EcoRI", insert_enzyme="EcoRI")),
    "evaluation": kept(call("run_cloning_evaluation", **pair, vector_left="EcoRI", vector_right="BamHI",
                            insert_left="EcoRI", insert_right="BamHI")),
    "invalid": kept(call("run_cloning_evaluation", **pair, vector_left="EcoRI", vector_right="XhoI",
                         insert_left="EcoRI", insert_right="BamHI")),
    "none": kept(call("run_cloning", **pair, enzymes=["XhoI"], top_n=2)),
}
Path("web/tests/unit/cloning-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
