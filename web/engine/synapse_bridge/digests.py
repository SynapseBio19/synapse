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


@register("result_digest")
def result_digest(result_id: str) -> str:
    """The digest of the exact AnalysisResult the engine returned for `result_id` (not the reshaped view)."""
    result = _session.session.results.get(result_id)
    if result is None:
        raise ValueError(f"No result with id {result_id}.")
    return digest_of(result)
