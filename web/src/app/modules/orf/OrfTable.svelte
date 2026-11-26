<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The engine's ORF list: sorting, filtering, paging (beyond the first 500 through the bridge `page`) and CSV.
  import { tick } from "svelte";
  import { displayRange, frameLabel } from "../../format/coords";
  import { formatInt } from "../../format/numbers";
  import { filterOrfs, incompleteCsvMessage, orfsToCsv, sortOrfs, type Orf, type OrfFilter, type SortDir, type SortKey } from "./orfTable";

  let { orfs, total, length, ranking, name, selectedKey, onSelect, onLoadMore, onLoadAll, onError }: {
    /** The ORFs loaded so far, in rank order. */
    orfs: Orf[];
    /** The engine's ORF count. */
    total: number;
    length: number;
    /** The engine's ranking parameter ("length" or "heuristic"). */
    ranking: string;
    /** The record identifier, for the CSV file name. */
    name: string;
    selectedKey: string | null;
    onSelect: (key: string) => void;
    onLoadMore: () => Promise<void>;
    onLoadAll: () => Promise<void>;
    /** Shows an ERROR (the CSV is refused when not every ORF could be loaded). */
    onError: (text: string) => void;
  } = $props();

  const uid = $props.id();
  const PAGE = 25;
  const SORT_NAMES: Record<SortKey, string> = { rank: "rank", frame: "frame", start: "start", length: "length" };
  let text = $state("");
  let strand: "" | "+" | "-" = $state("");
  let frame = $state("");
  let minLength: number | null = $state(null);
  let status: "" | "Complete" | "Partial" = $state("");
  let sortKey: SortKey = $state("rank");
  let sortDir: SortDir = $state("asc");
  let page = $state(0);
  let busy = $state(false);

  const filter = $derived.by((): OrfFilter => ({
    text: text || undefined,
    strand: strand || undefined,
    frame: frame === "" ? undefined : Number(frame),
    minLength: minLength === null || Number.isNaN(minLength) ? undefined : minLength,
    status: status || undefined,
  }));
  const filtering = $derived(Object.values(filter).some((v) => v !== undefined));
  const shown = $derived(sortOrfs(filterOrfs(orfs, filter, length), sortKey, sortDir));
  const more = $derived(orfs.length < total);
  const pages = $derived(Math.max(1, Math.ceil(shown.length / PAGE)));
  const rows = $derived(shown.slice(page * PAGE, page * PAGE + PAGE));
  const sortText = $derived(
    sortKey === "rank" && sortDir === "asc"
      ? `sorted by ${ranking}`
      : `sorted by ${SORT_NAMES[sortKey]} (${sortDir === "asc" ? "ascending" : "descending"})`,
  );

  // A new filter or sort starts on page 1; a shorter list never leaves the page past its end.
  $effect(() => {
    void filter; void sortKey; void sortDir;
    page = 0;
  });
  $effect(() => {
    if (page > pages - 1) page = pages - 1;
  });

  function sortBy(key: SortKey) {
    if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
    else { sortKey = key; sortDir = "asc"; }
  }
  const ariaSort = (key: SortKey) => (sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none");

  async function withBusy(action: () => Promise<void>) {
    busy = true;
    try { await action(); await tick(); } finally { busy = false; }
  }

  async function next() {
    if ((page + 1) * PAGE >= shown.length && more) await withBusy(onLoadMore);
    if ((page + 1) * PAGE < shown.length) page += 1;
  }

  async function last() {
    if (more) await withBusy(onLoadAll);
    page = pages - 1;
  }

  async function exportCsv() {
    // The file holds every ORF of the search that matches the filter, not only the loaded ones.
    if (more) await withBusy(onLoadAll);
    // An incomplete file would look complete: refuse it.
    const refused = incompleteCsvMessage(orfs.length, total);
    if (refused) {
      onError(refused);
      return;
    }
    const csv = orfsToCsv(sortOrfs(filterOrfs(orfs, filter, length), sortKey, sortDir), length);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(name || "sequence").replace(/[^\w.-]+/g, "_")}-orfs.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
</script>

<section class="card">
  <h3>
    Detected ORFs
    <span class="tools">
      <input class="filter" type="search" placeholder="Filter…" aria-label="Filter ORFs" bind:value={text} />
      <button type="button" class="btn sbtn" title="Export the ORFs of this table as CSV" onclick={exportCsv} disabled={busy}>CSV</button>
    </span>
  </h3>
  <div class="filters">
    <label for="{uid}-strand">Strand</label>
      <select id="{uid}-strand" bind:value={strand}><option value="">All</option><option value="+">+</option><option value="-">−</option></select>
    <label for="{uid}-frame">Frame</label>
      <select id="{uid}-frame" bind:value={frame}>
        <option value="">All</option>
        {#each [1, 2, 3, -1, -2, -3] as f}<option value={String(f)}>{frameLabel(f)}</option>{/each}
      </select>
    <label for="{uid}-min">Min length (bp)</label>
      <input id="{uid}-min" type="number" min="0" step="1" bind:value={minLength} />
    <label for="{uid}-status">Status</label>
      <select id="{uid}-status" bind:value={status}><option value="">All</option><option value="Complete">Complete</option><option value="Partial">Partial</option></select>
  </div>
  <table aria-label="Detected ORFs">
    <thead>
      <tr>
        <th scope="col" aria-sort={ariaSort("rank")}><button type="button" class="sort" onclick={() => sortBy("rank")}><span class="sr-only">Sort by </span><span aria-hidden="true">#</span><span class="sr-only">rank</span></button></th>
        <th scope="col" aria-sort={ariaSort("frame")}><button type="button" class="sort" onclick={() => sortBy("frame")}><span class="sr-only">Sort by </span>Frame</button></th>
        <th scope="col" class="n" aria-sort={ariaSort("start")}><button type="button" class="sort" onclick={() => sortBy("start")}><span class="sr-only">Sort by </span>Start</button></th>
        <th scope="col" class="n">End</th>
        <th scope="col" class="n" aria-sort={ariaSort("length")}><button type="button" class="sort" onclick={() => sortBy("length")}><span class="sr-only">Sort by </span>bp</button></th>
        <th scope="col" class="n">aa</th>
        <th scope="col">Start/stop</th>
        <th scope="col">Status</th>
        <th scope="col"><span class="sr-only">Selection</span></th>
      </tr>
    </thead>
    <tbody>
      {#each rows as orf (orf.key)}
        {@const range = displayRange(orf.start, orf.stop, length)}
        {@const selected = orf.key === selectedKey}
        <tr class:sel={selected}>
          <td>{orf.rank}</td>
          <td>{frameLabel(orf.frame)}</td>
          <td class="n">{formatInt(range.start)}</td>
          <td class="n">{formatInt(range.end)}{#if range.wraps} <span class="wrap" title="This ORF runs across the origin of the circular sequence">crosses origin</span>{/if}</td>
          <td class="n">{formatInt(orf.length)}</td>
          <td class="n">{formatInt(orf.protein_length)}</td>
          <td class="mono">{orf.start_codon}/{orf.stop_codon}</td>
          <td class:ok={orf.status === "Complete"} class:partial={orf.status.startsWith("Partial")}>{orf.status}</td>
          <td>
            {#if selected}<span class="selected">Selected</span>
            {:else}<button type="button" class="btn sbtn" aria-label={`Select ORF ${orf.rank}`} onclick={() => onSelect(orf.key)}>Select</button>{/if}
          </td>
        </tr>
      {:else}
        <tr><td colspan="9" class="muted">{orfs.length === 0 ? "No ORFs found with these settings." : "No ORF matches the filter."}</td></tr>
      {/each}
    </tbody>
  </table>
  <p class="legend">
    Showing {formatInt(rows.length)} of {formatInt(total)} · 1-based coordinates · {sortText}{#if filtering}
      · {formatInt(shown.length)} match the filter{/if}{#if more}
      · {formatInt(orfs.length)} loaded; filter and sort apply to the loaded ORFs{/if}
  </p>
  {#if pages > 1 || more}
    <div class="pager" role="group" aria-label="Table pages">
      <button type="button" class="btn sbtn" onclick={() => (page = 0)} disabled={page === 0 || busy}>First page</button>
      <button type="button" class="btn sbtn" onclick={() => (page -= 1)} disabled={page === 0 || busy}>Previous page</button>
      <span class="muted">Page {formatInt(page + 1)} of {formatInt(pages)}{more ? "+" : ""}</span>
      <button type="button" class="btn sbtn" onclick={next} disabled={busy || ((page + 1) * PAGE >= shown.length && !more)}>Next page</button>
      <button type="button" class="btn sbtn" onclick={last} disabled={busy || (page === pages - 1 && !more)}>Last page</button>
      {#if busy}<span class="muted" role="status">Loading ORFs…</span>{/if}
    </div>
  {/if}
</section>

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; min-width: 0; }
  h3 { margin: 0 0 8px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .tools { display: flex; gap: 8px; align-items: center; font-weight: 400; }
  .filter { width: 120px; }
  .filter, .filters select, .filters input { background: var(--panel2); border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 8px; font: inherit; font-size: 13px; }
  .filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 12px; color: var(--muted); }
  .filters label:not(:first-child) { margin-left: 8px; }
  .filters input { width: 80px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); }
  th { color: var(--muted); font-weight: 500; }
  .n { text-align: right; font-variant-numeric: tabular-nums; }
  tr.sel td { background: #08283a; }
  .ok { color: var(--green); }
  .partial { color: var(--yellow); }
  .selected { color: var(--cyan); }
  .wrap { font-size: 11px; color: var(--yellow); border: 1px solid var(--line); border-radius: 999px; padding: 0 6px; white-space: nowrap; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .muted { color: var(--muted); }
  .legend { color: var(--muted); font-size: 12px; margin: 6px 0; }
  .pager { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 12px; }
  .sort { background: none; border: 0; padding: 0; color: inherit; font: inherit; cursor: pointer; text-decoration: underline dotted; }
  .sort:focus-visible, .filter:focus-visible, .filters :focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn:hover:not(:disabled) { background: var(--panel2); }
  .btn:disabled { color: var(--muted); cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .sbtn { font-size: 12px; padding: 2px 10px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
