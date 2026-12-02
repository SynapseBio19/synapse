<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's Input group: "Load VCF" (a file or pasted text; the text replaces the working set) and "Add Variant
  // Manually" (chromosome/contig, position, reference, alternative, quality; FILTER stays UNFILTERED). Nothing runs until
  // the user chooses the button. The counts and NOTEs are the engine's.
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { variants } from "../../state/variants.svelte";
  import VcfSource from "./VcfSource.svelte";

  let { mode }: { mode: "load" | "add" } = $props();
  const uid = $props.id();
  const busy = $derived(variants.status === "running");

  let source = $state({ name: "pasted.vcf", text: "" });
  let split = $state(true);
  let chromosome = $state("");
  let position = $state("");
  let reference = $state("");
  let alternative = $state("");
  let quality = $state("");

  function load(event: Event) {
    event.preventDefault();
    void variants.load(source.name, source.text, split);
  }

  /** The typed text as the engine's field: a whole number, or the text itself (the engine's ERROR names it). */
  const whole = (value: string): unknown => (/^\s*-?\d+\s*$/.test(value) ? Number(value) : value);
  const decimal = (value: string): unknown =>
    value.trim() === "" ? null : /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(value) ? Number(value) : value;

  function add(event: Event) {
    event.preventDefault();
    void variants.add(chromosome, whole(position), reference, alternative, decimal(quality));
  }
</script>

{#if mode === "load"}
  <form class="card" aria-label="Load VCF" novalidate onsubmit={load}>
    <VcfSource label="VCF" bind:source legend="VCF text or file" />
    <label class="check"><input type="checkbox" bind:checked={split} /> Split multi-allelic records into one variant per ALT allele</label>
    <button type="submit" class="btn primary" disabled={busy}>Load VCF</button>
  </form>
  {#if variants.loaded}
    <p class="result" data-testid="variants-loaded">Loaded {formatInt(variants.loaded.loaded)} variant(s).</p>
    {#each variants.loaded.notes as note}<Notice level="note" text={note} />{/each}
  {/if}
{:else}
  <form class="card" aria-label="Add Variant Manually" novalidate onsubmit={add}>
    <div class="grid">
      <div class="field"><label for="{uid}-chrom">Chromosome/contig</label><input id="{uid}-chrom" bind:value={chromosome} autocomplete="off" /></div>
      <div class="field"><label for="{uid}-pos">Position</label><input id="{uid}-pos" bind:value={position} inputmode="numeric" autocomplete="off" /></div>
      <div class="field"><label for="{uid}-ref">Reference allele</label><input id="{uid}-ref" bind:value={reference} autocomplete="off" /></div>
      <div class="field"><label for="{uid}-alt">Alternative allele</label><input id="{uid}-alt" bind:value={alternative} autocomplete="off" /></div>
      <div class="field"><label for="{uid}-qual">Quality (empty for unknown)</label><input id="{uid}-qual" bind:value={quality} inputmode="decimal" autocomplete="off" /></div>
    </div>
    <p class="hint">The position is 1-based on the contig, as in a VCF. The variant is added unfiltered (FILTER stays UNFILTERED).</p>
    <button type="submit" class="btn primary" disabled={busy}>Add variant</button>
  </form>
  {#if variants.added}<p class="result" data-testid="variants-added">Added: {variants.added}</p>{/if}
{/if}

<style>
  .card { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; }
  .card :global(.source) { align-self: stretch; }
  .grid { display: flex; flex-wrap: wrap; gap: 10px 16px; }
  .field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted); }
  .field input { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; width: 14rem; max-width: 100%; box-sizing: border-box; }
  .field input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .check { font-size: 13px; }
  .hint { margin: 0; font-size: 12px; color: var(--muted); }
  .result { margin: 0 0 10px; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
