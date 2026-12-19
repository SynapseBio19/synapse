<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The ORF module (approved screen draft 2026-11-26). Every value shown comes from the engine's ORF result or
  // overview result; the page converts coordinates to 1-based and formats numbers, nothing else.
  import { untrack } from "svelte";
  import JobStatus from "../../components/JobStatus.svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import MethodLimits from "../../components/MethodLimits.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatBp, formatInt, formatPercent } from "../../format/numbers";
  import { isNucleotide, session, type OrfOptions } from "../../state/session.svelte";
  import GcProfile from "../overview/GcProfile.svelte";
  import OrfMapCircular from "./OrfMapCircular.svelte";
  import OrfMapLinear from "./OrfMapLinear.svelte";
  import OrfTable from "./OrfTable.svelte";
  import type { Orf } from "./orfTable";

  interface OrfData {
    orfs: Orf[];
    orf_total: number;
    longest_orf: { length: number } | null;
    parameters: {
      min_length_nt: number;
      topology: string;
      start_codon_policy: string;
      start_codons: string[];
      nested: boolean;
      ranking: string;
      genetic_code_table: number;
    };
  }
  interface Settings {
    genetic_code: number;
    start_codon_policy: string;
    min_length: number;
    nested: boolean;
    include_partial: boolean;
    ranking: string;
  }

  const POLICY_LABELS: Record<string, string> = {
    atg_only: "ATG only",
    atg_and_alternative: "ATG and alternative start codons",
    table_starts: "Start codons of the genetic code",
  };
  const RANKING_LABELS: Record<string, string> = { length: "Length", heuristic: "Heuristic score" };

  const uid = $props.id();
  const record = $derived(session.selected);
  const status = $derived(session.statusOf("orfs"));
  const usable = $derived(record !== null && isNucleotide(record));
  const view = $derived(session.results.orfs && session.hasCurrentOrfs() ? session.results.orfs : null);
  const data = $derived(view ? (view.data as unknown as OrfData) : null);
  const circular = $derived(data?.parameters.topology === "circular");

  // ---- Search settings: options and defaults from the engine; a restored or earlier search fills the form.
  let options: OrfOptions | null = $state(null);
  let form: Settings | null = $state(null);
  $effect(() => {
    void session.orfOptions().then((o) => {
      if (!o) return;
      options = o;
      form = { ...o.defaults, ...(session.orfParams() as Partial<Settings>) };
    });
  });

  /** True after a search was blocked because the minimum length is empty or not a number. */
  let minLengthMissing = $state(false);

  function find(event?: SubmitEvent) {
    event?.preventDefault();
    if (!form) return;
    // Never coerce: Number(null) and Number("") are 0, which the engine would accept as a minimum length.
    const raw: unknown = form.min_length;
    const minLength = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
    if (!Number.isFinite(minLength)) {
      minLengthMissing = true;
      return;
    }
    minLengthMissing = false;
    const params: Record<string, unknown> = { ...form, min_length: minLength, genetic_code: Number(form.genetic_code) };
    void session.run("orfs", params);
  }

  // Like the terminal's ORF menu, opening the module searches straight away (with the stored parameters, the
  // engine defaults when there are none). Not for protein, invalid or undetermined records.
  $effect(() => {
    if (!usable || session.loading || view || status !== "idle") return;
    untrack(() => void session.ensureOrfs());
  });

  // ---- The ORF list: the first 500 come with the result, later ones through the bridge `page`.
  let loaded: Orf[] = $derived(data ? [...data.orfs] : []);
  async function loadMore(all = false) {
    if (!view || !data) return;
    const id = view.result_id;
    while (loaded.length < data.orf_total) {
      const next = await session.pageOrfs(id, loaded.length, 500);
      if (!next || next.items.length === 0 || session.results.orfs?.result_id !== id) return;
      loaded = [...loaded, ...(next.items as Orf[])];
      if (!all) return;
    }
  }

  // ---- GC content from the overview of the same record; run it when there is none.
  const overview = $derived(session.results.overview ?? null);
  const overviewStatus = $derived(session.statusOf("overview"));
  $effect(() => {
    if (!usable || !data || overview || overviewStatus !== "idle") return;
    untrack(() => void session.ensureOverview());
  });
  const gcText = $derived(
    overview ? formatPercent((overview.data as { gc_content: number }).gc_content)
      : overviewStatus === "running" || overviewStatus === "idle" ? "Computing…" : "Not available",
  );
  const gcProfile = $derived(
    overview ? (overview.data as unknown as {
      length: number; gc_content: number; gc_profile: { points: [number, number | null][]; total_windows: number; shown: number };
      gc_profile_statistics: any; gc_profile_availability: { available: boolean; message: string | null; reason: string | null };
      profile_resolution?: { windows_total: number };
    }) : null,
  );

  // ---- Maps: the linear view always; the circular map for circular records.
  let mapMode: "linear" | "circular" = $state("linear");
  const mapOrfs = $derived(data ? data.orfs : []);

  const summary = $derived.by(() => {
    if (!data) return undefined;
    const p = data.parameters;
    const starts = p.start_codons.length === 1 ? `start codon ${p.start_codons[0]} only` : `start codons ${p.start_codons.join(", ")}`;
    return `Genetic code ${p.genetic_code_table}, ${starts}, minimum ${formatInt(p.min_length_nt)} nt (stop included), ${p.nested ? "every in-frame start" : "longest ORF per stop"}.`;
  });
  const selectedKey = $derived(session.selectedOrf?.key ?? null);
  const select = (key: string) => void session.selectOrf(key);
