# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes rna-engine-fixture.json: the bridge's reshaped run_rna result for pUC19 ORF 1 (genetic code 11), with each
{"total", "first"} list cut to its first two items. Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_rna_fixture.py
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, "web/engine")
from synapse_bridge.dispatch import handle  # noqa: E402


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def cut(node):
    if isinstance(node, dict):
        if set(node) >= {"total", "first"} and isinstance(node["first"], list):
            return {**node, "first": node["first"][:2]}
        return {key: cut(value) for key, value in node.items()}
    if isinstance(node, list):
        return [cut(item) for item in node]
    return node


call("load_text", filename="pUC19.fasta", text=Path("data/examples/pUC19.fasta").read_text(encoding="utf-8"))
call("select_record", index=0)
call("select_orf", key=call("run_orfs", genetic_code=11)["data"]["orfs"][0]["key"])
data = cut(call("run_rna")["data"])
Path("web/tests/unit/rna-engine-fixture.json").write_bytes((json.dumps(data, indent=1) + "\n").encode("utf-8"))
