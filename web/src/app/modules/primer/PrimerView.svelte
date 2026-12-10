<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The Primer design module: the terminal's three entries (Design Primers, Design Primers Around a Restriction Site,
  // Single Primer Analysis). The target is typed 1-based as start–end (or comes from the Sequence viewer); the bridge
  // converts it. Nothing runs until the user asks; a result is shown only for the exact settings and record it ran with.
  import { untrack } from "svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { isNucleotide, session, type PrimerDefaults, type RunStatus } from "../../state/session.svelte";
  import type { EnzymeDatabase } from "../restriction/restrictionFormat";
  import BindingSiteVariants from "../shared/BindingSiteVariants.svelte";
  import Conditions from "./Conditions.svelte";
  import DesignReport from "./DesignReport.svelte";
  import { conditionsConfig, parseTarget, regionText, siteLine, targetText, tmText } from "./primerFormat";
  import { fillDefaults, PRIMER_TABS, primerState as st, syncPrimerRecord, type PrimerTab } from "./primerState.svelte";
  import SinglePrimer from "./SinglePrimer.svelte";
  import SitePrimers from "./SitePrimers.svelte";

  const uid = $props.id();
  const record = $derived(session.selected);
  const designUsable = $derived(record !== null && isNucleotide(record));
  const unusableText = $derived(
    record === null
      ? "Primer design needs a sequence. Load one with “Load sequence”. Single Primer Analysis works without one."
      : "Primer design needs a record that is determined to be DNA or RNA.",
  );
  const settingsNote = "Settings changed since the last run. Run again to apply them.";

  let defaults: PrimerDefaults | null = $state.raw(null);
  let database: EnzymeDatabase | null = $state.raw(null);
  let formError: string | null = $state(null);
  let siteBusy = $state(false);

  // The engine's defaults fill the conditions once.
  $effect(() => {
    if (defaults) return;
    void session.primerDefaults().then((loaded) => {
      defaults = loaded;
      if (loaded) fillDefaults(loaded);
    });
  });
  // The enzyme names for the site tab come from the engine's database.
  $effect(() => {
    if (st.tab === "site" && designUsable && !database) void session.enzymeDatabase().then((loaded) => (database = loaded));
  });
  // A different record starts its own design forms; the Sequence viewer's range fills the target once.
  $effect(() => {
    const target = session.primerTarget;
    const sha = record?.sha256;
    untrack(() => {
      if (sha) syncPrimerRecord(sha);
      if (target) {
        st.target = targetText(target.start0, target.end0Inclusive);
        st.tab = "design";
        session.primerTarget = null;
        formError = null;
      }
    });
  });

  const tab = $derived(PRIMER_TABS.find((t) => t.id === st.tab) ?? PRIMER_TABS[0]);
  const moduleId = $derived(tab.module);
  const applied = $derived(st.applied[st.tab]);
  const view = $derived(
    applied && (st.tab === "single" || designUsable) ? session.currentFor(moduleId, $state.snapshot(applied)) : null,
  );
  const data = $derived(view ? (view.data as any) : null);
  const status = $derived(session.statusOf(moduleId));
  const frameStatus: RunStatus = $derived(
    !applied ? "idle"
      : status === "running" ? "running"
      : view ? "done"
      : status === "cancelled" || status === "error" ? status
      : "idle",
  );

  /** The settings the form holds for a tab as the bridge call takes them, or the reason it cannot be sent. */
  function build(id: PrimerTab): { params: Record<string, unknown> } | { error: string } {
    if (id === "single") {
      const conditions = conditionsConfig(st, null);
      if ("error" in conditions) return conditions;
      if (st.single.trim() === "") return { error: "Primer sequence is empty." };
      return { params: { sequence: st.single.trim(), config: conditions.config } };
    }
    const conditions = conditionsConfig(st, st.tmMethod || null);
    if ("error" in conditions) return conditions;
    if (id === "design") {
      const target = parseTarget(st.target);
      if ("error" in target) return target;
      return {
        params: {
          ...(target.start === null ? {} : { target_start: target.start }),
          ...(target.end === null ? {} : { target_end: target.end }),
          config: conditions.config,
        },
      };
    }
    if (!st.sites || st.siteStart === null) return { error: "Find the sites of an enzyme and choose one." };
    const flank = st.flank.trim();
    if (flank !== "" && !/^\d+$/.test(flank)) return { error: "The flank must be a whole number of bases." };
    return {
      params: {
        enzyme: st.sites.enzyme, site_start: st.siteStart, ...(flank === "" ? {} : { flank: Number(flank) }), config: conditions.config,
      },
    };
  }

  /** The form differs from the settings of the result on show. */
  const changed = $derived.by(() => {
    if (!applied) return false;
    const now = build(st.tab);
    return "error" in now || JSON.stringify(now.params) !== JSON.stringify($state.snapshot(applied));
  });

  function start(id: PrimerTab, params: Record<string, unknown>) {
    st.applied[id] = params;
    const copy = { ...params };
    void (id === "design" ? session.ensurePrimer(copy) : id === "site" ? session.ensurePrimerSite(copy) : session.ensurePrimerSingle(copy));
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const built = build(st.tab);
    formError = "error" in built ? built.error : null;
    if ("error" in built) return;
    start(st.tab, built.params);
  }

  async function findSites() {
    const name = st.enzyme.trim();
    if (name === "") {
      formError = "Enter the name of a restriction enzyme.";
      return;
    }
    siteBusy = true;
    const found = await session.primerSites(name);
    siteBusy = false;
    formError = found.error;
    st.sites = found.sites;
    st.siteStart = found.sites?.sites[0]?.site_start ?? null;
  }

  function runAgain() {
    const params = $state.snapshot(applied);
    if (params) start(st.tab, params);
  }
  const clearError = () => (formError = null);
