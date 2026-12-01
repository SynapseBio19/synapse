# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes restriction-engine-fixture.json: the bridge's own views for pUC19 (circular) as the engine computed them.
  analysis    run_restriction_analysis, EcoRI + HindIII
  analysis_linear  run_restriction_analysis, EcoRI + HindIII, topology "linear"
  digest      run_digest, EcoRI + HindIII
  linear      run_digest, EcoRI + HindIII, topology "linear"
  three       run_digest, EcoRI + HindIII + PstI (three bands)
  type_iis    run_digest, BsaI + EcoRI (a Type IIS cut)
  methylation run_digest of the first enzyme that carries a methylation note
  mcs_sites   every site of the Type II enzymes (ALL, circular) between positions 396 and 454, as the engine lists them
  enzymes     the bridge's enzymes()
  rna_error   the engine's refusal of an RNA record
Each {"total", "first"} list is cut to its first two items (texts stay whole). The unit and e2e tests read their
expected values from it. Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_restriction_fixture.py
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, "web/engine")
from synapse_bridge.dispatch import handle  # noqa: E402

KEPT = ("parameters", "warnings", "limitations", "input_description", "data")


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def cut(node):
    if isinstance(node, dict):
        if set(node) == {"total", "first"} and isinstance(node["first"], list):
            return {**node, "first": node["first"][:2]}
        return {key: cut(value) for key, value in node.items()}
    if isinstance(node, list):
        return [cut(item) for item in node]
    return node


def kept(view):
    return {key: cut(view[key]) for key in KEPT}


call("load_text", filename="pUC19.fasta", text=Path("data/examples/pUC19.fasta").read_text(encoding="utf-8"))
call("select_record", index=0)
enzymes = call("enzymes")
noted = next(e["name"] for e in enzymes["type_ii"] + enzymes["type_iis"] if e["methylation_note"])
fixture = {
    "analysis": kept(call("run_restriction_analysis", enzymes=["EcoRI", "HindIII"], topology="circular")),
    "analysis_linear": kept(call("run_restriction_analysis", enzymes=["EcoRI", "HindIII"], topology="linear")),
    "digest": kept(call("run_digest", enzymes=["EcoRI", "HindIII"], topology="circular")),
    "linear": kept(call("run_digest", enzymes=["EcoRI", "HindIII"], topology="linear")),
    "three": kept(call("run_digest", enzymes=["EcoRI", "HindIII", "PstI"], topology="circular")),
    "type_iis": kept(call("run_digest", enzymes=["BsaI", "EcoRI"], topology="circular")),
    "methylation": kept(call("run_digest", enzymes=[noted], topology="circular")),
    "enzymes": enzymes,
}
every = call("run_restriction_analysis", enzymes=[e["name"] for e in enzymes["type_ii"]], topology="circular")
fixture["mcs_sites"] = [
    {"enzyme": site["enzyme"], "site_position": site["site_position"]}
    for site in every["data"]["restriction_map"]["first"] if 396 <= site["site_position"] <= 454
]
loaded = call("load_text", filename="pasted-sequence.txt", text=">r\nAUGGCUAAUGGCUAGCUAGCUAGCUAG\n")["records"]
call("select_record", index=loaded[0]["index"])
reply = handle({"id": 1, "fn": "run_restriction_analysis", "args": {"enzymes": ["EcoRI"]}})
fixture["rna_error"] = reply["error"]["message"]
Path("web/tests/unit/restriction-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
