# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes protein-engine-fixture.json: the bridge's run_protein views for pUC19 ORF 1 (genetic code 11) and for the
same protein as a pasted protein record (">bla"), with each {"total", "first"} list cut to its first two items
(texts stay whole); the bridge's input error without a selected ORF; and the engine's molecular weight of a protein
with unresolved residues (B, Z: a range) and of one with an X (undetermined). The unit and e2e tests read their
expected values from it. Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_protein_fixture.py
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
no_orf = handle({"id": 1, "fn": "run_protein", "args": {}})["error"]["message"]
call("select_orf", key=call("run_orfs", genetic_code=11)["data"]["orfs"][0]["key"])
orf = call("run_protein")
records = call("load_text", filename="pasted-sequence.txt", text=f">bla\n{orf['data']['protein']['first']}\n")["records"]
call("select_record", index=records[0]["index"])
record = call("run_protein")
weights = {}
for name, protein in (("ambiguous", "MABZKLLAGHW"), ("undetermined", "MKTAYIAKQXRQISFVKSHFSRQ")):
    loaded = call("load_text", filename="pasted-sequence.txt", text=f">{name}\n{protein}\n")["records"]
    call("select_record", index=loaded[0]["index"])
    weights[name] = call("run_protein")["data"]["molecular_weight"]
fixture = {"orf": kept(orf), "record": kept(record), "no_orf_message": no_orf, "molecular_weights": weights}
Path("web/tests/unit/protein-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
