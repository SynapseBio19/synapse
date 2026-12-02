<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Cohort / Sample Analysis" (terminal choice 8): Samples, Shared variants, Private variants, then one line per sample
  // as the terminal prints it. The values are `calculate_cohort_summary`.
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { variants } from "../../state/variants.svelte";
  import ProteinFields from "../protein/ProteinFields.svelte";
  import PagedTable from "../rna/PagedTable.svelte";
  import { sampleLine } from "./variantFormat";

  const uid = $props.id();
  const busy = $derived(variants.status === "running");
  const cohort = $derived(variants.cohort);
  // The prevalence list pages through the analysis of the working set (the engine serves it from there).
  const analysis = $derived(variants.view);
</script>

{#if variants.count === 0}
  <Notice level="note" text="No variants loaded." />
{:else}
  <button type="button" class="btn primary" disabled={busy} onclick={() => void variants.loadCohort()}>Show cohort summary</button>
  {#if cohort}
    <ProteinFields
      title="Cohort / sample analysis"
      rows={[
        ["Samples", formatInt(cohort.sample_count)],
        ["Shared variants", formatInt(cohort.shared_variant_count)],
        ["Private variants", formatInt(cohort.private_variant_count)],
      ]}
    />
    <section class="block" aria-labelledby="{uid}-samples">
      <h3 id="{uid}-samples">Samples</h3>
      {#if cohort.sample_summaries.total === 0}
        <p class="muted">The loaded variants carry no sample columns.</p>
      {:else}
        <ul class="lines" data-testid="cohort-samples">
          {#each cohort.sample_summaries.first as sample (sample.sample)}<li>{sampleLine(sample)}</li>{/each}
        </ul>
        {#if cohort.sample_summaries.total > cohort.sample_summaries.first.length}
          <p class="muted">{formatInt(cohort.sample_summaries.first.length)} of {formatInt(cohort.sample_summaries.total)} samples shown.</p>
        {/if}
      {/if}
    </section>
    {#if analysis && cohort.variant_prevalence.total > 0}
      <section class="block" aria-labelledby="{uid}-prevalence">
        <h3 id="{uid}-prevalence">Variant prevalence</h3>
        <PagedTable
          label="Variant prevalence" resultId={analysis.result_id} field="cohort_summary.variant_prevalence"
          total={cohort.variant_prevalence.total} first={cohort.variant_prevalence.first}
          columns={[
            { label: "Variant", mono: true, cell: (item: [string, number]) => item[0] },
            { label: "Prevalence", align: "right", cell: (item: [string, number]) => formatInt(item[1]) },
          ]}
        />
      </section>
    {/if}
  {:else}
    <p class="muted">Nothing is calculated until you choose Show cohort summary.</p>
  {/if}
{/if}

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  .lines { list-style: none; margin: 0; padding: 0; font-family: ui-monospace, Consolas, monospace; font-size: 13px; }
  .lines li { padding: 1px 0; overflow-wrap: anywhere; }
  .muted { color: var(--muted); margin: 0; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; margin-bottom: 12px; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
