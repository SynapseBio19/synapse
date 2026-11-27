<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { untrack } from "svelte";
  import JobStatus from "../../components/JobStatus.svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import MethodLimits from "../../components/MethodLimits.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatBp, formatInt, formatPercent } from "../../format/numbers";
  import { isNucleotide, session } from "../../state/session.svelte";
  import Composition from "./Composition.svelte";
  import GcProfile from "./GcProfile.svelte";

  interface Profile { points: [number, number][]; total_windows: number; shown: number }
  interface Availability { available: boolean; message: string | null; reason: string | null }
  interface Overview {
    length: number;
    gc_content: number;
    gc_content_range: { gc_min: number; gc_max: number; ambiguous: boolean };
    sequence_complexity: number;
    nucleotide_counts: Record<string, number>;
    nucleotide_percentages: Record<string, number>;
    /** The engine's estimate; ds_min/ds_max (= min/max) are double-stranded DNA values, ss_* single-stranded. */
    molecular_weight: { ds_min: number; ds_max: number; min: number; max: number; ambiguous: boolean; method: string };
    summary: { cpg_islands: number; homopolymer_regions: number };
    homopolymers: { base: string; start_1_based: number; end_1_based: number; length: number }[];
    ambiguous_bases: Record<string, number>;
    gc_profile: Profile;
    gc_profile_statistics: any;
    gc_profile_availability: Availability;
    /** Only present when the engine itself thinned the stored profiles (very long sequences). */
    profile_resolution?: { windows_total: number; note: string };
    complexity_profile: Profile;
    complexity_profile_statistics: any;
    complexity_profile_availability: Availability;
  }

  const record = $derived(session.selected);
  const status = $derived(session.statusOf("overview"));
  // The store knows which record a result was run for; the engine's input_sha256 of an RNA record hashes its
  // DNA-alphabet sequence and never equals the record's SHA-256.
  const view = $derived(record && session.hasCurrent("overview") ? (session.results.overview ?? null) : null);
  const data = $derived(view ? (view.data as unknown as Overview) : null);
  const usable = $derived(record !== null && isNucleotide(record));
  let showAllHomopolymers = $state(false);

  // The app starts the overview after a load; when the view finds no current result and nothing running
  // (for example after switching records), it starts the analysis itself.
  $effect(() => {
    if (!usable || session.loading || view || status !== "idle") return;
    untrack(() => void session.ensureOverview());
  });

  // M in "shown N of M windows": the engine's own window total when it thinned the profile itself.
  const windowsTotal = $derived(data ? (data.profile_resolution?.windows_total ?? data.gc_profile.total_windows) : 0);
  const windowSize = $derived(Number(view?.parameters.profile_window ?? 0));
  const unavailable = (a: Availability) => (a.available ? null : (a.message ?? a.reason ?? "This profile is not available."));
  const mwText = $derived.by(() => {
    const mw = data?.molecular_weight;
    if (!mw) return "";
    const lo = formatInt(Math.round(mw.ds_min ?? mw.min)), hi = formatInt(Math.round(mw.ds_max ?? mw.max));
    return lo === hi ? `${lo} Da` : `${lo}–${hi} Da`;
  });
  // The terminal labels this "Estimated dsDNA MW". The engine runs the overview of an RNA record in the DNA
  // alphabet (core/api.py _sequence_of, U as T, with a warning), so for RNA its value is that of the DNA form.
  const mwNote = $derived(
    data
      ? record?.alphabet === "RNA"
        ? `${data.molecular_weight.method}, for the DNA form of this RNA (U read as T)`
        : data.molecular_weight.method
      : undefined,
  );
  const gcNote = $derived.by(() => {
    const r = data?.gc_content_range;
    return r?.ambiguous ? `Range with ambiguous bases: ${formatPercent(r.gc_min)} to ${formatPercent(r.gc_max)}` : undefined;
  });
  const shownHomopolymers = $derived(
    data ? (showAllHomopolymers ? data.homopolymers : data.homopolymers.slice(0, 10)) : [],
  );
</script>

<h1 class="module">Sequence overview</h1>