</script>

<h1 class="module">ORFs</h1>

{#if !record}
  <p class="muted">Load a sequence to search it for ORFs.</p>
{:else}
  <form class="card settings" aria-label="Search settings" onsubmit={find}>
    {#if form && options}
      <div class="field">
        <label for="{uid}-code">Genetic code</label>
        <select id="{uid}-code" bind:value={form.genetic_code}>
          {#each options.genetic_codes as code}<option value={code.id}>{code.id} – {code.name}</option>{/each}
        </select>
      </div>
      <div class="field">
        <label for="{uid}-starts">Start codons</label>
        <select id="{uid}-starts" bind:value={form.start_codon_policy}>
          {#each options.start_codon_policies as policy}<option value={policy}>{POLICY_LABELS[policy] ?? policy} ({policy})</option>{/each}
        </select>
      </div>
      <div class="field">
        <label for="{uid}-min">Minimum length (nt, stop included)</label>
        <input
          id="{uid}-min"
          type="number"
          min="3"
          step="1"
          required
          aria-describedby={minLengthMissing ? `${uid}-min-note` : undefined}
          bind:value={form.min_length}
          oninput={() => (minLengthMissing = false)}
        />
        {#if minLengthMissing}
          <Notice id="{uid}-min-note" level="note" text="Enter a minimum length." />
        {/if}
      </div>
      <div class="field">
        <label for="{uid}-rank">Ranking</label>
        <select id="{uid}-rank" bind:value={form.ranking}>
          {#each options.rankings as mode}<option value={mode}>{RANKING_LABELS[mode] ?? mode}</option>{/each}
        </select>
      </div>
      <label class="check"><input type="checkbox" bind:checked={form.nested} /> Report nested ORFs</label>
      <label class="check"><input type="checkbox" bind:checked={form.include_partial} /> Include partial ORFs</label>
      <button type="submit" class="btn primary" disabled={status === "running"}>Find ORFs</button>
    {:else}
      <span class="muted">Reading the search options…</span>
    {/if}
  </form>

  {#if !usable}
    <p class="muted">The ORF search needs a record that is determined to be DNA or RNA.</p>
  {/if}

  {#if data && view}
    <div class="kpis" data-testid="orf-kpis">
      <KpiCard label="ORFs found" value={formatInt(data.orf_total)} />
      <KpiCard label="Longest ORF" value={data.longest_orf ? formatBp(data.longest_orf.length) : "None"} />
      <KpiCard label="Genetic code" value={String(data.parameters.genetic_code_table)} />
      <KpiCard label="GC content" value={gcText} />
      <KpiCard label="Topology" value={data.parameters.topology} />
    </div>
    {#if circular}
      <Notice level="note" text="Circular sequence: ORFs across the origin are included. It has no ends, so there are no partial ORFs." />
    {/if}

    <section class="card">
      <h3>
        ORF map by reading frame
        {#if circular}
          <span class="tools" role="group" aria-label="Map view">
            <button type="button" class="chip" aria-pressed={mapMode === "linear"} onclick={() => (mapMode = "linear")}>Linear view</button>
            <button type="button" class="chip" aria-pressed={mapMode === "circular"} onclick={() => (mapMode = "circular")}>Circular map</button>
          </span>
        {/if}
      </h3>
      {#if circular && mapMode === "circular"}
        <OrfMapCircular orfs={mapOrfs} length={record.length} name={record.identifier} {selectedKey} onSelect={select} />
      {:else}
        <OrfMapLinear orfs={mapOrfs} length={record.length} {circular} name={record.identifier} {selectedKey} onSelect={select} />
      {/if}
      {#if data.orf_total > mapOrfs.length}
        <p class="legend">The map shows the first {formatInt(mapOrfs.length)} of {formatInt(data.orf_total)} ORFs in rank order; the table lists all.</p>
      {/if}
    </section>

    <div class="grid2">
      <OrfTable
        orfs={loaded}
        total={data.orf_total}
        length={record.length}
        ranking={data.parameters.ranking}
        name={record.identifier}
        {selectedKey}
        onSelect={select}
        onLoadMore={() => loadMore(false)}
        onLoadAll={() => loadMore(true)}
        onError={(text) => session.addNotice({ level: "error", text })}
      />
      <div>
        {#if gcProfile}
          <GcProfile
            title="GC profile"
            points={gcProfile.gc_profile.points}
            total={gcProfile.profile_resolution?.windows_total ?? gcProfile.gc_profile.total_windows}
            shown={gcProfile.gc_profile.shown}
            length={gcProfile.length}
            window={Number(overview?.parameters.profile_window ?? 0)}
            yLabel="GC content (%)"
            digits={1}
            unit="%"
            reference={gcProfile.gc_content}
            statistics={gcProfile.gc_profile_statistics}
            unavailable={gcProfile.gc_profile_availability.available ? null : (gcProfile.gc_profile_availability.message ?? gcProfile.gc_profile_availability.reason ?? "This profile is not available.")}
          />
        {/if}
        <MethodLimits {view} {summary} />
      </div>
    </div>
  {:else if status === "cancelled"}
    <Notice level="note" text="Cancelled. Run the analysis again when you are ready." />
    <button type="button" class="btn" onclick={() => find()}>Run again</button>
  {:else if status === "error"}
    <p class="muted">The ORF search could not be computed; the message above says why.</p>
  {:else if status === "running" || usable}
    <div data-testid="module-job"><JobStatus status="busy" onCancel={() => session.cancel()} /></div>
  {/if}
{/if}

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0 0 14px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; min-width: 0; }
  .settings { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); }
  .settings .field { display: flex; flex-direction: column; gap: 4px; }
  .settings label.check { flex-direction: row; align-items: center; gap: 6px; padding-bottom: 6px; }
  .settings select, .settings input[type="number"] { background: var(--panel2); border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 5px 8px; font: inherit; max-width: 22rem; }
  .settings input[type="number"] { width: 7rem; }
  .settings :focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .settings .muted { margin: 0; }
  .settings .field :global(.notice) { margin: 0; padding: 4px 8px; font-size: 12px; max-width: 14rem; }
  .kpis { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px; }
  h3 { margin: 0 0 8px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; }
  .tools { display: flex; gap: 8px; font-weight: 400; }
  .chip { font: inherit; font-size: 12px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); background: transparent; cursor: pointer; }
  .chip[aria-pressed="true"] { border-color: var(--cyan); color: var(--cyan); }
  .chip:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .grid2 { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 14px; align-items: start; }
  .legend { color: var(--muted); font-size: 12px; margin: 6px 0 0; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn:hover:not(:disabled) { background: var(--panel2); }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn.primary:disabled { opacity: 0.6; cursor: default; }
</style>
