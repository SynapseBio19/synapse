<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Compare Variant Sets" (terminal choice 7): the loaded variants against a second VCF (a file or pasted text).
  // Neither set changes. Left, Right and Shared are counts of distinct (CHROM, POS, REF, ALT); the Jaccard similarity
  // has 4 decimals. The lists are the engine's (`format_variant` lines).
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { variants } from "../../state/variants.svelte";
  import ProteinFields from "../protein/ProteinFields.svelte";
  import VariantTable from "./VariantTable.svelte";
  import { jaccardText, type Listing, type VariantItem } from "./variantFormat";
  import VcfSource from "./VcfSource.svelte";

  const uid = $props.id();
  const busy = $derived(variants.status === "running");
  let source = $state({ name: "pasted.vcf", text: "" });

  function run(event: Event) {
    event.preventDefault();
    void variants.compare(source.name, source.text);
  }

  interface Comparison {
    left_count: number;
    right_count: number;
    shared_count: number;
    jaccard_similarity: number;
    only_in_left: Listing<VariantItem[]>;
    only_in_right: Listing<VariantItem[]>;
    shared: Listing<VariantItem[]>;
  }
  const view = $derived(variants.comparison);
  const data = $derived(view ? (view.data as unknown as Comparison) : null);
</script>

{#if variants.count === 0}
  <Notice level="note" text="No variants loaded." />
{:else}
  <form class="card" aria-label="Compare Variant Sets" novalidate onsubmit={run}>
    <VcfSource label="second VCF" bind:source legend="Second VCF set" />
    <button type="submit" class="btn primary" disabled={busy}>Compare variant sets</button>
  </form>
  {#if view && data}
    <ProteinFields
      title="Variant set comparison"
      rows={[
        ["Left variants", formatInt(data.left_count)],
        ["Right variants", formatInt(data.right_count)],
        ["Shared variants", formatInt(data.shared_count)],
        ["Jaccard similarity", jaccardText(data.jaccard_similarity)],
      ]}
    />
    {#each view.warnings as warning}<Notice level="warning" text={warning} />{/each}
    <section class="block" aria-labelledby="{uid}-left">
      <h3 id="{uid}-left">Only in current set</h3>
      <VariantTable label="Only in current set" resultId={view.result_id} field="only_in_left" list={data.only_in_left} empty="None." />
    </section>
    <section class="block" aria-labelledby="{uid}-right">
      <h3 id="{uid}-right">Only in second set</h3>
      <VariantTable label="Only in second set" resultId={view.result_id} field="only_in_right" list={data.only_in_right} empty="None." />
    </section>
    <section class="block" aria-labelledby="{uid}-shared">
      <h3 id="{uid}-shared">Shared variants</h3>
      <VariantTable label="Shared variants" resultId={view.result_id} field="shared" list={data.shared} empty="None." />
    </section>
  {:else if !busy}
    <p class="muted">Give the second VCF as a file or as pasted text. Nothing runs until you choose Compare variant sets.</p>
  {/if}
{/if}

<style>
  .card { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; }
  .card :global(.source) { align-self: stretch; }
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  .muted { color: var(--muted); margin: 0; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
