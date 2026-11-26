<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // Six reading-frame lanes with the engine's ORFs; an ORF across the origin is drawn as two segments.
  import { formatInt } from "../../format/numbers";
  import { activateKey, niceStep, orfAriaLabel, segments } from "./mapGeometry";
  import type { Orf } from "./orfTable";

  let { orfs, length, circular, name, selectedKey, onSelect }: {
    orfs: Orf[];
    length: number;
    circular: boolean;
    name: string;
    selectedKey: string | null;
    onSelect: (key: string) => void;
  } = $props();

  const LANES = [1, 2, 3, -1, -2, -3];
  const LANE_LABELS = ["+1", "+2", "+3", "−1", "−2", "−3"];
  const X0 = 60, W = 920, TOP = 14, LANE = 30, RULER = TOP + LANE * 6 + 6;
  const x = (p0: number) => X0 + (p0 / Math.max(length, 1)) * W;
  const laneY = (frame: number) => TOP + Math.max(0, LANES.indexOf(frame)) * LANE;
  const ticks = $derived.by(() => {
    const step = niceStep(length);
    const list = [1];
    for (let p = step; p <= length; p += step) list.push(p);
    return list;
  });
</script>

<svg class="map" viewBox="0 0 1000 250" role="group" aria-label={`ORF map of ${name} in six reading frames`}>
  {#each LANES as frame, i}
    <text class="lane" x="8" y={laneY(frame) + 14}>{LANE_LABELS[i]}</text>
    <line class="track" x1={X0} x2={X0 + W} y1={laneY(frame) + 10} y2={laneY(frame) + 10} />
  {/each}
  {#each orfs as orf (orf.key)}
    {@const selected = orf.key === selectedKey}
    <g
      class="orf"
      class:minus={orf.strand === "-"}
      class:selected
      role="button"
      tabindex="0"
      aria-label={orfAriaLabel(orf, length)}
      aria-pressed={selected ? "true" : "false"}
      onclick={() => onSelect(orf.key)}
      onkeydown={(event) => activateKey(event, () => onSelect(orf.key))}
    >
      {#each segments(orf, length) as [a, b]}
        <rect x={x(a)} y={laneY(orf.frame) + 2} width={Math.max(2, x(b) - x(a))} height="16" rx="3" />
      {/each}
    </g>
  {/each}
  <line class="axis" x1={X0} x2={X0 + W} y1={RULER} y2={RULER} />
  {#each ticks as p}
    <line class="axis" x1={x(p - 1)} x2={x(p - 1)} y1={RULER} y2={RULER + 6} />
    <text class="tick" x={x(p - 1)} y={RULER + 20} text-anchor={p === 1 ? "start" : "middle"}>{formatInt(p)}</text>
  {/each}
  <text class="end" x={X0 + W} y={RULER + 40} text-anchor="end">{formatInt(length)}{circular ? " → origin" : ""}</text>
</svg>
<p class="legend">1-based positions. Lanes are the reading frames: + forward strand, − reverse strand.</p>

<style>
  .map { width: 100%; height: auto; display: block; }
  .lane, .tick, .end { fill: var(--muted); font-size: 13px; }
  .tick, .end { font-size: 12px; }
  .track { stroke: var(--line); }
  .axis { stroke: var(--muted); }
  .orf { cursor: pointer; fill: var(--blue); }
  .orf.minus { fill: var(--violet); }
  .orf.selected { fill: var(--cyan); }
  .orf.selected rect { stroke: var(--text); stroke-width: 2; }
  .orf:focus { outline: none; }
  .orf:focus-visible rect { stroke: var(--text); stroke-width: 3; }
  .orf:hover rect { opacity: 0.85; }
  .legend { color: var(--muted); font-size: 12px; margin: 4px 0 0; }
</style>
