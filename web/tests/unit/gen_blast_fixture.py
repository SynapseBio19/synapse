# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes blast-engine-fixture.json: the bridge's own BLAST views as the engine computed them over the recorded NCBI
answers in web/tests/fixtures/network (never live).
  options   blast_options with a relay configured
  query     blast_query for the recorded sequence (record 0)
  submitted blast_submit
  view      blast_collect (the keys the page uses), its ranked hits and evidence profile read in full
  hit       blast_hit(view, 1)
  taxonomy  blast_taxonomy
  one       blast_compare with one run
  compare   blast_compare after a second run (the recorded search collected under another request ID)
  exports   blast_export in json, csv and txt: the reply and the whole text
  selftest  blast_self_test
Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_blast_fixture.py
"""
import importlib.util
import json
import sys
from pathlib import Path

sys.path.append("web/engine")
from analyses.blast import NCBI_BLAST_URL  # noqa: E402
from synapse_bridge import net_transport  # noqa: E402
from synapse_bridge.dispatch import handle  # noqa: E402

spec = importlib.util.spec_from_file_location("recorded_open_request", "web/engine/tests/recorded_open_request.py")
recorded = importlib.util.module_from_spec(spec)
spec.loader.exec_module(recorded)

RECORDING = recorded.load_recording()["blast"]
RID = RECORDING["rid"]
OTHER = "SECONDRID001"
KEPT = ("result_id", "module", "parameters", "warnings", "limitations", "input_sha256", "input_description",
        "synapse_version", "python_version", "created_at", "data")


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def all_items(view, field):
    holder = view["data"][field]
    items = list(holder["first"])
    while len(items) < holder["total"]:
        items += call("page", result_id=view["result_id"], field=field, offset=len(items), limit=100)["items"]
    return items


def text_of(reply):
    text = reply["text"]["first"]
    while len(text) < reply["text"]["total"]:
        text += call("text_window", result_id=reply["text_result_id"], field="text", start=len(text), length=20000)["text"]
    return text


fasta = f">lacZ_fragment\n{RECORDING['query']}\n"
call("load_text", filename="lacz.fasta", text=fasta)
call("select_record", index=0)
open_request = recorded.serve_recorded("blast", waiting_polls=0)


def aliased(method, url, headers, body, timeout):
    return open_request(method, url.replace(f"RID={OTHER}", f"RID={RID}"), headers, body, timeout)


net_transport.install_transport(aliased, {NCBI_BLAST_URL: "https://relay.example.test/Blast.cgi"})
fixture = {"options": call("blast_options"), "query": call("blast_query", source={"record": 0})}
fixture["submitted"] = call(
    "blast_submit", source={"record": 0}, program=RECORDING["program"], database=RECORDING["database"],
    parameters={"evalue": 10.0, "max_target_seqs": 5}, consent=True,
)
view = call("blast_collect", rid=RID)
fixture["view"] = {key: view[key] for key in KEPT}
fixture["ranked_hits"] = all_items(view, "ranked_hits")
fixture["evidence_profile"] = all_items(view, "evidence_profile")
fixture["hit"] = call("blast_hit", result_id=view["result_id"], rank=1)
fixture["taxonomy"] = call("blast_taxonomy", result_id=view["result_id"])
fixture["one"] = call("blast_compare", result_id=view["result_id"])
exports = {}
for fmt in ("json", "csv", "txt"):
    reply = call("blast_export", result_id=view["result_id"], fmt=fmt)
    exports[fmt] = {"filename_suffix": f".{fmt}", "total": reply["text"]["total"], "first": reply["text"]["first"], "text": text_of(reply)}
fixture["exports"] = exports
call("blast_resume_rid", rid=OTHER, consent=True)
second = call("blast_collect", rid=OTHER)
fixture["compare"] = call("blast_compare", result_id=second["result_id"])
fixture["selftest"] = call("blast_self_test")
net_transport.uninstall_transport()
Path("web/tests/unit/blast-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
