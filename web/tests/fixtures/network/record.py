# SPDX-License-Identifier: AGPL-3.0-or-later
"""One-off recorder of the network fixtures (run by hand, never by a test or by CI).

It runs the engine's own literature searches and one NCBI BLAST search through the engine's transport hook with a
recording `open_request`, so the recorded requests are exactly the ones the engine sends. Every network call has a
timeout and the whole run stops after 20 minutes. It identifies itself only with the engine's default tool name
(no e-mail address, no API key; those variables are removed from the environment below).

    .venv/Scripts/python.exe web/tests/fixtures/network/record.py [--no-blast]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
sys.path[:0] = [str(ROOT), str(ROOT / "web" / "engine")]
for name in ("SYNAPSE_NCBI_EMAIL", "SYNAPSE_NCBI_API_KEY", "SYNAPSE_OPENALEX_EMAIL", "SYNAPSE_CROSSREF_EMAIL"):
    os.environ.pop(name, None)

from analyses._blast.config import DEFAULT_TOOL  # noqa: E402
from analyses._blast.models import BlastParameters, BlastQuery  # noqa: E402
from analyses._blast.ncbi import NCBIBlastClient  # noqa: E402
from analyses._literature import providers  # noqa: E402
from analyses._literature.models import USER_AGENT  # noqa: E402
from synapse_bridge.net_transport import install_transport, uninstall_transport  # noqa: E402

QUERY = "pUC19 cloning vector"
MAX_RESULTS = 5
CALL_TIMEOUT = 30.0
RUN_CEILING_SECONDS = 20 * 60
BLAST_CEILING_SECONDS = 15 * 60
POLL_SECONDS = 60
BLAST_PROGRAM = "blastn"
BLAST_DATABASE = "refseq_genomic"
# 60 bp from the lacZ-alpha region of the pUC19 vector (L09137.2, data/examples/pUC19.fasta, positions 201-260).
FASTA = ROOT / "data" / "examples" / "pUC19.fasta"

START = time.monotonic()
exchanges: list[dict] = []


def _check_ceiling() -> None:
    if time.monotonic() - START > RUN_CEILING_SECONDS:
        raise SystemExit("The 20-minute ceiling of the recording run was reached; nothing more is requested.")


def recording_open_request(method, url, headers, body, timeout):
    """A real HTTP exchange with a timeout; the reply is kept for the fixtures."""
    _check_ceiling()
    sent = dict(headers)
    host = urlsplit(url).netloc
    sent["User-Agent"] = f"{DEFAULT_TOOL}/1.0" if host == "blast.ncbi.nlm.nih.gov" else USER_AGENT
    request = urllib.request.Request(url, data=body, headers=sent, method=method)
    try:
        with urllib.request.build_opener().open(request, timeout=min(timeout, CALL_TIMEOUT)) as reply:
            status, content_type, payload = reply.status, reply.headers.get("Content-Type", ""), reply.read()
    except urllib.error.HTTPError as error:
        status, content_type, payload = error.code, error.headers.get("Content-Type", ""), error.read()
    exchanges.append({"method": method, "url": url, "body": body, "status": status, "content_type": content_type, "payload": payload})
    return status, {"Content-Type": content_type}, payload


def slug(url: str) -> str:
    parts = urlsplit(url)
    return re.sub(r"[^a-z0-9]+", "-", (parts.netloc + parts.path).lower()).strip("-")


def write_literature(index: dict) -> None:
    (HERE / "literature").mkdir(exist_ok=True)
    seen: dict[str, int] = {}
    for item in exchanges:
        if item["status"] != 200:
            raise SystemExit(f"{item['url']} answered {item['status']}; not recorded.")
        extension = "xml" if "xml" in item["content_type"] else "json"
        base = slug(item["url"])
        seen[base] = seen.get(base, 0) + 1
        file = f"literature/{base}.{extension}"
        (HERE / file).write_bytes(item["payload"])
        index["literature"][f"GET {item['url']}"] = {"file": file, "status": 200, "content_type": item["content_type"]}


def record_literature(index: dict) -> None:
    exchanges.clear()
    install_transport(recording_open_request, {})
    try:
        for search in (providers.search_pubmed, providers.search_europe_pmc, providers.search_openalex, providers.search_crossref):
            found = search(QUERY, max_results=MAX_RESULTS)
            print(f"{search.__name__}: {len(found)} articles")
            if not found:
                raise SystemExit(f"{search.__name__} returned nothing; not recorded.")
    finally:
        uninstall_transport()
    write_literature(index)


def blast_query() -> BlastQuery:
    lines = [line.strip() for line in FASTA.read_text().splitlines()[1:]]
    sequence = "".join(lines)[200:260]
    return BlastQuery(name="pUC19_lacZ_fragment", sequence=sequence)


def use_selftest_fallback(index: dict) -> None:
    """NCBI had not finished within the ceiling: READY and the XML come from the engine's self-test sample.

    The READY answer is the recorded WAITING answer with its status line changed (the rest of the page is NCBI's);
    the XML is `SAMPLE_XML` of analyses/_blast/selftest.py, byte for byte. recording.json says so.
    """
    from analyses._blast.selftest import SAMPLE_XML

    blast = HERE / "blast"
    waiting = (blast / "waiting.txt").read_bytes()
    if b"Status=WAITING" not in waiting:
        raise SystemExit("The recorded WAITING answer has no status line to derive READY from.")
    (blast / "ready.txt").write_bytes(waiting.replace(b"Status=WAITING", b"Status=READY\n\tThereAreHits=yes", 1))
    (blast / "result.xml").write_bytes(SAMPLE_XML.encode("utf-8"))
    index["blast"]["ready_derived_from_waiting"] = True
    index["blast"]["xml_source"] = "analyses/_blast/selftest.py SAMPLE_XML"


def scrub(index: dict) -> None:
    """Removes what identifies a session or a person from the recorded NCBI pages (the only edit of a recording)."""
    for path in (HERE / "blast").glob("*.txt"):
        data = re.sub(rb"(MYNCBI(?:%5F|_)USER(?:=|%3D))[0-9]+", rb"\g<1>00000000000", path.read_bytes())
        # Page and session identifiers of NCBI's pages: the values become zeros of the same length.
        data = re.sub(rb'(<meta name="ncbi_(?:sessionid|phid)" content=")([^"]*)',
                      lambda m: m.group(1) + b"0" * len(m.group(2)), data)
        path.write_bytes(data)
    for path in (HERE / "literature").iterdir():
        data = path.read_bytes()
        cleaned = re.sub(rb"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", b"[address removed]", data)
        if cleaned != data:
            path.write_bytes(cleaned)


def record_blast(index: dict) -> bool:
    exchanges.clear()
    (HERE / "blast").mkdir(exist_ok=True)
    install_transport(recording_open_request, {})
    ready = False
    waiting_seen = False
    try:
        client = NCBIBlastClient()
        parameters = BlastParameters(program=BLAST_PROGRAM, database=BLAST_DATABASE, max_target_seqs=5).normalized()
        rid, rtoe, put = client.submit(blast_query(), parameters)
        print(f"submitted: RID {rid}, RTOE {rtoe}")
        (HERE / "blast" / "put.txt").write_text(put, encoding="utf-8", newline="")
        started = time.monotonic()
        while time.monotonic() - started < BLAST_CEILING_SECONDS:
            time.sleep(POLL_SECONDS)
            status, text = client.status(rid)
            print(f"status after {time.monotonic() - started:.0f} s: {status}")
            if status == "WAITING" and not waiting_seen:
                waiting_seen = True
                (HERE / "blast" / "waiting.txt").write_text(text, encoding="utf-8", newline="")
            if status == "READY":
                (HERE / "blast" / "ready.txt").write_text(text, encoding="utf-8", newline="")
                (HERE / "blast" / "result.xml").write_text(client.fetch_xml(rid), encoding="utf-8", newline="")
                ready = True
                break
            if status != "WAITING":
                print(f"stopping on status {status}")
                break
        index["blast"] = {"rid": rid, "query": blast_query().sequence, "program": BLAST_PROGRAM, "database": BLAST_DATABASE,
                          "waiting_recorded": waiting_seen, "ready": ready}
    finally:
        uninstall_transport()
    if not ready:
        if not waiting_seen:
            raise SystemExit("NCBI did not report WAITING in this run, so there is no WAITING page to record; "
                             "waiting.txt from an earlier run is not reused. Run the recorder again.")
        use_selftest_fallback(index)
    return ready


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-blast", action="store_true")
    arguments = parser.parse_args()
    index: dict = {"query": QUERY, "max_results": MAX_RESULTS, "recorded_utc": time.strftime("%Y-%m-%d", time.gmtime()), "literature": {}}
    record_literature(index)
    if arguments.no_blast:
        previous = HERE / "recording.json"
        if previous.exists():
            index["blast"] = json.loads(previous.read_text(encoding="utf-8"))["blast"]
    else:
        record_blast(index)
    scrub(index)
    (HERE / "recording.json").write_text(json.dumps(index, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="")
    print("done")


if __name__ == "__main__":
    main()
