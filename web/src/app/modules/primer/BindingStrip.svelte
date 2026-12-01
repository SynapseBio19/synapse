<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The binding sites of the top pairs on a strip of the sequence, drawn from the engine's `binding_features` (1-based,
  // inclusive; the critical 3' end of each primer darker). The page computes no site: it scales what it is given.
  import { formatInt } from "../../format/numbers";
  import type { PrimerFeature } from "../../state/session.svelte";

  let { features }: { features: PrimerFeature[] } = $props();

  const LEFT = 56;
  const WIDTH = 640;
  const ROW = 22;
  const TOP = 28;

  interface Row { rank: number; items: PrimerFeature[] }
  const rows = $derived.by(() => {
    const byRank = new Map<number, PrimerFeature[]>();
    for (const feature of features) {
      const rank = Number(/^pair (\d+) /.exec(feature.name)?.[1] ?? 0);
      byRank.set(rank, [...(byRank.get(rank) ?? []), feature]);
    }
    return [...byRank.entries()].sort((a, b) => a[0] - b[0]).map(([rank, items]): Row => ({ rank, items }));
  });
  const low = $derived(Math.min(...features.map((f) => f.start)));
  const high = $derived(Math.max(...features.map((f) => f.end)));
  const span = $derived(Math.max(high - low + 1, 1));
  const x = (position: number) => LEFT + ((position - low) / span) * WIDTH;
  const w = (start: number, end: number) => Math.max(((end - start + 1) / span) * WIDTH, 2);
  const height = $derived(TOP + rows.length * ROW + 8);
  const label = (f: PrimerFeature) => `${f.name}, ${formatInt(f.start)}–${formatInt(f.end)}, ${f.critical_label} ${formatInt(f.critical[0])}–${formatInt(f.critical[1])}`;
</script>

{#if features.length > 0}
  <figure data-testid="binding-strip">
    <svg
      viewBox="0 0 {LEFT + WIDTH + 12} {height}" role="img"
      aria-label={`Binding sites of the top ${rows.length === 1 ? "pair" : `${rows.length} pairs`} on the sequence, positions ${formatInt(low)} to ${formatInt(high)}.`}
    >
      <line class="axis" x1={LEFT} x2={LEFT + WIDTH} y1={TOP - 8} y2={TOP - 8} />
      <text class="tick" x={LEFT} y={TOP - 14} text-anchor="start">{formatInt(low)}</text>
      <text class="tick" x={LEFT + WIDTH} y={TOP - 14} text-anchor="end">{formatInt(high)}</text>
      {#each rows as row, i (row.rank)}
        <text class="rank" x={LEFT - 8} y={TOP + i * ROW + 12} text-anchor="end">Pair {row.rank}</text>
        {#each row.items as f (f.name)}
          {@const reverse = f.name.includes("reverse")}
          <g data-binding data-name={f.name} data-start={f.start} data-end={f.end}>
            <title>{label(f)}</title>
            <rect class="site" class:reverse x={x(f.start)} y={TOP + i * ROW} width={w(f.start, f.end)} height="16" rx="2" />
            <rect class="critical" x={x(f.critical[0])} y={TOP + i * ROW} width={w(f.critical[0], f.critical[1])} height="16" rx="2" />
          </g>
        {/each}
      {/each}
    </svg>
    <figcaption>
      Binding sites of the top {rows.length === 1 ? "pair" : `${rows.length} pairs`}, positions {formatInt(low)}–{formatInt(high)}.
      Each pair has a forward (cyan) and a reverse (violet) primer; the darker end is the 3′ end, where a mismatch most affects extension.
    </figcaption>
  </figure>
{/if}

<style>
  figure { margin: 0; }
  svg { width: 100%; max-width: 760px; height: auto; display: block; }
  .axis { stroke: var(--muted); stroke-width: 1; }
  .site { fill: var(--cyan); opacity: 0.55; }
  .site.reverse { fill: var(--violet); }
  .critical { fill: var(--bg); opacity: 0.5; }
  text { fill: var(--text); font-size: 12px; font-family: ui-monospace, Consolas, monospace; }
  .tick { fill: var(--muted); }
  figcaption { font-size: 12px; color: var(--muted); margin-top: 4px; max-width: 46rem; }
</style>
