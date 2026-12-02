<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // Variant Analysis (the terminal's second analysis of "Mutation & variants", `run_variant_analysis_ui`): its twelve
  // menu choices as tabs, in the terminal's groups (Input, Processing, Analysis, Output, System). The engine keeps the
  // working set of variants; this page shows it and runs the calls. The set belongs to the session, not to a record.
  import { untrack } from "svelte";
  import JobStatus from "../../components/JobStatus.svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { session } from "../../state/session.svelte";
  import { variants, type VariantTab } from "../../state/variants.svelte";
  import SelfTest from "./SelfTest.svelte";
  import VariantAnalyze from "./VariantAnalyze.svelte";
  import VariantCohort from "./VariantCohort.svelte";
  import VariantCompare from "./VariantCompare.svelte";
  import VariantExport from "./VariantExport.svelte";
  import VariantFilter from "./VariantFilter.svelte";
  import VariantInput from "./VariantInput.svelte";
  import VariantNormalize from "./VariantNormalize.svelte";
  import VariantReport from "./VariantReport.svelte";
  import VariantStatistics from "./VariantStatistics.svelte";

  // The terminal's menu entries, in its order.
  const TABS: { id: VariantTab; label: string }[] = [
    { id: "load", label: "Load VCF" },
    { id: "add", label: "Add Variant Manually" },
    { id: "normalize", label: "Normalize Variants" },
    { id: "filter", label: "Filter Variants" },
    { id: "statistics", label: "Variant Statistics" },
    { id: "analyze", label: "Analyze Variants" },
    { id: "compare", label: "Compare Variant Sets" },
    { id: "cohort", label: "Cohort / Sample Analysis" },
    { id: "export-vcf", label: "Export VCF" },
    { id: "export-tsv", label: "Export TSV" },
    { id: "report", label: "Full Variant Report" },
    { id: "selftest", label: "Self-Test" },
  ];

  // The engine's set may have changed under the page (a reload, a cancel, a record switch): read it again then.
  $effect(() => {
    const records = session.records;
    const selected = session.selected?.index ?? null;
    const restores = session.restores;
    untrack(() => variants.syncWith(records, selected, restores));
  });

  const selfTest = $derived(variants.selfTest);
</script>

<ModuleFrame
  tabs={TABS} open={TABS.map((t) => t.id)} bind:current={variants.tab} status={variants.status} view={variants.view}
  onRunAgain={() => variants.runAgain()}
>
  {#snippet kpis()}
    <KpiCard label="Loaded variants" value={formatInt(variants.count)} />
    {#if variants.filteredCount !== null}<KpiCard label="Current filter view" value={`${formatInt(variants.filteredCount)} passed`} />{/if}
    {#if variants.mappedContig}<KpiCard label="Mapped contig" value={variants.mappedContig} />{/if}
  {/snippet}
  {#snippet body(id)}
    {#if id === "load"}
      <VariantInput mode="load" />
    {:else if id === "add"}
      <VariantInput mode="add" />
    {:else if id === "normalize"}
      <VariantNormalize />
    {:else if id === "filter"}
      <VariantFilter />
    {:else if id === "statistics"}
      <VariantStatistics />
    {:else if id === "analyze"}
      <VariantAnalyze />
    {:else if id === "compare"}
      <VariantCompare />
    {:else if id === "cohort"}
      <VariantCohort />
    {:else if id === "export-vcf"}
      <VariantExport fmt="vcf" />
    {:else if id === "export-tsv"}
      <VariantExport fmt="tsv" />
    {:else if id === "report"}
      <VariantReport />
    {:else if id === "selftest"}
      <div class="selftest">
        <button type="button" class="btn primary" disabled={selfTest.status === "running"} onclick={() => void variants.runSelfTest()}>Run self-test</button>
        {#if selfTest.status === "running"}
          <div data-testid="module-job"><JobStatus status="busy" onCancel={() => session.cancel()} /></div>
        {:else if selfTest.status === "cancelled"}
          <Notice level="note" text="Cancelled. Run the analysis again when you are ready." />
        {:else if selfTest.status === "error"}
          <p class="muted">The self-test could not be completed; the message above says why.</p>
        {:else if selfTest.result}
          <SelfTest tests={selfTest.result.tests} passed={selfTest.result.passed} total={selfTest.result.total} />
        {:else}
          <p class="muted">The engine's own checks of the variant analysis. Nothing runs until you choose Run self-test.</p>
        {/if}
      </div>
    {/if}
  {/snippet}
</ModuleFrame>

<style>
  .selftest { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
  .muted { color: var(--muted); margin: 0; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
