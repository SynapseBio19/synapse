<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The Mutation & variants module: the terminal's first menu (Mutation Analysis / Variant Analysis); Variant Analysis
  // is VariantWorkspace. The mutation menu as tabs: Compare Sequences, Mutation Statistics, Coding Consequence Analysis, Mutation Report and the
  // self-test. The comparison is of two loaded records (any file); a result is shown only for the exact two records
  // (and the coding settings) it ran with. Every value comes from the engine's result.
  import { untrack } from "svelte";
  import JobStatus from "../../components/JobStatus.svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatInt, pyFixed } from "../../format/numbers";
  import { session, type RunStatus } from "../../state/session.svelte";
  import MutationCoding from "./MutationCoding.svelte";
  import MutationCompare from "./MutationCompare.svelte";
  import { mutationRecordIssue, type CodingData, type MutationData } from "./mutationFormat";
  import MutationReport from "./MutationReport.svelte";
  import MutationStatistics from "./MutationStatistics.svelte";
  import { loadReport, mutationState as st, reportText, runSelfTest, startCoding, startMutation, type MutationTab } from "./mutationState.svelte";
  import SelfTest from "./SelfTest.svelte";
  import VariantWorkspace from "./VariantWorkspace.svelte";

  // The terminal's menu entries, in its order.
  const TABS: { id: MutationTab; label: string }[] = [
    { id: "compare", label: "Compare Sequences" },
    { id: "statistics", label: "Mutation Statistics" },
    { id: "coding", label: "Coding Consequence Analysis" },
    { id: "report", label: "Mutation Report" },
    { id: "selftest", label: "Self-Test" },
  ];
  const NO_COMPARISON = "Run a sequence comparison first.";

  const usableRecords = $derived(session.records.filter((r) => mutationRecordIssue(r) === null));

  // The comparison on show: only for the exact two records it ran with.
  const compareView = $derived(st.applied ? session.currentFor("mutation", $state.snapshot(st.applied)) : null);
  const compareData = $derived(compareView ? (compareView.data as unknown as MutationData) : null);
  const compareStatus = $derived(session.statusOf("mutation"));
  // The coding run on show: for this comparison, the settings it ran with and the same two records. A run that read
  // the selected ORF answers only while that ORF is selected (the ORF is offered for the selected reference record
  // only): after another ORF is chosen it is hidden, as CRISPR hides its result, with a note of its own.
  const orfNow = $derived.by(() => {
    const orf = session.selectedOrf;
    return orf && compareData && session.selected?.index === compareData.reference_record.index ? `${orf.key}@${orf.genetic_code}` : null;
  });
  const sameComparison = $derived(!!compareView && !!st.coding && st.coding.comparisonId === compareView.result_id);
  const orfChanged = $derived(sameComparison && st.coding!.params.use_selected_orf && st.coding!.orf !== orfNow);
  const codingView = $derived(
    sameComparison && !orfChanged ? session.currentFor("mutation_coding", $state.snapshot(st.coding!.params)) : null,
  );
  const codingData = $derived(codingView ? (codingView.data as unknown as CodingData) : null);
  const codingStatus = $derived(session.statusOf("mutation_coding"));

  function frameOf(applied: unknown, status: RunStatus, shown: unknown): RunStatus {
    return !applied ? "idle"
      : status === "running" ? "running"
      : shown ? "done"
      : status === "cancelled" || status === "error" ? status
      : "idle";
  }
  const onCoding = $derived(st.tab === "coding");
  const frameStatus: RunStatus = $derived(
    st.tab === "selftest" ? "idle" : onCoding ? frameOf(st.coding, codingStatus, codingView) : frameOf(st.applied, compareStatus, compareView),
  );
  const frameView = $derived(st.tab === "selftest" ? null : onCoding ? codingView : compareView);

  // The statistics after a coding run are the ones the terminal recomputes for it.
  const statistics = $derived(codingData ? codingData.comparison.statistics : (compareData?.statistics ?? null));

  // The report text of the comparison (and its coding run), read once when the Report tab is opened.
  // The coding analysis is part of the report only while its coding run is the one on show.
  const codedId = $derived(sameComparison && !orfChanged ? (session.results.mutation_coding?.result_id ?? "") : "");
  const reportKey = $derived(compareView ? `${compareView.result_id}|${codedId}` : null);
  $effect(() => {
    const key = reportKey;
    const withCoding = codedId !== "";
    if (key && st.tab === "report") untrack(() => void loadReport(key, withCoding));
  });
  const report = $derived(reportKey ? reportText(reportKey) : { text: null, failed: false });

  /** Run again after a cancel: the comparison again, or the coding run (after the comparison it needs, if that was lost). */
  async function runAgain() {
    if (!onCoding) {
      if (st.applied) startMutation({ ...st.applied });
      return;
    }
    const coding = st.coding;
    if (!coding) return;
    let comparison = compareView;
    if (!comparison && st.applied) comparison = await session.ensureMutation({ ...st.applied });
    if (comparison) startCoding({ ...coding.params }, coding.orf, comparison.result_id);
  }

  const selfTest = $derived(st.selfTest);
