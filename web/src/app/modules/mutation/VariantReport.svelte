<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Full Variant Report" (terminal choice 11): the engine's report text (`build_variant_report`, the first 100
  // variants). It is read when the user asks for it, in windows.
  import Notice from "../../components/Notice.svelte";
  import { variants } from "../../state/variants.svelte";

  const busy = $derived(variants.status === "running");
  const report = $derived(variants.report);
</script>

{#if variants.count === 0}
  <Notice level="note" text="No variants loaded." />
{:else}
  <button type="button" class="btn primary" disabled={busy} onclick={() => void variants.loadReport()}>Show report</button>
  {#if report.failed}
    <p class="muted">The report could not be read; the message above says why.</p>
  {:else if report.text !== null}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <pre class="report" data-testid="variant-report-text" role="region" aria-label="Variant report, scrollable" tabindex="0">{report.text}</pre>
  {:else}
    <p class="muted">Nothing is built until you choose Show report.</p>
  {/if}
{/if}

<style>
  .report { margin: 0; padding: 10px 14px; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; font-family: ui-monospace, Consolas, monospace; font-size: 12px; line-height: 1.45; overflow: auto; max-height: 36rem; white-space: pre; }
  .report:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .muted { color: var(--muted); margin: 10px 0 0; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; margin-bottom: 12px; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
