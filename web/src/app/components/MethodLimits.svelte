<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { downloadText } from "../modules/shared/download";
  import { session, type ResultView } from "../state/session.svelte";
  import Notice from "./Notice.svelte";
  import { noChecksumReason } from "./checksumReason";

  /** `summary`: an optional one-line reading of the engine's parameters, shown above the table. */
  let { view, summary }: { view: ResultView; summary?: string } = $props();
  let copied = $state(false);
  let copyFailed = $state(false);
  let saving = $state(false);

  const params = $derived(Object.entries(view.parameters));
  const created = $derived(view.created_at.replace("T", " ").replace(/\+00:00$/, " UTC"));

  function show(value: unknown): string {
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
      ? String(value)
      : JSON.stringify(value);
  }

  async function copy() {
    copyFailed = false;
    try {
      await navigator.clipboard.writeText(view.input_sha256 ?? "");
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      copied = false;
      copyFailed = true;
    }
  }

  /** Saves this result's JSON report (the session report's input section and this result alone). */
  async function downloadJson() {
    saving = true;
    try {
      const file = await session.resultJson(view.result_id);
      if (file) downloadText(file.filename, file.parts, "application/json");
    } finally {
      saving = false;
    }
  }
</script>

<details class="method" open>
  <summary>Method &amp; limits</summary>
  {#if summary}<p class="lead">{summary}</p>{/if}

  <h4>Parameters</h4>
  {#if params.length > 0}
    <table>
      <thead><tr><th scope="col">Parameter</th><th scope="col">Value</th></tr></thead>
      <tbody>
        {#each params as [key, value]}
          <tr><th scope="row" class="mono">{key}</th><td class="mono">{show(value)}</td></tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <p class="muted">No parameters.</p>
  {/if}

  {#if view.warnings.length > 0}
    <div class="warnings">
      {#each view.warnings as text}<Notice level="warning" {text} />{/each}
    </div>
  {/if}

  <h4>Limitations</h4>
  {#if view.limitations.length > 0}
    <ul>{#each view.limitations as text}<li>{text}</li>{/each}</ul>
  {:else}
    <p class="muted">The engine reported no limitations for this result.</p>
  {/if}

  <h4>Record of this run</h4>
  <dl>
    <dt>Input</dt><dd>{view.input_description}</dd>
    <dt>Input SHA-256</dt>
    <dd>
      {#if view.input_sha256}
        <code class="mono" data-testid="sha-prefix">{view.input_sha256.slice(0, 16)}</code>…
        <button type="button" class="btn" onclick={copy} title={view.input_sha256}>Copy full SHA-256</button>
        {#if copied}<span class="ok" role="status">Copied</span>{/if}
        {#if copyFailed}<span class="bad" role="status">Copying is not available in this browser.</span>{/if}
      {:else}
        <span class="muted">{noChecksumReason(view.module)}</span>
      {/if}
    </dd>
    <dt>Synapse version</dt><dd>{view.synapse_version}</dd>
    <dt>Python version</dt><dd>{view.python_version}</dd>
    <dt>Created</dt><dd><time datetime={view.created_at}>{created}</time></dd>
  </dl>
  <p class="download"><button type="button" class="btn" disabled={saving} onclick={downloadJson}>Download result (JSON)</button></p>
</details>

<style>
  .method { background: var(--panel2); border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; margin-bottom: 14px; }
  summary { cursor: pointer; color: var(--cyan); }
  summary:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  h4 { font-size: 13px; margin: 12px 0 4px; color: var(--text); }
  .method { min-width: 0; }
  table { border-collapse: collapse; font-size: 13px; width: 100%; }
  th, td { text-align: left; padding: 4px 12px 4px 0; border-bottom: 1px solid var(--line); font-weight: normal; }
  /* Long values (a list of enzymes, a JSON config) wrap inside the box; the names stay in one piece where they fit. */
  td { overflow-wrap: anywhere; }
  th[scope="row"] { overflow-wrap: break-word; }
  thead th { color: var(--muted); }
  ul { margin: 0; padding-left: 18px; color: var(--muted); }
  .muted { color: var(--muted); margin: 0; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 0; font-size: 13px; }
  dt { color: var(--muted); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 2px 10px; font: inherit; font-size: 12px; cursor: pointer; margin-left: 6px; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .ok { color: var(--green); margin-left: 6px; }
  .bad { color: var(--red); margin-left: 6px; }
  .warnings { margin-top: 10px; }
  .download { margin: 10px 0 0; }
  .download .btn { margin-left: 0; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .lead { margin: 8px 0 0; font-size: 13px; color: var(--text); }
</style>