</script>

<h1 class="module">Mutation &amp; variants</h1>

<div class="switch" role="group" aria-label="Analysis type">
  <button type="button" class="btn" aria-pressed={st.side === "mutation"} onclick={() => (st.side = "mutation")}>Mutation Analysis</button>
  <button type="button" class="btn" aria-pressed={st.side === "variant"} onclick={() => (st.side = "variant")}>Variant Analysis</button>
</div>

{#if st.side === "variant"}
  <VariantWorkspace />
{:else if session.records.length === 0}
  <p class="muted">Mutation analysis compares two loaded sequences. Load them with “Load sequence”. Variant Analysis works with a VCF file alone.</p>
{:else if usableRecords.length === 0}
  <p class="muted">Load a DNA or RNA sequence to compare it with another.</p>
{:else}
  <ModuleFrame
    tabs={TABS} open={TABS.map((t) => t.id)} bind:current={st.tab} status={frameStatus} view={frameView} onRunAgain={runAgain}
  >
    {#snippet kpis()}
      {#if onCoding && codingData}
        <KpiCard label="Synonymous" value={formatInt(codingData.coding.synonymous_count)} />
        <KpiCard label="Missense" value={formatInt(codingData.coding.missense_count)} />
        <KpiCard label="Nonsense" value={formatInt(codingData.coding.nonsense_count)} />
        <KpiCard label="Frameshift" value={codingData.coding.frameshift ? "YES" : "NO"} />
      {:else if compareData}
        <KpiCard label="Total mutations" value={formatInt(compareData.mutations.total)} />
        <KpiCard label="Alignment identity" value={`${pyFixed(compareData.identity_percent, 2)} %`} />
        <KpiCard label="Sequence similarity" value={`${pyFixed(compareData.sequence_similarity_percent, 2)} %`} />
      {/if}
    {/snippet}
    {#snippet body(id)}
      {#if id === "compare"}
        <MutationCompare view={compareView} status={frameStatus} busy={compareStatus === "running"} />
      {:else if id === "selftest"}
        <div class="selftest">
          <button type="button" class="btn primary" disabled={selfTest.status === "running"} onclick={() => void runSelfTest()}>Run self-test</button>
          {#if selfTest.status === "running"}
            <div data-testid="module-job"><JobStatus status="busy" onCancel={() => session.cancel()} /></div>
          {:else if selfTest.status === "cancelled"}
            <Notice level="note" text="Cancelled. Run the analysis again when you are ready." />
          {:else if selfTest.status === "error"}
            <p class="muted">The self-test could not be completed; the message above says why.</p>
          {:else if selfTest.result}
            <SelfTest tests={selfTest.result.tests} passed={selfTest.result.passed} total={selfTest.result.total} />
          {:else}
            <p class="muted">The engine's own checks of the mutation analysis. Nothing runs until you choose Run self-test.</p>
          {/if}
        </div>
      {:else if id === "coding"}
        {#if compareView}
          <MutationCoding comparison={compareView} view={codingView} busy={codingStatus === "running"} {orfChanged} />
        {:else if frameStatus === "idle"}
          <Notice level="note" text={NO_COMPARISON} />
        {/if}
      {:else if !compareView || !compareData}
        {#if frameStatus === "idle"}<Notice level="note" text={NO_COMPARISON} />{/if}
      {:else if id === "statistics" && statistics}
        <MutationStatistics {statistics} identity={compareData.identity_percent} similarity={compareData.sequence_similarity_percent} />
      {:else if id === "report"}
        <MutationReport text={report.text} failed={report.failed} codingOmitted={orfChanged} />
      {/if}
    {/snippet}
  </ModuleFrame>
{/if}

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0 0 14px; }
  .switch { display: flex; gap: 8px; margin-bottom: 14px; }
  .selftest { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn[aria-pressed="true"] { background: var(--panel2); border-color: var(--cyan); }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
