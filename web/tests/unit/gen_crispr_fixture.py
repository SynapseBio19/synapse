"""Writes crispr-engine-fixture.json: the bridge's own CRISPR views for pUC19 as the engine computed them.
  systems     crispr_systems
  design      run_crispr, SpCas9 on the whole record (the candidates' `first` is cut to 30; `total` is the engine's)
  orf         run_crispr on the first ORF of the engine's search (genetic code 11), SpCas9
  selected    that ORF as select_orf returned it
  none        run_crispr on a 22 bp record without a PAM (no candidate)
  formatted   the terminal's own GC and score texts (`f"{x:.1f}"`, `f"{x:.2f}"` of ui/crispr_menu.py) of the kept candidates of `design`
Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_crispr_fixture.py
"""
import json
import sys
from pathlib import Path

sys.path.append("web/engine")
from synapse_bridge.dispatch import handle  # noqa: E402

KEPT = ("parameters", "warnings", "limitations", "input_description", "data")
KEPT_CANDIDATES = 30


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def kept(view):
    out = {key: view[key] for key in KEPT}
    out["data"]["candidates"]["first"] = out["data"]["candidates"]["first"][:KEPT_CANDIDATES]
    return out


call("load_text", filename="pUC19.fasta", text=Path("data/examples/pUC19.fasta").read_text(encoding="utf-8"))
call("select_record", index=0)
design = kept(call("run_crispr", system="SpCas9"))
orfs = call("run_orfs", genetic_code=11)
selected = call("select_orf", key=orfs["data"]["orfs"][0]["key"])
orf = kept(call("run_crispr", system="SpCas9", use_selected_orf=True))
call("load_text", filename="tiny.fasta", text=">tiny\nACACACACACACACACACACAC\n")
call("select_record", index=1)
none = kept(call("run_crispr", system="SpCas9"))
formatted = [{"gc": f"{c['metrics']['gc_content']:.1f}", "score": f"{c['rank_score']:.2f}"}
             for c in design["data"]["candidates"]["first"]]
fixture = {"systems": call("crispr_systems"), "design": design, "orf": orf, "selected": selected, "none": none,
           "formatted": formatted}
Path("web/tests/unit/crispr-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
