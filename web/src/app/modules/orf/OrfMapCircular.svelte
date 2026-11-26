<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The engine's ORFs of a circular record as arcs on two strand rings (three frame tracks each). An ORF across
  // the origin is one continuous arc.
  import { formatInt } from "../../format/numbers";
  import { activateKey, niceStep, orfAriaLabel } from "./mapGeometry";
  import type { Orf } from "./orfTable";

  let { orfs, length, name, selectedKey, onSelect }: {
    orfs: Orf[];
    length: number;
    name: string;
    selectedKey: string | null;
    onSelect: (key: string) => void;
  } = $props();

  const CX = 250, CY = 215;
  /** Track radii: + strand frames 1–3 (outer ring), − strand frames 1–3 (inner ring). */
  const RADIUS: Record<number, number> = { 1: 172, 2: 160, 3: 148, [-1]: 120, [-2]: 108, [-3]: 96 };
  const TICK_R = 184;
  const L = $derived(Math.max(length, 1));
  // Every 500 bp on plasmid-sized records; a coarser round step keeps long records readable.
  const step = $derived(Math.max(500, niceStep(length, 12)));
  const ticks = $derived.by(() => {
    const list: number[] = [];
    for (let p = step; p < length; p += step) list.push(p);
    return list;
  });

  function point(p0: number, r: number): [number, number] {
    const angle = (p0 / L) * 2 * Math.PI;
    return [CX + r * Math.sin(angle), CY - r * Math.cos(angle)];
  }

  function arc(orf: Orf): string {
    const r = RADIUS[orf.frame] ?? RADIUS[1];
    // One arc from the first base to the end of the stop codon; past the origin it simply continues.
    let span = orf.stop + 1 - orf.start;
    span = Math.min(Math.max(span, L / 720), L * 0.9995);
    const [x1, y1] = point(orf.start, r);
    const [x2, y2] = point(orf.start + span, r);
    const large = span / L > 0.5 ? 1 : 0;
    return `M${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 ${large} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`;
  }
</script>

<svg class="map" viewBox="0 0 700 430" role="group" aria-label={`Circular ORF map of ${name}`}>
  {#each Object.values(RADIUS) as r}
    <circle class="track" cx={CX} cy={CY} {r} />
  {/each}
  <line class="origin-line" x1={CX} x2={CX} y1={CY - 86} y2={CY - TICK_R - 6} />
  <text class="origin" x={CX} y={CY - TICK_R - 12} text-anchor="middle">origin · 1</text>
  {#each ticks as p}
    {@const [ax, ay] = point(p - 1, TICK_R)}
    {@const [bx, by] = point(p - 1, TICK_R + 6)}
    {@const [tx, ty] = point(p - 1, TICK_R + 18)}
    <line class="axis" x1={ax} y1={ay} x2={bx} y2={by} />
    <text class="tick" x={tx} y={ty + 4} text-anchor={tx < CX - 10 ? "end" : tx > CX + 10 ? "start" : "middle"}>{formatInt(p)}</text>
  {/each}
  {#each orfs as orf (orf.key)}
    {@const selected = orf.key === selectedKey}
    <path
      class="orf"
      class:minus={orf.strand === "-"}
      class:selected
      d={arc(orf)}
      role="button"
      tabindex="0"
      aria-label={orfAriaLabel(orf, length)}
      aria-pressed={selected ? "true" : "false"}
      onclick={() => onSelect(orf.key)}
      onkeydown={(event) => activateKey(event, () => onSelect(orf.key))}
    />
  {/each}
  <text class="center" x={CX} y={CY - 4} text-anchor="middle">{name}</text>
  <text class="center sub" x={CX} y={CY + 16} text-anchor="middle">{formatInt(length)} bp</text>
  <text class="ring" x="490" y="170">+ strand</text>
  <text class="note" x="490" y="188">outer ring: +1, +2, +3 from outside in</text>
  <text class="ring" x="490" y="230">− strand</text>
  <text class="note" x="490" y="248">inner ring: −1, −2, −3 from outside in</text>
</svg>
<p class="legend">1-based positions, ticks every {formatInt(step)} bp, clockwise from the origin.</p>

<style>
  .map { width: 100%; max-width: 720px; height: auto; display: block; }
  .track { fill: none; stroke: var(--line); stroke-width: 9; }
  .axis, .origin-line { stroke: var(--muted); }
  .origin-line { stroke-dasharray: 3 3; }
  .tick, .note { fill: var(--muted); font-size: 11px; }
  .origin { fill: var(--text); font-size: 12px; }
  .center { fill: var(--text); font-size: 14px; }
  .center.sub { fill: var(--muted); font-size: 12px; }
  .ring { fill: var(--text); font-size: 13px; }
  .orf { fill: none; stroke: var(--blue); stroke-width: 9; cursor: pointer; }
  .orf.minus { stroke: var(--violet); }
  .orf.selected { stroke: var(--cyan); stroke-width: 13; }
  .orf:focus { outline: none; }
  .orf:focus-visible { stroke-width: 15; }
  .legend { color: var(--muted); font-size: 12px; margin: 4px 0 0; }
</style>