</script>

<h1 class="module">Primer design</h1>

<ModuleFrame
  tabs={PRIMER_TABS} open={PRIMER_TABS.map((t) => t.id)} current={st.tab}
  onTab={(id) => { st.tab = id as PrimerTab; formError = null; }}
  status={frameStatus} {view} onRunAgain={runAgain}
>
  {#snippet settings()}
    {#if st.tab === "single"}
      <form class="card settings" aria-label="Single primer settings" novalidate onsubmit={submit}>
        <div class="field wide">
          <label for="{uid}-primer">Primer sequence</label>
          <input id="{uid}-primer" type="text" autocomplete="off" spellcheck="false" bind:value={st.single} oninput={clearError} placeholder="AGCGGATAACAATTTCACACAGGA" />
        </div>
        <Conditions {defaults} tm={false} oninput={clearError} />
        <button type="submit" class="btn primary" disabled={!defaults || status === "running"}>Analyze primer</button>
        {#if changed}<p class="changed" role="status">{settingsNote}</p>{/if}
        {#if formError}<Notice level="error" text={formError} />{/if}
      </form>
    {:else if !designUsable}
      <p class="muted">{unusableText}</p>
    {:else if st.tab === "design"}
      <form class="card settings" aria-label="Primer design settings" novalidate onsubmit={submit}>
        <div class="field">
          <label for="{uid}-target">Target region</label>
          <input id="{uid}-target" type="text" autocomplete="off" inputmode="numeric" bind:value={st.target} oninput={clearError} aria-describedby="{uid}-target-help" placeholder="396–447" />
          <span id="{uid}-target-help" class="help">1-based, inclusive: start–end. Empty is the complete sequence ({formatInt(record?.length ?? 0)} bp).</span>
        </div>
        <Conditions {defaults} tm={true} oninput={clearError} />
        <button type="submit" class="btn primary" disabled={!defaults || status === "running"}>Design primers</button>
        {#if changed}<p class="changed" role="status">{settingsNote}</p>{/if}
        {#if formError}<Notice level="error" text={formError} />{/if}
      </form>
    {:else}
      <form class="card settings" aria-label="Primer site settings" novalidate onsubmit={submit}>
        <div class="field">
          <label for="{uid}-enzyme">Enzyme</label>
          <input
            id="{uid}-enzyme" type="text" list="{uid}-enzymes" autocomplete="off" spellcheck="false" placeholder="EcoRI" bind:value={st.enzyme}
            oninput={() => { st.sites = null; st.siteStart = null; formError = null; }}
            onkeydown={(event) => { if (event.key === "Enter") { event.preventDefault(); void findSites(); } }}
          />
          <datalist id="{uid}-enzymes">
            {#each [...(database?.type_ii ?? []), ...(database?.type_iis ?? [])] as entry (entry.name)}<option value={entry.name}></option>{/each}
          </datalist>
        </div>
        <button type="button" class="btn" disabled={siteBusy} onclick={findSites}>Find sites</button>
        {#if st.sites}
          <fieldset class="sites">
            <legend>{st.sites.enzyme} sites</legend>
            {#each st.sites.sites as site (site.site_start)}
              <label><input type="radio" name="{uid}-site" value={site.site_start} bind:group={st.siteStart} /> <span>{siteLine(site)}</span></label>
            {/each}
          </fieldset>
          <div class="field">
            <label for="{uid}-flank">Bases searched on each side</label>
            <input id="{uid}-flank" type="text" inputmode="numeric" autocomplete="off" bind:value={st.flank} oninput={clearError} />
          </div>
          <Conditions {defaults} tm={true} oninput={clearError} />
          <button type="submit" class="btn primary" disabled={!defaults || status === "running"}>Design primers</button>
        {/if}
        {#if changed}<p class="changed" role="status">{settingsNote}</p>{/if}
        {#if formError}<Notice level="error" text={formError} />{/if}
      </form>
    {/if}
  {/snippet}
  {#snippet kpis()}
    {#if data}
      {#if st.tab === "single"}
        <KpiCard label="Length" value={`${formatInt(data.length)} bp`} />
        <KpiCard label="GC content" value={`${tmText(data.gc_percent)} %`} />
        <KpiCard label="Nearest-neighbor Tm" value={`${tmText(data.nearest_neighbor_tm)} °C`} />
      {:else}
        {@const report = st.tab === "site" ? data.report : data}
        {#if st.tab === "site"}
          <KpiCard label="Enzyme" value={data.enzyme} />
          <KpiCard label="Site" value={regionText([data.site_start, data.site_end])} />
        {:else}
          <KpiCard label="Target region" value={regionText([report.target_start, report.target_end])} />
        {/if}
        <KpiCard label="Pairs evaluated" value={formatInt(report.pairs_evaluated)} />
        <div class="kpi-wrap" data-testid="kpi-pairs-ranked"><KpiCard label="Pairs ranked" value={formatInt(report.ranked_pairs.total)} /></div>
        {#if report.ranked_pairs.first.length > 0}
          <KpiCard label="Best pair score" value={`${report.ranked_pairs.first[0].pair.score}/100`} note={report.ranked_pairs.first[0].pair.category} />
        {/if}
      {/if}
    {/if}
  {/snippet}
  {#snippet body(id)}
    {#if id !== "single" && !designUsable}
      <!-- The settings say why there is nothing to design on. -->
    {:else if view && data}
      {#if id === "design"}
        <DesignReport {view} report={data} notes={data.thermodynamic_notes} />
        <BindingSiteVariants resultId={view.result_id} />
      {:else if id === "site"}
        <SitePrimers {view} />
        <BindingSiteVariants resultId={view.result_id} />
      {:else}
        <SinglePrimer {view} />
      {/if}
    {:else if frameStatus === "idle"}
      <p class="muted">
        {id === "design" ? "Enter a target region (or leave it empty for the complete sequence) and choose Design primers. Nothing runs until you do."
          : id === "site" ? "Name an enzyme, find its sites, choose one and design primers around it."
          : "Enter a primer sequence and choose Analyze primer."}
      </p>
    {/if}
  {/snippet}
</ModuleFrame>

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0 0 14px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
  .settings { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); margin-bottom: 8px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field.wide { flex: 1 1 24rem; }
  .field input { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; }
  .help { font-size: 12px; }
  .sites { border: 1px solid var(--line); border-radius: 8px; margin: 0; padding: 4px 10px 6px; display: flex; flex-direction: column; gap: 4px; flex: 1 1 100%; }
  .sites legend { padding: 0 4px; font-size: 12px; }
  .sites label { display: inline-flex; align-items: center; gap: 6px; color: var(--text); font-family: ui-monospace, Consolas, monospace; }
  input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .settings :global(.notice) { margin: 0; padding: 4px 8px; font-size: 12px; flex: 1 1 100%; }
  .changed { margin: 0; font-size: 12px; color: var(--muted); flex: 1 1 100%; }
  .kpi-wrap { display: contents; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
