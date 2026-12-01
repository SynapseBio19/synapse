<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The Restriction & cloning module, restriction views: the terminal's restriction analysis (Overview, Map, Complete
  // Report) and Digest & Gel of the selected record. The analysis can take minutes on a genome, so nothing runs until
  // the user chooses "Run analysis" or "Run digest". Every value comes from the engine's result; a result is shown
  // only for the exact settings (enzymes, topology, include_possible) and record it ran with.
  import { untrack } from "svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { isNucleotide, session, type RunModule, type RunStatus } from "../../state/session.svelte";
  import DigestGel from "./DigestGel.svelte";
  import EnzymePicker from "./EnzymePicker.svelte";
  import RestrictionMap from "./RestrictionMap.svelte";
  import RestrictionReport from "./RestrictionReport.svelte";
  import { capitalize, checkEnzymes, cloningRecordIssue, parseEnzymeList, type EnzymeDatabase } from "./restrictionFormat";
  import CloningReport from "./CloningReport.svelte";
  import CloningView from "./CloningView.svelte";
  import StrategyList from "./StrategyList.svelte";
  import { cloningState as cl, resetCloningState, restrictionState as st, startCloning, syncRecord } from "./restrictionState.svelte";

  // The terminal's menu entries, in its order; "Cloning Analysis" is the cloning dialogs' tab.
  const TABS = [
    { id: "overview", label: "Restriction Overview" },
    { id: "map", label: "Restriction Map" },
    { id: "digest", label: "Digest & Gel Analysis" },
    { id: "report", label: "Complete Restriction Report" },
    { id: "cloning", label: "Cloning Analysis" },
  ];

  const record = $derived(session.selected);
  const usable = $derived(record !== null && isNucleotide(record));
  let database: EnzymeDatabase | null = $state.raw(null);
  let formError: string | null = $state(null);
  let databaseFailed = $state(false);
  /** Two DNA records can be cloned even when the selected record is not DNA. */
  const hasDna = $derived(session.records.some((r) => cloningRecordIssue(r) === null));
  const unusableText = "The restriction analysis needs a record that is determined to be DNA.";

  // The enzyme database is the engine's own; ask for it once the module has a DNA record to work with.
  $effect(() => {
    if ((usable || hasDna) && !database && !databaseFailed) {
      void session.enzymeDatabase().then((loaded) => {
        database = loaded;
        databaseFailed = loaded === null;
      });
    }
  });
  // A selected record that is not DNA leaves the cloning dialogs (which pick their own records) as the open tab.
  $effect(() => {
    if (record && !usable && hasDna) untrack(() => (st.tab = "cloning"));
  });
  // The cloning form is about the user's chosen records: it is cleared only when no record is loaded any more.
  $effect(() => {
    if (session.records.length === 0) untrack(() => resetCloningState());
  });
  // A different record starts its own form (its own topology and enzymes).
  $effect(() => {
    if (record && usable) {
      const { sha256, topology } = record;
      untrack(() => syncRecord(sha256, topology));
    }
  });

  /** "analysis": Overview, Map and Report share one engine run; "digest": Digest & Gel; "cloning": the cloning analyses. */
  const group = $derived(st.tab === "digest" ? "digest" : st.tab === "cloning" ? "cloning" : "analysis");
  const moduleId: RunModule = $derived(group === "cloning" ? cl.kind : group === "digest" ? "restriction" : "restriction_analysis");
  const applied = $derived(group === "digest" ? st.digest : group === "analysis" ? st.analysis : cl.applied[cl.kind]);
  const view = $derived(applied && record ? session.currentFor(moduleId, $state.snapshot(applied)) : null);
  const data = $derived(view ? (view.data as any) : null);
  const status = $derived(session.statusOf(moduleId));
  const frameStatus: RunStatus = $derived(
    !applied ? "idle"
      : status === "running" ? "running"
      : view ? "done"
      : status === "cancelled" || status === "error" ? status
      : "idle",
  );

  const settingsNow = $derived.by(() => {
    const names = database ? checkEnzymes(st.text, database, { typeIIS: group === "digest", all: group === "analysis" }) : null;
    const enzymes = names && !names.error ? names.names : parseEnzymeList(st.text);
    return group === "digest"
      ? { enzymes, topology: st.topology, include_possible: st.includePossible }
      : { enzymes, topology: st.topology };
  });
  /** The form differs from the settings of the result on show. */
  const changed = $derived(group !== "cloning" && applied !== null && JSON.stringify(settingsNow) !== JSON.stringify($state.snapshot(applied)));

  function start(settings: typeof st.analysis | typeof st.digest) {
    if (settings === null) return;
    if (group === "digest") {
      st.digest = settings as typeof st.digest;
      void session.ensureRestriction({ ...settings });
    } else {
      st.analysis = settings as typeof st.analysis;
      void session.ensureRestrictionAnalysis({ ...settings });
    }
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!database) return;
    const checked = checkEnzymes(st.text, database, { typeIIS: group === "digest", all: group === "analysis" });
    formError = checked.error;
    if (checked.error) return;
    start(
      group === "digest"
        ? { enzymes: checked.names, topology: st.topology, include_possible: st.includePossible }
        : { enzymes: checked.names, topology: st.topology },
    );
  }

  function runAgain() {
    const settings = $state.snapshot(applied);
    if (!settings) return;
    if (group === "cloning") startCloning(cl.kind, settings);
    else start(settings as typeof st.analysis | typeof st.digest);
  }

  /** Above this length the overview analysis (all enzymes) may not finish; measured, no limit is enforced (design 6.7). */
  const LONG_SEQUENCE = 100_000;
  const longNote =
    "On long sequences this analysis may not finish in reasonable time (it did not finish within 10 minutes on a 1-Mb sequence). Use Digest & Gel Analysis for cut positions, fragments and gel bands.";

  const topologyName = (name: string) => capitalize(name);
  const settingsNote = "Settings changed since the last run. Run again to apply them.";
