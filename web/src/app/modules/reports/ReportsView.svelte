<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // Reports & export: the terminal's "Pipeline status" (choice P) and its report export (choice R) for the selected
  // record. The texts come from the engine; the page only shows them and saves them as downloads.
  import { untrack } from "svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import { session, type PipelineStatus, type ReportFile } from "../../state/session.svelte";
  import { downloadText } from "../shared/download";
  import PipelineStatusView from "./PipelineStatus.svelte";

  const TABS = [
    { id: "status", label: "Session Status" },
    { id: "export", label: "Export Report" },
  ];
  // The terminal's own note (synapse_gen/app.py export_report_interactive).
  const NOTE = "Report of all results stored in this session; use .json (complete) or .md (summary).";
  const MIME = { json: "application/json", md: "text/markdown" } as const;

  let current = $state("status");
  let status: PipelineStatus | null = $state.raw(null);
  /** The Markdown preview, built only when the user asks for it, with the session signature it was built for. */
  let preview: { file: ReportFile; signature: string } | null = $state.raw(null);
  let busy = $state(false);
  let loads = 0;

  /** Everything the status and the report depend on: the record, its ORF and every stored result. */
  const signature = $derived(
    JSON.stringify([
      session.selected?.sha256, session.selectedOrf?.key,
      Object.values(session.results).map((view) => view.result_id), session.runStatus,
    ]),
  );

  async function refreshStatus() {
    const load = ++loads;
    const next = await session.pipelineStatus();
    if (load === loads) status = next;
  }

  // The status is small and follows the session. The report is built (all results, in the worker's memory) only on a
  // click: never on opening the tab or on a change of a run status (a genome's report takes minutes and is large).
  $effect(() => {
    void signature;
    const tab = current;
    if (tab === "status") untrack(() => void refreshStatus());
  });

  async function showPreview() {
    busy = true;
    const asked = signature;
    try {
      const file = await session.sessionReport("md");
      if (file) preview = { file, signature: asked };
    } finally {
      busy = false;
    }
  }

  async function download(fmt: "json" | "md") {
    busy = true;
    try {
      const file = await session.sessionReport(fmt);
      if (file) downloadText(file.filename, file.parts, MIME[fmt]);
    } finally {
      busy = false;
    }
  }
</script>

<h1 class="module">Reports &amp; export</h1>

<ModuleFrame tabs={TABS} bind:current status="idle" view={null} onRunAgain={() => {}} open={["status", "export"]}>
  {#snippet body(tab)}
    {#if tab === "status"}
      {#if status}<PipelineStatusView {status} />{:else}<p class="muted">Reading the session status…</p>{/if}
    {:else}
      <p class="note" data-testid="export-note">{NOTE}</p>
      <div class="row">
        <button type="button" class="btn primary" disabled={busy} onclick={() => download("json")}>Download JSON (complete)</button>
        <button type="button" class="btn" disabled={busy} onclick={() => download("md")}>Download Markdown (summary)</button>
      </div>
      <h2>Markdown preview</h2>
      <div class="row">
        <button type="button" class="btn" disabled={busy} onclick={showPreview}>{preview ? "Refresh preview" : "Show preview"}</button>
      </div>
      {#if preview}
        {#if preview.signature !== signature}
          <p class="note" role="status" data-testid="preview-stale">The session changed since this preview was made. Choose Refresh preview to update it.</p>
        {/if}
        <pre class="preview" tabindex="0" aria-label="Markdown report preview" data-testid="report-preview">{preview.file.parts.join("")}</pre>
      {:else}
        <p class="muted">The preview is built when you choose Show preview.</p>
      {/if}
    {/if}
  {/snippet}
</ModuleFrame>

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  h2 { font-size: 15px; margin: 18px 0 8px; }
  .muted { color: var(--muted); margin: 0; }
  .note { margin: 0 0 10px; font-size: 13px; color: var(--muted); }
  .row { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .preview { max-height: 28rem; overflow: auto; margin: 0; padding: 10px 12px; font-size: 12px; line-height: 1.5; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .preview:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
