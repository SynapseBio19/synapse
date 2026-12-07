# SPDX-License-Identifier: AGPL-3.0-or-later
"""A native `open_request` that answers from the recordings in web/tests/fixtures/network (never from the network).

    install_transport(serve_recorded("literature"), {})

Literature requests are answered by the recording of the same method and URL; a request the recording does not
hold gets the recording of the same provider endpoint (same host and path), so another query or result count
still receives the recorded articles; any other URL answers 404. The BLAST stand-in answers by command: `Put`
returns the recorded submission (whatever the form fields), a `SearchInfo` request returns the recorded WAITING
answer for the first `waiting_polls` requests and the recorded READY answer after that, an XML request returns the
recorded result. A request ID other than the recorded one gets `Status=UNKNOWN`, as NCBI answers for an expired one.
`web/tests/e2e/net-standins.ts` serves the same files over HTTP with the same rules.
"""

from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

FIXTURES = Path(__file__).resolve().parents[2] / "tests" / "fixtures" / "network"
BLAST_PATH = "/Blast.cgi"

Reply = "tuple[int, dict[str, str], bytes]"


def load_recording() -> dict:
    return json.loads((FIXTURES / "recording.json").read_text(encoding="utf-8"))


def read_fixture(relative: str) -> bytes:
    return (FIXTURES / relative).read_bytes()


def _endpoint(url: str) -> str:
    parts = urlsplit(url)
    return f"{parts.netloc}{parts.path}"


class RecordedRequests:
    """Callable with the `open_request` shape; `calls` lists every request as (method, url, form fields)."""

    def __init__(self, names: "set[str]", waiting_polls: int = 1) -> None:
        self.names = names
        self.waiting_polls = waiting_polls
        self.calls: list[tuple[str, str, dict[str, str]]] = []
        self.status_calls = 0
        self.recording = load_recording()
        self._by_endpoint: dict[str, str] = {}
        for key in self.recording["literature"]:
            self._by_endpoint.setdefault(_endpoint(key.split(" ", 1)[1]), key)

    def count(self, command: str) -> int:
        """How many requests carried CMD=<command> (Put, Get)."""
        return sum(1 for _m, _u, form in self.calls if form.get("CMD") == command)

    def __call__(self, method: str, url: str, headers: dict[str, str], body: "bytes | None", timeout: float) -> "tuple[int, dict[str, str], bytes]":
        fields = {key: values[-1] for key, values in parse_qs(urlsplit(url).query, keep_blank_values=True).items()}
        if body:
            fields.update({key: values[-1] for key, values in parse_qs(body.decode("utf-8"), keep_blank_values=True).items()})
        self.calls.append((method, url, fields))
        if urlsplit(url).path.endswith(BLAST_PATH) and "blast" in self.names:
            return self._blast(method, fields)
        if "literature" in self.names:
            key = f"{method} {url}"
            if key not in self.recording["literature"]:
                key = self._by_endpoint.get(_endpoint(url), "")
            entry = self.recording["literature"].get(key)
            if entry:
                return entry["status"], {"Content-Type": entry["content_type"]}, read_fixture(entry["file"])
        return 404, {"Content-Type": "text/plain"}, b"No recording for this request."

    def _blast(self, method: str, fields: dict[str, str]) -> "tuple[int, dict[str, str], bytes]":
        text = {"Content-Type": "text/html; charset=UTF-8"}
        recorded_rid = self.recording["blast"]["rid"]
        command = fields.get("CMD")
        if method == "POST" and command == "Put":
            return 200, text, read_fixture("blast/put.txt")
        if method == "GET" and command == "Get":
            if fields.get("RID") != recorded_rid:
                return 200, text, b"\n\tStatus=UNKNOWN\n"
            if fields.get("FORMAT_OBJECT") == "SearchInfo":
                self.status_calls += 1
                waiting = self.status_calls <= self.waiting_polls and self.recording["blast"]["waiting_recorded"]
                return 200, text, read_fixture("blast/waiting.txt" if waiting else "blast/ready.txt")
            if fields.get("FORMAT_TYPE") == "XML":
                return 200, {"Content-Type": "application/xml"}, read_fixture("blast/result.xml")
        return 400, {"Content-Type": "text/plain"}, b"Unsupported BLAST request."


def serve_recorded(name: str, waiting_polls: int = 1) -> RecordedRequests:
    """`name` is "literature", "blast" or "all"."""
    names = {"literature", "blast"} if name == "all" else {name}
    if not names <= {"literature", "blast"}:
        raise ValueError(f"Unknown recording set: {name}")
    return RecordedRequests(names, waiting_polls)
