# SPDX-License-Identifier: AGPL-3.0-or-later
"""JSON-safe views of engine results for the browser."""

from __future__ import annotations

from typing import Any

from core.report import to_jsonable


def result_view(result: Any, result_id: str, data: Any = None) -> dict:
    """Describe an AnalysisResult; `data` overrides result.data when not None."""
    shown = result.data if data is None else data
    return {
        "result_id": to_jsonable(result_id),
        "module": to_jsonable(result.module),
        "parameters": to_jsonable(result.parameters),
        "warnings": to_jsonable(result.warnings),
        "limitations": to_jsonable(result.limitations),
        "input_sha256": to_jsonable(result.input_sequence_sha256),
        "input_description": to_jsonable(result.input_description),
        "synapse_version": to_jsonable(result.synapse_version),
        "python_version": to_jsonable(result.python_version),
        "created_at": to_jsonable(result.created_at),
        "data": to_jsonable(shown),
    }
