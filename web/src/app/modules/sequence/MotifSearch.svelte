<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // IUPAC motif search: the form, the hit table and the status of the run (ModuleFrame). Every number comes from
  // the engine's motif result; the 1-based ranges are the engine's own fields.
  import { untrack } from "svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { strandLabel } from "../../format/coords";
  import { formatInt } from "../../format/numbers";
  import { session } from "../../state/session.svelte";
  import { hitCountText, type MotifHit } from "./viewer";

  interface MotifData { pattern: string; hit_total: number; truncated: boolean; hits: MotifHit[]; wraps_origin_searched: boolean }

  let { hits = $bindable([]), onGoTo }: {
    /** Every hit of the current search (the first 500 come with the result, the rest through `page`). */
    hits: MotifHit[];
    onGoTo: (position0: number) => void;
  } = $props();

  const ROWS = 100;
  const uid = $props.id();
  let pattern = $state("");
  let both = $state(true);
  let lastParams: { pattern: string; both_strands: boolean } | null = null;
  let rows = $state(ROWS);
  let tab = $state("hits");

  const status = $derived(session.statusOf("motif"));
  const view = $derived(session.hasCurrent("motif") ? (session.results.motif ?? null) : null);
  const data = $derived(view ? (view.data as unknown as MotifData) : null);
  const total = $derived(data?.hit_total ?? 0);

  function find(event?: SubmitEvent) {
    event?.preventDefault();
    lastParams = { pattern, both_strands: both };
    rows = ROWS;
    void session.run("motif", lastParams);
  }

  function runAgain() {
    if (lastParams) void session.run("motif", lastParams);
  }

  // The hits of a new result: the first 500 now, the rest in the background (for the highlighting in the viewer).
  $effect(() => {
    const current = view;
    if (!current) {
      hits = [];
      return;
    }
    const id = current.result_id;
    const first = (current.data as unknown as MotifData).hits;
    untrack(() => void loadAll(id, first));
  });

  async function loadAll(id: string, first: MotifHit[]) {
    let loaded = [...first];
    hits = loaded;
    while (true) {
      const next = await session.pageResult(id, "hits", loaded.length, 500);
      if (!next || next.items.length === 0 || session.results.motif?.result_id !== id) return;
      loaded = [...loaded, ...(next.items as MotifHit[])];
      hits = loaded;
      if (loaded.length >= next.total) return;
    }
  }

  const shown = $derived(Math.min(rows, hits.length));
  const range = (hit: MotifHit) => `${formatInt(hit.start_1_based)}–${formatInt(hit.end_1_based)}`;
  const crosses = (hit: MotifHit) => hit.end_0based_inclusive < hit.start_0based;
  const maxHits = $derived(Number(view?.parameters.max_hits ?? 0));
</script>

<ModuleFrame
  tabs={[]} bind:current={tab} {status} {view} onRunAgain={runAgain}
>
  {#snippet settings()}
    <form class="card form" aria-label="Motif search" onsubmit={find}>
      <div class="field">
        <label for="{uid}-pattern">Pattern</label>
        <input
          id="{uid}-pattern" type="text" bind:value={pattern} placeholder="GAATTC, GGNCC, YTGAC"
          autocomplete="off" spellcheck="false" autocapitalize="characters"
        />
      </div>
      <label class="check"><input type="checkbox" bind:checked={both} /> Search both strands</label>
      <button type="submit" class="btn primary" disabled={status === "running"}>Find motif</button>
      <span class="hint">IUPAC letters: A C G T and R Y S W K M B D H V N. Positions are 1-based.</span>
    </form>
  {/snippet}

  {#snippet body()}
    {#if data}
      <section class="card">
        <h3>Motif hits <span class="sub" data-testid="motif-count" aria-live="polite">{hitCountText(shown, total)}</span></h3>
        {#if data.truncated}
          <Notice level="note" text={`The search keeps at most ${formatInt(maxHits)} hits; ${formatInt(total)} matches exist. Use a longer or more specific pattern.`} />
        {/if}
        {#if data.wraps_origin_searched}
          <p class="legend">This sequence is circular: hits across the origin are included.</p>
        {/if}
        {#if hits.length === 0}
          <p class="muted">No hits for {data.pattern}.</p>
        {:else}
          <table aria-label="Motif hits">
            <thead>
              <tr><th scope="col">Range</th><th scope="col">Strand</th><th scope="col">Matched</th><th scope="col"><span class="sr">Go to</span></th></tr>
            </thead>
            <tbody>
              {#each hits.slice(0, shown) as hit, i (i)}
                <tr>
                  <td class="n">{range(hit)}{#if crosses(hit)} <span class="sub">crosses origin</span>{/if}</td>
                  <td>{strandLabel(hit.strand)}</td>
                  <td class="mono">{hit.matched}</td>
                  <td>
                    <button type="button" class="btn small" aria-label={`Go to ${range(hit)}, ${strandLabel(hit.strand)} strand`} onclick={() => onGoTo(hit.start_0based)}>Go to</button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
          <p class="legend">
            1-based coordinates, inclusive. In the sequence, a + strand hit has a cyan bar below its bases and a − strand hit a violet bar above them.
          </p>
          {#if shown < hits.length}
            <button type="button" class="btn" onclick={() => (rows += ROWS)}>Show more hits</button>
          {/if}
        {/if}
      </section>
    {/if}
  {/snippet}
</ModuleFrame>

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; min-width: 0; }
  .form { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .check { display: flex; align-items: center; gap: 6px; padding-bottom: 6px; }
  input[type="text"] { background: var(--panel2); border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 5px 8px; font: inherit; font-family: ui-monospace, Consolas, monospace; width: 16rem; }
  :focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .hint { flex-basis: 100%; font-size: 12px; }
  h3 { margin: 0 0 8px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; }
  .sub { color: var(--muted); font-size: 12px; font-weight: 400; }
  .muted { color: var(--muted); margin: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--line); }
  th { color: var(--muted); font-weight: 500; }
  .n { font-variant-numeric: tabular-nums; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .legend { color: var(--muted); font-size: 12px; margin: 6px 0; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.small { padding: 1px 10px; font-size: 12px; }
  .btn:hover:not(:disabled) { background: var(--panel2); }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn.primary:disabled { opacity: 0.6; cursor: default; }
</style>
