<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The RNA module: the terminal's RNA analysis of the selected ORF (else the whole record) with its six views.
  // Every value comes from the engine's result; the page converts coordinates to 1-based and formats numbers.
  import { untrack } from "svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatFixed, formatInt, formatPercent } from "../../format/numbers";
  import { isNucleotide, session, type RunStatus } from "../../state/session.svelte";
  import RnaFeatures from "./RnaFeatures.svelte";
  import RnaOverview from "./RnaOverview.svelte";
  import RnaReport from "./RnaReport.svelte";
  import RnaSequence from "./RnaSequence.svelte";
  import RnaStructure from "./RnaStructure.svelte";
  import RnaTranslation from "./RnaTranslation.svelte";
  import { sourceLine, type RnaData } from "./rnaFormat";

  // The terminal's menu entries, in its order.
  const TABS = [
    { id: "overview", label: "RNA Overview" },
    { id: "translation", label: "Translation & Codon Analysis" },
    { id: "features", label: "RNA Features" },
    { id: "report", label: "Complete RNA Report" },
    { id: "sequence", label: "RNA Sequence" },
    { id: "structure", label: "Secondary Structure (ViennaRNA)" },
  ];
  // The profile window and step of run_rna (the bridge's defaults); the first result replaces them by its own.
  const DEFAULTS = { profile_window: 100, profile_step: 1 };

  const uid = $props.id();
  const record = $derived(session.selected);
  const usable = $derived(record !== null && isNucleotide(record));
  const status = $derived(session.statusOf("rna"));
  const current = $derived(session.hasCurrent("rna"));
  const view = $derived(current ? (session.results.rna ?? null) : null);
  const data = $derived(view ? (view.data as unknown as RnaData) : null);
  // A result that does not belong to the selected input is never shown; the view recomputes instead.
  const frameStatus: RunStatus = $derived(
    !usable ? "idle"
      : status === "running" ? "running"
      : view ? "done"
      : status === "cancelled" || status === "error" ? status
      : blocked ? "idle"
      : "running",
  );

  let tab = $state("overview");
  let form: { profile_window: number | string; profile_step: number | string } = $state({ ...DEFAULTS });
  /** False until the user edits or submits the form: the analysis then runs with the engine's own defaults. */
  let touched = $state(false);
  let synced = false;
  let invalid = $state(false);
  /** True from a blocked run (invalid form) until a run really starts: the frame is idle, not "running". */
  let blocked = $state(false);

  // The first result fills the form with the parameters the engine used.
  $effect(() => {
    const first = session.results.rna;
    if (first && !synced) {
      synced = true;
      form = { profile_window: Number(first.parameters.profile_window), profile_step: Number(first.parameters.profile_step) };
    }
  });

  const whole = (raw: unknown) => raw !== "" && raw !== null && Number.isInteger(Number(raw)) && Number(raw) >= 1;

  /** What to run with: {} (the engine's defaults) until the form is used, then its values; null when invalid. */
  function settings(): Record<string, number> | null {
    if (!touched) return {};
    return whole(form.profile_window) && whole(form.profile_step)
      ? { profile_window: Number(form.profile_window), profile_step: Number(form.profile_step) }
      : null;
  }

  // Opening the module (or a new input: another ORF, record or genetic code) analyses straight away, as the
  // terminal does. A cancelled or failed run waits for "Run again".
  $effect(() => {
    if (!usable || session.loading) return;
    if (status === "idle" || (status === "done" && !current)) {
      untrack(() => {
        // Never fall back to defaults silently: an invalid form blocks the run and says so.
        const params = settings();
        if (params === null) invalid = blocked = true;
        else {
          blocked = false;
          void session.ensureRna(params);
        }
      });
    }
  });

  function edited() {
    touched = true;
    invalid = false;
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    touched = true;
    const params = settings();
    invalid = params === null;
    if (params) {
      blocked = false;
      void session.run("rna", params);
    } else blocked = true;
  }

  function runAgain() {
    const params = settings();
    invalid = params === null;
    if (params) {
      blocked = false;
      void session.run("rna", params);
    } else blocked = true;
  }
</script>

<h1 class="module">RNA</h1>

{#if !record}
  <p class="muted">Load a sequence to analyse its RNA.</p>
{:else if !usable}
  <p class="muted">The RNA analysis needs a record that is determined to be DNA or RNA.</p>
{:else}
  <ModuleFrame tabs={TABS} open={["structure"]} bind:current={tab} status={frameStatus} {view} onRunAgain={runAgain}>
    {#snippet settings()}
      <form class="card settings" aria-label="RNA settings" novalidate onsubmit={submit}>
        <div class="field">
          <label for="{uid}-window">Profile window (nt)</label>
          <input id="{uid}-window" type="number" min="1" step="1" required bind:value={form.profile_window} oninput={edited}
            aria-invalid={invalid && !whole(form.profile_window) ? "true" : undefined} aria-describedby={invalid ? `${uid}-note` : undefined} />
        </div>
        <div class="field">
          <label for="{uid}-step">Profile step (nt)</label>
          <input id="{uid}-step" type="number" min="1" step="1" required bind:value={form.profile_step} oninput={edited}
            aria-invalid={invalid && !whole(form.profile_step) ? "true" : undefined} aria-describedby={invalid ? `${uid}-note` : undefined} />
        </div>
        <button type="submit" class="btn primary" disabled={status === "running"}>Run analysis</button>
        {#if invalid}<Notice id="{uid}-note" level="note" text="Enter whole numbers of at least 1." />{/if}
      </form>
      {#if view && data && record}
        <p class="source" data-testid="rna-source">{sourceLine(data, record.length)}</p>
      {/if}
    {/snippet}
    {#snippet kpis()}
      {#if data}
        <KpiCard label="RNA length" value={`${formatInt(data.summary.length)} nt`} />
        <KpiCard label="GC content" value={formatPercent(data.summary.gc_content)} />
        <KpiCard label="Complexity" value={formatFixed(data.summary.complexity, 3)} />
        <KpiCard label="AUG starts" value={formatInt(data.summary.start_count)} />
        <KpiCard label="Stop codons" value={formatInt(data.summary.stop_count)} />
        <KpiCard label="Feature score" value={`${data.feature_score.score}/100`} note={data.feature_score.classification} />
      {/if}
    {/snippet}
    {#snippet body(id)}
      {#if id === "structure"}
        <RnaStructure rnaView={view} onRunRna={runAgain} />
      {:else if view}
        {#if id === "overview"}
          <RnaOverview {view} />
        {:else if id === "translation"}
          <RnaTranslation {view} />
        {:else if id === "features"}
          <RnaFeatures {view} />
        {:else if id === "report"}
          <RnaReport {view} />
        {:else if id === "sequence"}
          <RnaSequence {view} />
        {/if}
      {/if}
    {/snippet}
  </ModuleFrame>
{/if}

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0 0 14px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
  .settings { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); margin-bottom: 8px; }
  .settings .field { display: flex; flex-direction: column; gap: 4px; }
  .settings input[type="number"] { width: 7rem; background: var(--panel2); border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 5px 8px; font: inherit; }
  .settings :focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .settings :global(.notice) { margin: 0; padding: 4px 8px; font-size: 12px; }
  .source { margin: 0; font-size: 13px; color: var(--muted); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn.primary:disabled { opacity: 0.6; cursor: default; }
</style>
