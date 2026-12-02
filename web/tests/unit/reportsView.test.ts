// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ReportsView from "../../src/app/modules/reports/ReportsView.svelte";
import { session, type RecordInfo } from "../../src/app/state/session.svelte";

const RECORD: RecordInfo = {
  index: 0, identifier: "x", description: "", length: 10, topology: "linear", alphabet: "DNA", type_evidence: "CONFIRMED",
  type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-0", source_name: "x.fasta",
};
// A report longer than one window, as the engine keeps it in the worker.
const MARKDOWN = `# Report\n${"line of the markdown report\n".repeat(1500)}### protein #1\n`;

afterEach(() => {
  cleanup();
  session.attach(null);
  session.records = [];
  session.selected = null;
  session.results = {};
  session.runStatus = {};
  session.notices = [];
});

function attach() {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      if (fn === "pipeline_status") {
        return { header: "x", length: 10, topology: "linear", sequence_sha256: null, source_path: null, selected_orf_rank: null,
          rna_source: null, protein_source: null, analyses: [{ key: "sequence", label: "Sequence", stored: 1 }] };
      }
      if (fn === "session_report") {
        return { filename: "synapse_report_20260101_000000.md", text_result_id: "session_report-1",
          text: { total: MARKDOWN.length, first: MARKDOWN.slice(0, 20_000) } };
      }
      if (fn === "text_window") {
        const start = args.start as number;
        return { start, text: MARKDOWN.slice(start, start + (args.length as number)), total_length: MARKDOWN.length };
      }
      throw new Error(`unexpected ${fn}`);
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.records = [RECORD];
  session.selected = RECORD;
  return calls;
}

describe("Reports & export", () => {
  it("builds the Markdown preview only on a click, never on opening the tab or on a change of a run status", async () => {
    const calls = attach();
    render(ReportsView);
    await screen.findByTestId("status-sequence");
    await fireEvent.click(screen.getByRole("tab", { name: "Export Report" }));
    await screen.findByTestId("export-note");
    session.runStatus = { overview: "done" };
    session.runStatus = { overview: "running" };
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.some((c) => c.fn === "session_report")).toBe(false);
    expect(screen.queryByTestId("report-preview")).toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Show preview" }));
    const pre = await screen.findByTestId("report-preview");
    // The text is assembled from the worker's windows and equals the engine's.
    await waitFor(() => expect(pre.textContent).toBe(MARKDOWN));
    expect(calls.filter((c) => c.fn === "session_report")).toHaveLength(1);
    expect(calls.filter((c) => c.fn === "text_window").length).toBeGreaterThan(0);

    // A change of the session does not rebuild it: it says the preview is old.
    session.runStatus = { overview: "done" };
    await screen.findByTestId("preview-stale");
    expect(calls.filter((c) => c.fn === "session_report")).toHaveLength(1);
  });

  it("the downloads read the report in windows and save the engine's text", async () => {
    attach();
    const saved: Blob[] = [];
    Object.assign(URL, { createObjectURL: (blob: Blob) => (saved.push(blob), "blob:x"), revokeObjectURL: () => undefined });
    render(ReportsView);
    await fireEvent.click(await screen.findByRole("tab", { name: "Export Report" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Download Markdown (summary)" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(await saved[0].text()).toBe(MARKDOWN);
  });
});
