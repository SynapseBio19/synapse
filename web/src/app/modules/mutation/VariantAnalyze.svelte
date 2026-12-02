<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Analyze Variants" (terminal choice 6): the analysis of the loaded variants, in the sections of the terminal's report
  // (the report text itself is under "Full Variant Report"): types, quality, allele frequency, annotation, consequences,
  // substitution spectrum, the variants, the cohort and the engine's notes. Every value is the engine's.
  import Notice from "../../components/Notice.svelte";
  import { formatFixed, formatInt } from "../../format/numbers";
  import { variants } from "../../state/variants.svelte";
  import ProteinFields from "../protein/ProteinFields.svelte";
  import { ratioText } from "./mutationFormat";
  import VariantTable from "./VariantTable.svelte";
  import { dotOr, type CohortData, type Listing, type VariantItem, type VariantStatistics } from "./variantFormat";

  const uid = $props.id();
  const busy = $derived(variants.status === "running");
  const view = $derived(variants.view);
  const data = $derived(
    view
      ? (view.data as unknown as {
          name: string;
          statistics: VariantStatistics;
          variants: Listing<VariantItem[]>;
          cohort_summary: CohortData | null;
          notes: string[];
        })
      : null,
  );
  const consequences = $derived(
    data ? Object.entries(data.statistics.consequence_counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)) : [],
  );
</script>

{#if variants.count === 0}
  <Notice level="note" text="No variants loaded." />
{:else}
  <button type="button" class="btn primary" disabled={busy} onclick={() => void variants.analyze()}>Analyze variants</button>
  {#if variants.analyzed && view && data}
    {@const s = data.statistics}
    <ProteinFields
      title="Variant analysis"
      rows={[["Analysis", data.name], ["Total variants", formatInt(s.total_variants)], ["Unique variants", formatInt(s.unique_variants)]]}
    />
    {#each view.warnings as warning}<Notice level="warning" text={warning} />{/each}
    <ProteinFields
      title="Variant types"
      rows={[
        ["SNVs", formatInt(s.snvs)], ["MNVs", formatInt(s.mnvs)], ["Insertions", formatInt(s.insertions)],
        ["Deletions", formatInt(s.deletions)], ["Indels", formatInt(s.indels)], ["Complex", formatInt(s.complex)],
        ["Symbolic", formatInt(s.symbolic)],
      ]}
    />
    <ProteinFields
      title="Quality"
      rows={[
        ["PASS", formatInt(s.passed_filters)], ["Failed filters", formatInt(s.failed_filters)],
        ["Not filtered (.)", formatInt(s.unfiltered)], ["Missing QUAL", formatInt(s.missing_quality)],
        ["Mean QUAL", dotOr(s.mean_quality, 2)], ["Median QUAL", dotOr(s.median_quality, 2)],
        ["Min QUAL", dotOr(s.min_quality, 2)], ["Max QUAL", dotOr(s.max_quality, 2)],
      ]}
    />
    <ProteinFields
      title="Allele frequency"
      rows={[
        ["Mean AF", dotOr(s.mean_allele_frequency, 5)], ["Median AF", dotOr(s.median_allele_frequency, 5)],
        ["Rare variants", formatInt(s.rare_variants)],
      ]}
    />
    <ProteinFields title="Annotation" rows={[["Genes affected", formatInt(s.genes_affected)], ["Chromosomes", formatInt(s.chromosomes_affected)]]} />
    {#if consequences.length > 0}
      <ProteinFields title="Consequences" rows={consequences.map(([name, count]) => [name, formatInt(count)])} />
    {/if}
    <ProteinFields
      title="Substitution spectrum"
      rows={[
        ["Transitions", formatInt(s.transition_count)], ["Transversions", formatInt(s.transversion_count)],
        ["Ti/Tv ratio", ratioText(s.transition_transversion_ratio)],
      ]}
    />
    <section class="block" aria-labelledby="{uid}-variants">
      <h3 id="{uid}-variants">Variants</h3>
      <VariantTable label="Variants" resultId={view.result_id} field="variants" list={data.variants} empty="No variants." />
    </section>
    {#if data.cohort_summary}
      <ProteinFields
        title="Cohort"
        rows={[
          ["Samples", formatInt(data.cohort_summary.sample_count)],
          ["Shared variants", formatInt(data.cohort_summary.shared_variant_count)],
          ["Private variants", formatInt(data.cohort_summary.private_variant_count)],
        ]}
      />
    {/if}
    {#each data.notes as note}<Notice level="note" text={note} />{/each}
  {:else}
    <p class="muted">Nothing is analyzed again until you choose Analyze variants. The sections follow the terminal's report; its text is under Full Variant Report.</p>
  {/if}
{/if}

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  .muted { color: var(--muted); margin: 10px 0 0; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; margin-bottom: 12px; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
