<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The CRISPR module (Limited): the terminal's Target Discovery and the ranked guide table of its Guide Analysis &
  // Ranking, on the selected record or its selected ORF. Nothing runs until the user asks; a result is shown only for
  // the exact settings, record and ORF it ran with. The engine's own limits stand above every result.
  import { untrack } from "svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { session, type CrisprSystem, type RunStatus } from "../../state/session.svelte";
  import { positionText, REGION_CHOICES, SCORE_NOTE, TERMINAL_ONLY } from "./crisprFormat";
  import { CRISPR_TABS, crisprState as st, syncCrisprRecord, type CrisprTab } from "./crisprState.svelte";
  import BindingSiteVariants from "../shared/BindingSiteVariants.svelte";
  import GuideTable from "./GuideTable.svelte";
  import LimitedBanner from "./LimitedBanner.svelte";

  const uid = $props.id();
  const record = $derived(session.selected);
  const orf = $derived(session.selectedOrf);
  const settingsNote = "Settings changed since the last run. Run again to apply them.";
  const orfNote = "The selected ORF changed since the last run. Run again to apply it.";

  let systems: CrisprSystem[] | null = $state.raw(null);
  let formError: string | null = $state(null);

  // The systems come from the engine's registry, asked once.
  $effect(() => {
    if (systems) return;
    void session.crisprSystems().then((loaded) => (systems = loaded));
  });
  // A different record starts its own form.
  $effect(() => {
    const sha = record?.sha256;
    untrack(() => {
      if (sha) syncCrisprRecord(sha);
    });
  });

  const applied = $derived(st.applied);
  const current = $derived(applied ? session.currentFor("crispr", $state.snapshot(applied)) : null);
  const sameOrf = $derived.by(() => {
    const ran = (current?.data as any)?.selected_orf as { key: string; genetic_code: number } | null | undefined;
    return !!ran && !!orf && ran.key === orf.key && ran.genetic_code === orf.genetic_code;
  });
  /** A run that used the selected ORF answers only while that ORF is selected. */
  const orfChanged = $derived(!!current && applied?.use_selected_orf === true && !sameOrf);
  const view = $derived(current && !orfChanged ? current : null);
  const data = $derived(view ? (view.data as any) : null);
  const status = $derived(session.statusOf("crispr"));
  const frameStatus: RunStatus = $derived(
    !applied ? "idle"
      : status === "running" ? "running"
      : view ? "done"
      : status === "cancelled" || status === "error" ? status
      : "idle",
  );
  const chosen = $derived(systems?.find((s) => s.name === st.system) ?? null);

  function build(): { params: Record<string, unknown> } | { error: string } {
    if (st.region === "orf" && !orf) return { error: "Select an ORF in the ORFs module first, or design on the whole record." };
    return { params: { system: st.system, use_selected_orf: st.region === "orf" } };
  }

  /** The form differs from the settings of the result on show. */
  const changed = $derived.by(() => {
    if (!applied || !view) return false;
    const now = build();
    return "error" in now || JSON.stringify(now.params) !== JSON.stringify($state.snapshot(applied));
  });

  function start(params: Record<string, unknown>) {
    st.applied = params;
    void session.ensureCrispr({ ...params });
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const built = build();
    formError = "error" in built ? built.error : null;
    if (!("error" in built)) start(built.params);
  }

  function runAgain() {
    const params = $state.snapshot(applied);
    if (params) start(params);
  }
</script>

<h1 class="module">CRISPR guide design</h1>
<LimitedBanner />

<ModuleFrame
  tabs={CRISPR_TABS} open={CRISPR_TABS.map((t) => t.id)} current={st.tab}
  onTab={(id) => { st.tab = id as CrisprTab; formError = null; }}
  status={frameStatus} {view} onRunAgain={runAgain}
