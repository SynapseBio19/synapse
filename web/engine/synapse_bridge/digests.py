# SPDX-License-Identifier: AGPL-3.0-or-later
"""The digest of a complete AnalysisResult: the proof that the browser computes what the native engine computes.

`digest_of` is the one function both sides use (the browser through the registered `result_digest`, the native
check `web/engine/identity/native_digests.py` by importing it), so the canonicalization cannot differ. It is the
spike's method (docs/superpowers/specs/2026-11-26-spike-findings.md section 1): the SHA-256 of
`core.report.canonical_json` of the whole result without the two fields that name the run, not the science
(`created_at`, `python_version`).
"""

from __future__ import annotations

import hashlib
import json
import re

from core.models import AnalysisResult
from core.report import canonical_json, to_jsonable

from . import session as _session
from .dispatch import register

# Fields of an AnalysisResult that describe when and where it ran, not what it computed.
RUN_FIELDS = ("created_at", "python_version")


# Network results also carry the moments of the search: the literature run's id and its two UTC stamps, the BLAST
# run's submit and completion stamps. They name the run, not the science, and are removed here, once, for every
# digest (result, report, export text) on both sides.
LITERATURE_RUN_FIELDS = ("run_id", "started_at_utc", "completed_at_utc")
BLAST_RUN_FIELDS = ("submitted_at_utc", "completed_at_utc")
_LITERATURE_RUN_ID = re.compile(r"LIT-\d{8}T\d{6}-\d{6}Z")
_UTC_STAMP = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?\+00:00")


def _without_run_moments(module: object, data: object) -> None:
    """Removes the run id and the stamps from a literature or BLAST result's `data` (a jsonable dict), in place."""
    if not isinstance(data, dict):
        return
    if module == "literature" and isinstance(data.get("run"), dict):
        for name in LITERATURE_RUN_FIELDS:
            data["run"].pop(name, None)
    if module == "blast" and isinstance(data.get("metadata"), dict):
        for name in BLAST_RUN_FIELDS:
            data["metadata"].pop(name, None)


def strip_run_text(text: str) -> str:
    """`text` (an export of a literature or BLAST run) without the literature run id and the UTC stamps."""
    return _UTC_STAMP.sub("<time>", _LITERATURE_RUN_ID.sub("<run id>", text))


def text_digest(text: str) -> str:
    """SHA-256 (hex) of an export text after `strip_run_text`."""
    return hashlib.sha256(strip_run_text(text).encode("utf-8")).hexdigest()


def digest_of(result: AnalysisResult) -> str:
    """SHA-256 (hex) of the canonical JSON of `result` without `RUN_FIELDS` (and, for a literature or BLAST result,
    without the moments of the run)."""
    payload = to_jsonable(result)
    for name in RUN_FIELDS:
        payload.pop(name, None)
    _without_run_moments(payload.get("module"), payload.get("data"))
    if payload.get("module") == "blast":
        _without_run_moments("blast", {"metadata": payload.get("parameters")})  # the stored parameters are the metadata
    return hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()


# What a session report holds that names the run or the interpreter, not the science.
REPORT_RUN_FIELDS = ("generated_at",)
REPORT_SOFTWARE_FIELDS = ("python_version", "platform")


def report_digest(report: dict) -> str:
    """SHA-256 (hex) of the canonical JSON of a session report (`core.report.build_analysis_report`) without the
    clock, the interpreter and the platform (Pyodide's differ from the native ones) and, in every analysis entry,
    `RUN_FIELDS`. Both the bridge and the native identity check use it."""
    payload = json.loads(json.dumps(to_jsonable(report)))
    for name in REPORT_RUN_FIELDS:
        payload.pop(name, None)
    for name in REPORT_SOFTWARE_FIELDS:
        payload.get("software", {}).pop(name, None)
    for entry in payload.get("analyses", []):
        for name in RUN_FIELDS:
            entry.pop(name, None)
        if entry.get("module") == "blast":
            # The entry's parameters are the run's metadata, and `data_sha256` hashes data that holds the stamps.
            _without_run_moments("blast", {"metadata": entry.get("parameters")})
            _without_run_moments("blast", entry.get("data"))
            entry.pop("data_sha256", None)
    return hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()


@register("report_text_digest")
def report_text_digest(text: str) -> str:
    """The `report_digest` of a session report's JSON text, as `session_report("json")` returned it."""
    return report_digest(json.loads(text))


@register("export_text_digest")
def export_text_digest(text: str) -> str:
    """The `text_digest` of a literature or BLAST export text, as the page read it through `text_window`."""
    return text_digest(text)


@register("result_digest")
def result_digest(result_id: str) -> str:
    """The digest of the exact AnalysisResult the engine returned for `result_id` (not the reshaped view)."""
    result = _session.session.results.get(result_id)
    if result is None:
        raise ValueError(f"No result with id {result_id}.")
    return digest_of(result)
