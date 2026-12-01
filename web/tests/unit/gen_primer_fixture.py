# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes primer-engine-fixture.json: the bridge's own primer views for pUC19 as the engine computed them.
  defaults    primer_config_defaults
  design      run_primer, target 380-480 (pairs)
  none        run_primer, the guide's target 396-447 (no pair)
  site        run_primer_site, EcoRI
  single      run_primer_single, the M13 reverse-style 24-mer
  sites       primer_sites, EcoRI
  binding     primer_binding_sites of `design`
Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_primer_fixture.py
"""
import json
import sys
from pathlib import Path

sys.path.append("web/engine")
from synapse_bridge.dispatch import handle  # noqa: E402

KEPT = ("parameters", "warnings", "limitations", "input_description", "data")
PRIMER = "AGCGGATAACAATTTCACACAGGA"


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def kept(view):
    return {key: view[key] for key in KEPT}


call("load_text", filename="pUC19.fasta", text=Path("data/examples/pUC19.fasta").read_text(encoding="utf-8"))
call("select_record", index=0)
sites = call("primer_sites", enzyme="EcoRI")
design = call("run_primer", target_start=380, target_end=480)
binding = call("primer_binding_sites", result_id=design["result_id"])  # before the next design replaces it
fixture = {
    "defaults": call("primer_config_defaults"),
    "design": kept(design),
    "none": kept(call("run_primer", target_start=396, target_end=447)),
    "site": kept(call("run_primer_site", enzyme="EcoRI", site_start=sites["sites"][0]["site_start"])),
    "single": kept(call("run_primer_single", sequence=PRIMER)),
    "sites": sites,
    "binding": binding,
}
Path("web/tests/unit/primer-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