>
  {#snippet kpis()}
    {#if data}
      <KpiCard label="Candidates found" value={formatInt(data.candidate_count)} />
      <KpiCard label="Heuristic quality-pass" value={`${formatInt(data.high_quality_count)}/${formatInt(data.candidate_count)}`} />
      <KpiCard label="Target region" value={positionText(data.region.start, data.region.end)} note={data.region.name} />
      <KpiCard label="CRISPR system" value={data.system.name} />
    {/if}
  {/snippet}
  {#snippet body(id)}
    {#if id === "discovery"}
      <form class="card settings" aria-label="CRISPR target discovery settings" novalidate onsubmit={submit}>
        <div class="field">
          <label for="{uid}-system">CRISPR system</label>
          <select id="{uid}-system" bind:value={st.system} onchange={() => (formError = null)} disabled={!systems}>
            {#each systems ?? [] as entry (entry.name)}<option value={entry.name}>{entry.name}</option>{/each}
          </select>
        </div>
        <div class="field">
          <label for="{uid}-region">Region</label>
          <select id="{uid}-region" bind:value={st.region} onchange={() => (formError = null)}>
            {#each REGION_CHOICES as choice (choice.id)}
              <option value={choice.id} disabled={choice.id === "orf" && !orf}>{choice.label}</option>
            {/each}
          </select>
        </div>
        <button type="submit" class="btn primary" disabled={!systems || !record || status === "running"}>Run target discovery</button>
        {#if chosen}
          <p class="help" data-testid="system-details">
            {chosen.description} PAM {chosen.pam} ({chosen.pam_side === "5prime" ? "5′" : "3′"} of the guide), guide length {chosen.guide_length} nt.
          </p>
        {/if}
        {#if orfChanged}<p class="changed" role="status">{orfNote}</p>{/if}
        {#if changed}<p class="changed" role="status">{settingsNote}</p>{/if}
        {#if formError}<Notice level="error" text={formError} />{/if}
      </form>
      {#if data}
        <dl class="facts" data-testid="discovery-facts">
          <dt>Sequence</dt><dd>{data.sequence_name} ({formatInt(data.sequence_length)} bp)</dd>
          <dt>Target region</dt><dd>{data.region.name}, {positionText(data.region.start, data.region.end)} (1-based, inclusive)</dd>
          <dt>Feature type</dt><dd>{data.region.feature_type}</dd>
          <dt>CRISPR system</dt><dd>{data.system.name}</dd>
          <dt>Enzyme family</dt><dd>{data.system.enzyme_family}</dd>
          <dt>PAM</dt><dd>{data.system.pam}</dd>
          <dt>Guide length</dt><dd>{data.system.guide_length} nt</dd>
          <dt>PAM orientation</dt><dd>{data.system.pam_side}</dd>
          <dt>Cut model</dt><dd>{data.system.cut_model}</dd>
          <dt>Ranking method</dt><dd>{data.analysis_metadata.ranking_method}</dd>
        </dl>
        <p class="found">
          Found {formatInt(data.candidate_count)} candidate(s).
          <button type="button" class="btn" onclick={() => (st.tab = "ranking")}>Show ranked guides</button>
        </p>
      {:else if frameStatus === "idle"}
        <p class="muted">Choose a system and a region, then run target discovery. Nothing runs until you do.</p>
      {/if}
    {:else if view && data}
      <p class="note">{SCORE_NOTE} Ranking method: {data.analysis_metadata.ranking_method}.</p>
      <GuideTable {view} />
      <BindingSiteVariants resultId={view.result_id} />
    {:else if frameStatus === "idle"}
      <p class="muted">Run Target Discovery first.</p>
    {/if}
  {/snippet}
</ModuleFrame>

<section class="terminal" aria-labelledby="{uid}-terminal">
  <h2 id="{uid}-terminal">In the terminal version</h2>
  <ul>
    {#each TERMINAL_ONLY as entry (entry.name)}<li><b>{entry.name}</b>: {entry.note}</li>{/each}
  </ul>
</section>

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0 0 14px; }
  .note { margin: 0 0 8px; font-size: 13px; color: var(--muted); }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
  .settings { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); margin-bottom: 12px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; }
  select:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .help { margin: 0; font-size: 12px; flex: 1 1 100%; }
  .changed { margin: 0; font-size: 12px; color: var(--muted); flex: 1 1 100%; }
  .settings :global(.notice) { margin: 0; padding: 4px 8px; font-size: 12px; flex: 1 1 100%; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; font-size: 13px; }
  .found { display: flex; align-items: center; gap: 10px; margin: 10px 0 0; font-size: 13px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .terminal { margin-top: 24px; max-width: 60rem; }
  .terminal h2 { font-size: 15px; margin: 0 0 6px; }
  .terminal ul { margin: 0; padding-left: 18px; color: var(--muted); font-size: 13px; }
  .terminal b { color: var(--text); font-weight: 600; }
</style>
