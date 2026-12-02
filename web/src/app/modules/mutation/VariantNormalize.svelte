<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Normalize Variants" (terminal choice 3): the VCF contig that is the selected record is chosen from the VCF's own
  // contigs (the terminal lists them and asks); "None: trim only" trims the common bases without a reference. The REF
  // check, the counts and the NOTEs are the engine's.
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { session } from "../../state/session.svelte";
  import { variants } from "../../state/variants.svelte";
  import { normalizedText, referenceCheckText } from "./variantFormat";

  const uid = $props.id();
  const busy = $derived(variants.status === "running");
  const record = $derived(session.selected);
  let contig = $state("");
  // A contig that left the VCF (a new load) is not a choice any more.
  const chosen = $derived(variants.contigs.includes(contig) ? contig : "");
  const info = $derived(variants.normalized);

  function run(event: Event) {
    event.preventDefault();
    void variants.normalize(chosen === "" ? null : chosen);
  }
</script>

{#if variants.count === 0}
  <Notice level="note" text="No variants loaded." />
{:else}
  <form class="card" aria-label="Normalize Variants" novalidate onsubmit={run}>
    {#if record}
      <p class="line">Loaded Synapse sequence: {record.identifier} ({formatInt(record.length)} bp)</p>
      <p class="line">VCF positions must be 1-based positions on this exact sequence.</p>
    {:else}
      <p class="line">No Synapse sequence loaded: variants are trimmed only (no REF check, no repeat shift).</p>
    {/if}
    <div class="field">
      <label for="{uid}-contig">Contig to map onto the loaded sequence</label>
      <select id="{uid}-contig" value={chosen} onchange={(e) => (contig = e.currentTarget.value)}>
        <option value="">None: trim only</option>
        {#each variants.contigs as name (name)}<option value={name}>{name}</option>{/each}
      </select>
    </div>
    <button type="submit" class="btn primary" disabled={busy}>Normalize variants</button>
  </form>
  {#if info}
    <section class="result" aria-label="Normalization result" data-testid="variants-normalized">
      {#if info.reference_check}<p>{referenceCheckText(info.reference_check)}</p>{/if}
      <p>{normalizedText(info.with_reference + info.without_reference, info.with_reference, info.without_reference)}</p>
      {#each info.notes as note}<Notice level="note" text={note} />{/each}
    </section>
  {/if}
{/if}

<style>
  .card { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; }
  .line { margin: 0; font-size: 13px; color: var(--muted); }
  .field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted); }
  select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; min-width: 14rem; }
  select:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .result p { margin: 0 0 6px; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
