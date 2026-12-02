# SPDX-License-Identifier: AGPL-3.0-or-later
"""The Reports module bridge: the pipeline status, the session report and the report of one result.

The texts are the terminal's: `PipelineContext.status_report()` (what choice "P" draws), and `core.report`'s
`build_analysis_report` / `report_to_markdown` written exactly as `export_analysis_report` writes them. Nothing is
written to disk: the page saves the returned text as a download (inventory: docs/superpowers/plans/2026-12-02-web-03-inventory.md, Reports).
"""

from __future__ import annotations

import copy
import json
from datetime import datetime

from core.report import build_analysis_report, report_to_markdown

from . import session as _session
from .dispatch import TOO_LARGE, register


def _stamp() -> str:
    """The terminal's file-name stamp (`export_report_interactive`)."""
    return datetime.now().strftime("%Y%m%d_%H%M%S")


def _json_text(report: dict) -> str:
    # Exactly the text `export_analysis_report` writes for a .json path.
    return json.dumps(report, indent=2, ensure_ascii=False, sort_keys=False) + "\n"


@register("pipeline_status")
def pipeline_status() -> dict:
    """The terminal's "Pipeline status" (choice P) as data: `PipelineContext.status_report()` of the selected record."""
    _session._require_record()
    return _session.session.pipeline.context.status_report()


@register("session_report")
def session_report(fmt: str) -> dict:
    """The report of every result stored for the selected record: `{"filename", "text"}` for "json" (complete) or
    "md" (summary). The text stays in the worker: the reply is `{"filename", "text_result_id", "text": {"total",
    "first"}}` and the page reads the rest through `text_window` (field `text`)."""
    if fmt not in ("json", "md"):
        raise ValueError('The report format must be "json" or "md".')
    _session._require_record()
    try:
        report = build_analysis_report(_session.session.pipeline)
        text = _json_text(report) if fmt == "json" else report_to_markdown(report)
    except MemoryError:
        raise ValueError(TOO_LARGE) from None
    return {"filename": f"synapse_report_{_stamp()}.{fmt}", **_session._keep_text("session_report", text)}


@register("result_json")
def result_json(result_id: str) -> dict:
    """The JSON report of one result: the session report's input section and that result alone (windowed like
    `session_report`)."""
    result = _session.session.results.get(result_id)
    if result is None:
        raise ValueError(f"No result with id {result_id}.")
    _session._require_record()
    # A copy of the context that holds only this result; the pipeline itself is not touched.
    context = copy.copy(_session.session.pipeline.context)
    context.results = {result.module: [result]}
    try:
        text = _json_text(build_analysis_report(context))
    except MemoryError:
        raise ValueError(TOO_LARGE) from None
    return {"filename": f"synapse_{result.module}_{_stamp()}.json", **_session._keep_text("result_json", text)}
