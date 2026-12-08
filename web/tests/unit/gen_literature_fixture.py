# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes literature-engine-fixture.json: the bridge's own Literature views as the engine computed them, over the
recordings in web/tests/fixtures/network (never live).
  context   literature_context for pUC19 (analysis worker)
  sources   literature_sources_info
  search    literature_search for "pUC19 cloning vector", PubMed, Europe PMC and OpenAlex, 5 per source
  failed    the same search with the PubMed search answering 503 (source_status FAILED, an error line)
  article   literature_article(search, 0)
  export    literature_export(search, "ris"): the reply and the whole text
Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_literature_fixture.py
"""
import importlib.util
import json
import sys
from pathlib import Path

sys.path.append("web/engine")
from synapse_bridge import net_transport  # noqa: E402
from synapse_bridge.dispatch import handle  # noqa: E402

spec = importlib.util.spec_from_file_location("recorded_open_request", "web/engine/tests/recorded_open_request.py")
recorded = importlib.util.module_from_spec(spec)
spec.loader.exec_module(recorded)

QUERY = "pUC19 cloning vector"
SOURCES = ["pubmed", "europe_pmc", "openalex"]
KEPT = ("parameters", "warnings", "limitations", "input_description", "data")


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def search():
    return call("literature_search", query=QUERY, sources=SOURCES, max_results=5, consent=True)


def kept(view):
    return {key: view[key] for key in KEPT}


call("load_text", filename="pUC19.fasta", text=Path("data/examples/pUC19.fasta").read_text(encoding="utf-8"))
call("select_record", index=0)
context = call("literature_context")

fixture = {"context": context, "sources": call("literature_sources_info")}
open_request = recorded.serve_recorded("literature")
net_transport.install_transport(open_request, {})
view = search()
fixture["search"] = kept(view)
fixture["article"] = call("literature_article", result_id=view["result_id"], index=0)
export = call("literature_export", result_id=view["result_id"], fmt="ris")
text = export["text"]["first"]
while len(text) < export["text"]["total"]:
    text += call("text_window", result_id=export["text_result_id"], field="text", start=len(text), length=20000)["text"]
fixture["export"] = {"filename_suffix": ".ris", "total": export["text"]["total"], "first": export["text"]["first"], "text": text}

def failing(method, url, headers, body, timeout):
    if "esearch.fcgi" in url:
        return 503, {"Content-Type": "text/plain"}, b"Service unavailable"
    return open_request(method, url, headers, body, timeout)

net_transport.install_transport(failing, {})
fixture["failed"] = kept(search())
net_transport.uninstall_transport()
Path("web/tests/unit/literature-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
