# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes binding-variants-fixture.json: the bridge's own `variants_in_binding_sites` replies as the engine computed them.
  primer   pUC19, primer design for target 380-480, one variant (contig "plasmid1") on the first base of the first
           primer's 3' window (the position comes from `primer_binding_sites`), mapped by `variants_normalize`
  none     the same design with a variant outside every binding site (no finding)
Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_binding_variants_fixture.py
"""
import json
import sys
from pathlib import Path

sys.path.append("web/engine")
from synapse_bridge import session as session_module  # noqa: E402
from synapse_bridge.dispatch import handle  # noqa: E402

CONTIG = "plasmid1"
HEADER = "##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def scenario(position_of):
    session_module.reset()
    call("load_text", filename="pUC19.fasta", text=Path("data/examples/pUC19.fasta").read_text(encoding="utf-8"))
    call("select_record", index=0)
    design = call("run_primer", target_start=380, target_end=480)
    sites = call("primer_binding_sites", result_id=design["result_id"])["features"]
    position = position_of(sites)
    ref = session_module.session.records[0].sequence[position - 1]
    alt = "A" if ref != "A" else "C"
    call("variants_load", filename="binding.vcf", text=f"{HEADER}{CONTIG}\t{position}\t.\t{ref}\t{alt}\t50\tPASS\t.\n")
    call("variants_normalize", contig=CONTIG)
    return call("variants_in_binding_sites", result_id=design["result_id"])


fixture = {
    "primer": scenario(lambda features: features[0]["critical"][0]),
    "none": scenario(lambda features: max(f["end"] for f in features) + 20),
}
Path("web/tests/unit/binding-variants-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
