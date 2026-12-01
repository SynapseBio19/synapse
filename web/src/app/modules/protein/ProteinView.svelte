<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The Protein module: the terminal's protein analysis of a protein record, or of the selected ORF of a DNA/RNA
  // record (never the whole DNA), with its five views. Every value comes from the engine's result; the page converts
  // coordinates to 1-based and formats numbers.
  import { untrack } from "svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatFixed, formatInt } from "../../format/numbers";
  import { session, type RecordInfo, type RunStatus } from "../../state/session.svelte";
  import { signed } from "../rna/rnaFormat";
  import ProteinComposition from "./ProteinComposition.svelte";
  import ProteinOverview from "./ProteinOverview.svelte";
  import ProteinPhysicochemical from "./ProteinPhysicochemical.svelte";
  import ProteinReport from "./ProteinReport.svelte";
  import ProteinTranslation from "./ProteinTranslation.svelte";
  import { molecularWeight, NO_ORF_SELECTED, sourceLine, type ProteinData } from "./proteinFormat";

  // The terminal's menu entries, in its order.
  const TABS = [
    { id: "overview", label: "Protein Overview" },
    { id: "translation", label: "Translation & Sequence" },
    { id: "composition", label: "Amino Acid Composition" },
    { id: "physico", label: "Physicochemical & Structural Properties" },
    { id: "report", label: "Complete Protein Report" },
  ];

  /** What the protein is read from: the record itself, the selected ORF, nothing yet, or no usable record. */
  function inputOf(record: RecordInfo | null, hasOrf: boolean): "none" | "record" | "orf" | "needs-orf" | "unusable" {
    if (!record) return "none";
    if (record.type_evidence === "INVALID" || record.type_evidence === "AMBIGUOUS") return "unusable";
    if (record.alphabet === "PROTEIN") return "record";
    if (record.alphabet === "DNA" || record.alphabet === "RNA") return hasOrf ? "orf" : "needs-orf";
    return "unusable";
  }

  const record = $derived(session.selected);
  const input = $derived(inputOf(record, session.selectedOrf !== null));
  const runnable = $derived(input === "record" || input === "orf");
  const status = $derived(session.statusOf("protein"));
  const current = $derived(session.hasCurrent("protein"));
  const view = $derived(current ? (session.results.protein ?? null) : null);
  const data = $derived(view ? (view.data as unknown as ProteinData) : null);
  // A result that does not belong to the selected input is never shown; the view recomputes instead.
  const frameStatus: RunStatus = $derived(
    !runnable ? "idle"
      : status === "running" ? "running"
      : view ? "done"
      : status === "cancelled" || status === "error" ? status
      : "running",
  );

  let tab = $state("overview");

  // Opening the module (or a new input: another ORF, record or genetic code) analyzes straight away, as the
  // terminal does. A cancelled or failed run waits for "Run again".
  $effect(() => {
    if (!runnable || session.loading) return;
    if (status === "idle" || (status === "done" && !current)) untrack(() => void session.ensureProtein());
  });

  function runAgain() {
    void session.run("protein");
  }
</script>

<h1 class="module">Protein</h1>

{#if input === "none"}
  <p class="muted">Load a sequence to analyze its protein.</p>
{:else if input === "unusable"}
  <p class="muted">The protein analysis needs a protein record, or a DNA or RNA record with a selected ORF.</p>
{:else if input === "needs-orf"}
  <div data-testid="protein-no-orf"><Notice level="note" text={NO_ORF_SELECTED} /></div>
{:else}
  <ModuleFrame tabs={TABS} bind:current={tab} status={frameStatus} {view} onRunAgain={runAgain}>
    {#snippet settings()}
      {#if view && data && record}
        <p class="source" data-testid="protein-source">{sourceLine(data, record.length, record.identifier)}</p>
      {/if}
    {/snippet}
    {#snippet kpis()}
      {#if data}
        <KpiCard label="Protein length" value={`${formatInt(data.length)} aa`} />
        <KpiCard label="Molecular weight" value={molecularWeight(data.molecular_weight)} />
        {#if data.pI !== null}<KpiCard label="Theoretical pI" value={formatFixed(data.pI, 2)} />{/if}
        {#if data.gravy !== null}<KpiCard label="GRAVY" value={signed(data.gravy, 3)} />{/if}
        {#if data.instability_index !== null}<KpiCard label="Instability index" value={formatFixed(data.instability_index, 2)} />{/if}
        <KpiCard label="Applicability" value={data.interpretation.applicability.level} />
      {/if}
    {/snippet}
    {#snippet body(id)}
      {#if view}
        {#if id === "overview"}
          <ProteinOverview {view} identifier={record?.identifier ?? ""} />
        {:else if id === "translation"}
          <ProteinTranslation {view} />
        {:else if id === "composition"}
          <ProteinComposition {view} />
        {:else if id === "physico"}
          <ProteinPhysicochemical {view} />
        {:else if id === "report"}
          <ProteinReport {view} identifier={record?.identifier ?? ""} />
        {/if}
      {/if}
    {/snippet}
  </ModuleFrame>
{/if}

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0 0 14px; }
  .source { margin: 0; font-size: 13px; color: var(--muted); }
</style>
