<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Mutation Report": the engine's report text of the comparison with the global alignment (the terminal's
  // print_mutation_report with include_alignment); it carries the coding analysis once the coding run has made one.
  import Notice from "../../components/Notice.svelte";

  let { text, failed, codingOmitted = false }: { text: string | null; failed: boolean; codingOmitted?: boolean } = $props();
</script>

{#if codingOmitted}
  <Notice level="note" text="The coding analysis is not part of this report: the selected ORF changed since it ran. Run the coding analysis again to include it." />
{/if}

{#if failed}
  <p class="muted">The report could not be read; the message above says why.</p>
{:else if text === null}
  <p class="muted">Reading the report…</p>
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <pre class="report" data-testid="mutation-report-text" role="region" aria-label="Mutation report, scrollable" tabindex="0">{text}</pre>
{/if}

<style>
  .report { margin: 0; padding: 10px 14px; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; font-family: ui-monospace, Consolas, monospace; font-size: 12px; line-height: 1.45; overflow: auto; max-height: 36rem; white-space: pre; }
  .report:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .muted { color: var(--muted); margin: 0; font-size: 13px; }
</style>