{#if !record}
  <p class="muted">Load a sequence to see its overview.</p>
{:else if !usable}
  <p class="muted">The sequence overview needs a record that is determined to be DNA or RNA.</p>
{:else if data && view}
  <div class="kpis" data-testid="kpi-cards">
    <KpiCard label="Length" value={formatBp(data.length)} />
    <KpiCard label="GC content" value={formatPercent(data.gc_content)} note={gcNote} />
    <KpiCard label="Topology" value={record.topology} />
    <KpiCard label="Molecular weight (dsDNA)" value={mwText} note={mwNote} />
    <KpiCard label="CpG islands" value={formatInt(data.summary.cpg_islands)} />
  </div>

  <div class="grid2">
    <div>
      {#if data.profile_resolution}
        <Notice level="note" text={data.profile_resolution.note} />
      {/if}
      <Composition counts={data.nucleotide_counts} percentages={data.nucleotide_percentages} />
      <GcProfile
        title="GC profile"
        points={data.gc_profile.points}
        total={windowsTotal}
        shown={data.gc_profile.shown}
        length={data.length}
        window={windowSize}
        yLabel="GC content (%)"
        digits={1}
        unit="%"
        reference={data.gc_content}
        statistics={data.gc_profile_statistics}
        unavailable={unavailable(data.gc_profile_availability)}
      />
      <GcProfile
        title="Complexity profile"
        points={data.complexity_profile.points}
        total={windowsTotal}
        shown={data.complexity_profile.shown}
        length={data.length}
        window={windowSize}
        yLabel="Complexity (0 to 1)"
        digits={3}
        reference={data.sequence_complexity}
        statistics={data.complexity_profile_statistics}
        unavailable={unavailable(data.complexity_profile_availability)}
      />
    </div>
    <div>
      <MethodLimits {view} />
      <section class="card">
        <h3>Homopolymers <span class="sub">{formatInt(data.summary.homopolymer_regions)} regions</span></h3>
        {#if data.homopolymers.length === 0}
          <p class="muted">None found.</p>
        {:else}
          <table>
            <thead><tr><th scope="col">Base</th><th scope="col" class="n">Start</th><th scope="col" class="n">End</th><th scope="col" class="n">Length</th></tr></thead>
            <tbody>
              {#each shownHomopolymers as h}
                <tr><td>{h.base}</td><td class="n">{formatInt(h.start_1_based)}</td><td class="n">{formatInt(h.end_1_based)}</td><td class="n">{formatBp(h.length)}</td></tr>
              {/each}
            </tbody>
          </table>
          <p class="legend">1-based coordinates, inclusive. Showing {formatInt(shownHomopolymers.length)} of {formatInt(data.homopolymers.length)}.</p>
          {#if data.homopolymers.length > 10}
            <button type="button" class="btn" onclick={() => (showAllHomopolymers = !showAllHomopolymers)}>
              {showAllHomopolymers ? "Show fewer" : "Show all"}
            </button>
          {/if}
        {/if}
      </section>
      <section class="card">
        <h3>Ambiguous bases</h3>
        {#if Object.keys(data.ambiguous_bases).length === 0}
          <p class="muted">None found.</p>
        {:else}
          <table>
            <thead><tr><th scope="col">Symbol</th><th scope="col" class="n">Count</th></tr></thead>
            <tbody>
              {#each Object.entries(data.ambiguous_bases) as [symbol, count]}
                <tr><td>{symbol}</td><td class="n">{formatInt(count)}</td></tr>
              {/each}
            </tbody>
          </table>
        {/if}
      </section>
    </div>
  </div>
{:else if status === "cancelled"}
  <Notice level="note" text="Cancelled. Run the analysis again when you are ready." />
  <button type="button" class="btn" onclick={() => session.ensureOverview()}>Run again</button>
{:else if status === "error"}
  <p class="muted">The overview could not be computed; the message above says why.</p>
  <button type="button" class="btn" onclick={() => session.ensureOverview()}>Run again</button>
{:else}
  <div data-testid="module-job"><JobStatus status="busy" onCancel={() => session.cancel()} /></div>
{/if}

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; margin-bottom: 14px; }
  .grid2 { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 14px; align-items: start; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; }
  h3 { margin: 0 0 8px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; }
  .sub { color: var(--muted); font-size: 12px; font-weight: 400; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--line); }
  th { color: var(--muted); font-weight: 500; }
  .n { text-align: right; font-variant-numeric: tabular-nums; }
  .legend { color: var(--muted); font-size: 12px; margin: 6px 0; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn:hover { background: var(--panel2); }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