</script>

<h1 class="module">Restriction &amp; cloning</h1>

{#if !record}
  <p class="muted">Load a sequence to analyze its restriction sites.</p>
{:else if !usable && !hasDna}
  <p class="muted">{unusableText}</p>
{:else}
  <ModuleFrame
    tabs={TABS} open={TABS.map((t) => t.id)} bind:current={st.tab} status={frameStatus} {view} onRunAgain={runAgain}
    onTab={() => (formError = null)}
  >
    {#snippet settings()}
      {#if group === "cloning"}
        <CloningView {database} failed={databaseFailed} busy={status === "running"} />
      {:else if !usable}
        <p class="muted">{unusableText}</p>
      {:else}
        <form class="card settings" aria-label="Restriction settings" novalidate onsubmit={submit}>
          <EnzymePicker {database} bind:text={st.text} typeIIS={group === "digest"} all={group === "analysis"} oninput={() => (formError = null)} />
          <fieldset class="topology">
            <legend>Topology</legend>
            <label><input type="radio" name="topology" value="linear" bind:group={st.topology} /> <span>Linear</span></label>
            <label><input type="radio" name="topology" value="circular" bind:group={st.topology} /> <span>Circular</span></label>
          </fieldset>
          {#if group === "digest"}
            <label class="check"><input type="checkbox" bind:checked={st.includePossible} /> <span>Include ambiguity-dependent sites</span></label>
          {/if}
          <button type="submit" class="btn primary" disabled={!database || status === "running"}>
            {group === "digest" ? "Run digest" : "Run analysis"}
          </button>
          {#if group === "analysis" && record && record.length > LONG_SEQUENCE}<Notice level="note" text={longNote} />{/if}
          {#if changed}<p class="changed" role="status">{settingsNote}</p>{/if}
          {#if formError}<Notice level="error" text={formError} />{/if}
        </form>
        {#if view && data && record}
          <p class="source" data-testid="restriction-source">
            Source: {record.identifier} · {formatInt(data.sequence_length)} bp · {topologyName(data.topology)} · Enzymes: {data.enzymes.join(", ")}
          </p>
        {/if}
      {/if}
    {/snippet}
    {#snippet kpis()}
      {#if data}
        {#if group === "cloning"}
          {#if cl.kind === "cloning"}
            <KpiCard label="Strategies evaluated" value={formatInt(data.evaluated_count)} />
            <KpiCard label="Valid strategies" value={formatInt(data.valid_count)} />
            <KpiCard label="Rejected strategies" value={formatInt(data.rejected_count)} />
          {:else if data.score}
            <KpiCard label="Score" value={`${data.score.score}/${data.score.maximum}`} />
            <KpiCard label="Category" value={data.score.category} />
          {/if}
        {:else if group === "digest"}
          <KpiCard label="Topology" value={topologyName(data.topology)} />
          <KpiCard label="Cut events" value={formatInt(data.cut_count)} />
          <KpiCard label="Cut boundaries" value={formatInt(data.unique_cut_count)} />
          <KpiCard label="Fragments" value={formatInt(data.fragment_count)} />
        {:else}
          <KpiCard label="Length" value={`${formatInt(data.sequence_length)} bp`} />
          <KpiCard label="Topology" value={topologyName(data.topology)} />
          <KpiCard label="Enzymes analyzed" value={formatInt(data.enzymes.length)} />
          <KpiCard label="Cut events" value={formatInt(data.digest.cut_count)} />
          <KpiCard label="Fragments" value={formatInt(data.digest.fragment_count)} />
        {/if}
      {/if}
    {/snippet}
    {#snippet body(id)}
      {#if id === "cloning"}
        {#if view && data}
          <p class="source" data-testid="cloning-source">
            Vector: {data.vector_record.identifier} · {formatInt(data.vector_record.length)} bp · {topologyName(data.vector_record.topology)}
            · Insert: {data.insert_record.identifier} · {formatInt(data.insert_record.length)} bp · {topologyName(data.insert_record.topology)}
          </p>
          {#if cl.kind === "cloning"}
            <StrategyList {data} showList={view.parameters.top_n !== 1} />
          {:else}
            <CloningReport kind={cl.kind} {data} />
          {/if}
          {#if view.limitations.length > 0}
            <p class="limitation" data-testid="cloning-limitation">{view.limitations.join(" ")}</p>
          {/if}
        {:else if frameStatus === "idle"}
          <p class="muted">Choose a vector, an insert and an analysis. Nothing runs until you do.</p>
        {/if}
      {:else if view}
        {#if id === "overview"}
          <RestrictionReport {view} complete={false} {database} />
        {:else if id === "map"}
          <RestrictionMap {view} />
        {:else if id === "digest"}
          <DigestGel {view} {database} />
        {:else if id === "report"}
          <RestrictionReport {view} complete={true} {database} />
        {/if}
      {:else if frameStatus === "idle" && usable}
        <p class="muted">
          {id === "digest" ? "Enter at least one enzyme and choose Run digest." : "Enter enzymes (or ALL) and choose Run analysis."}
        </p>
      {/if}
    {/snippet}
  </ModuleFrame>
{/if}

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0 0 14px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
  .settings { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); margin-bottom: 8px; }
  .topology { border: 1px solid var(--line); border-radius: 8px; margin: 0; padding: 4px 10px 6px; display: flex; gap: 14px; }
  .topology legend { padding: 0 4px; font-size: 12px; }
  .topology label, .check { display: inline-flex; align-items: center; gap: 6px; color: var(--text); }
  .settings input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .settings :global(.notice) { margin: 0; padding: 4px 8px; font-size: 12px; flex: 1 1 100%; }
  .changed { margin: 0; font-size: 12px; color: var(--muted); flex: 1 1 100%; }
  .limitation { color: var(--muted); font-size: 13px; margin: 14px 0 0; }
  .source { margin: 0; font-size: 13px; color: var(--muted); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn.primary:disabled { opacity: 0.6; cursor: default; }
</style>
