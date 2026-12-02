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

from core.models import AnalysisResult
from core.report import canonical_json, to_jsonable

from . import session as _session
from .dispatch import register

# Fields of an AnalysisResult that describe when and where it ran, not what it computed.
RUN_FIELDS = ("created_at", "python_version")


def digest_of(result: AnalysisResult) -> str:
    """SHA-256 (hex) of the canonical JSON of `result` without `RUN_FIELDS`."""
    payload = to_jsonable(result)
    for name in RUN_FIELDS:
        payload.pop(name, None)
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
    return hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()


@register("report_text_digest")
def report_text_digest(text: str) -> str:
    """The `report_digest` of a session report's JSON text, as `session_report("json")` returned it."""
    return report_digest(json.loads(text))


@register("result_digest")
def result_digest(result_id: str) -> str:
    """The digest of the exact AnalysisResult the engine returned for `result_id` (not the reshaped view)."""
    result = _session.session.results.get(result_id)
    if result is None:
        raise ValueError(f"No result with id {result_id}.")
    return digest_of(result)
