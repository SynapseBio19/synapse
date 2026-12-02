<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Export VCF" / "Export TSV" (terminal choices 9 and 10): the engine writes the text of the loaded variants (not of the
  // filter view) and the page saves it under the engine's file name, in the browser; nothing is uploaded.
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { variants } from "../../state/variants.svelte";

  let { fmt }: { fmt: "vcf" | "tsv" } = $props();
  const busy = $derived(variants.status === "running");
  const label = $derived(fmt === "vcf" ? "VCF" : "TSV");
  const done = $derived(variants.exported && variants.exported.filename.endsWith(`.${fmt}`) ? variants.exported : null);
</script>

{#if variants.count === 0}
  <Notice level="note" text="No variants loaded." />
{:else}
  <p class="muted">Exports the {formatInt(variants.count)} loaded variant(s), not the filter view.</p>
  <button type="button" class="btn primary" disabled={busy} onclick={() => void variants.exportAs(fmt)}>Export {label}</button>
  {#if done}
    <p class="result" data-testid="variants-exported">{label} exported: {done.filename} ({formatInt(done.characters)} characters)</p>
  {/if}
{/if}

<style>
  .muted { color: var(--muted); margin: 0 0 10px; font-size: 13px; }
  .result { margin: 10px 0 0; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
