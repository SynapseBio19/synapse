<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // A plain SVG line chart of a window profile (used for GC and for complexity). Every value drawn or printed
  // comes from the engine's result; this component only maps numbers to pixels and formats text.
  import { formatFixed, formatInt } from "../../format/numbers";

  interface Position { start: number; end: number }
  interface Statistics {
    /** Windows that could be resolved; 0 when every window contains ambiguous bases. */
    count: number;
    minimum: number | null;
    maximum: number | null;
    average: number | null;
    minimum_position: Position | null;
    maximum_position: Position | null;
  }
  interface Props {
    title: string;
    /** [1-based window start, value] pairs from the engine (display-decimated). */
    points: [number, number | null][];
    total: number;
    shown: number;
    /** Sequence length, the right end of the x axis. */
    length: number;
    window: number;
    yLabel: string;
    digits: number;
    unit?: string;
    /** The overall value of the whole sequence, drawn as a dashed line. */
    reference?: number;
    statistics?: Statistics | null;
    unavailable?: string | null;
  }
  let { title, points, total, shown, length, window: windowSize, yLabel, digits, unit = "", reference, statistics, unavailable }: Props = $props();

  const W = 640, H = 240, L = 58, R = 14, T = 12, B = 44;
  const geom = $derived.by(() => {
    // Windows with ambiguous bases are unresolved (null): they are gaps, never zeros.
    const ys = points.map((p) => p[1]).filter((y): y is number => y !== null);
    if (ys.length === 0) return null;
    if (reference !== undefined) ys.push(reference);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (!(hi > lo)) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.05;
    lo -= pad; hi += pad;
    const x0 = 1, x1 = Math.max(length, x0 + 1);
    const px = (x: number) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
    const py = (y: number) => H - B - ((y - lo) / (hi - lo)) * (H - T - B);
    // Runs of resolved windows; a run of one window has no line and is drawn as a marker.
    const runs: [number, number][][] = [];
    let current: [number, number][] | null = null;
    for (const [x, y] of points) {
      if (y === null) { current = null; continue; }
      if (!current) { current = []; runs.push(current); }
      current.push([x, y]);
    }
    const path = runs
      .filter((r) => r.length > 1)
      .map((r) => r.map(([x, y], i) => `${i === 0 ? "M" : "L"}${px(x).toFixed(1)},${py(y).toFixed(1)}`).join(""))
      .join("");
    const dots = runs.filter((r) => r.length === 1).map(([[x, y]]) => ({ x: px(x), y: py(y) }));
    const yTicks = [0, 1, 2, 3, 4].map((i) => lo + ((hi - lo) * i) / 4);
    const xTicks = [0, 1, 2, 3, 4].map((i) => (i === 0 ? x0 : Math.round(x0 + ((x1 - x0) * i) / 4)));
    return { px, py, path, dots, yTicks, xTicks };
  });
  const fmt = (v: number | null) => (v === null ? "n/a" : `${formatFixed(v, digits)}${unit ? " " + unit : ""}`);
  const pos = (p: Position | null | undefined) => (p ? `${formatInt(p.start)}–${formatInt(p.end)}` : "");
</script>

<section class="card">
  <h3>{title} <span class="sub">{windowSize}-bp window</span></h3>
  {#if unavailable !== null && unavailable !== undefined}
    <p class="muted">{unavailable}</p>
  {:else if points.length === 0}
    <p class="muted">No windows: the sequence is shorter than the window.</p>
  {:else if geom === null}
    <p class="muted">No windows could be resolved: every window contains ambiguous bases.</p>
  {:else}
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="{title} along the sequence, {yLabel} against position in bp" width="100%">
      {#each geom.yTicks as t}
        <line x1={L} x2={W - R} y1={geom.py(t)} y2={geom.py(t)} class="grid" />
        <text x={L - 6} y={geom.py(t) + 4} text-anchor="end" class="tick">{formatFixed(t, digits)}</text>
      {/each}
      {#each geom.xTicks as t}
        <line x1={geom.px(t)} x2={geom.px(t)} y1={H - B} y2={H - B + 5} class="axis" />
        <text x={geom.px(t)} y={H - B + 18} text-anchor="middle" class="tick">{formatInt(t)}</text>
      {/each}
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} class="axis" />
      <line x1={L} x2={L} y1={T} y2={H - B} class="axis" />
      {#if reference !== undefined}
        <line x1={L} x2={W - R} y1={geom.py(reference)} y2={geom.py(reference)} class="ref" />
      {/if}
      <path d={geom.path} class="line" />
      {#each geom.dots as d}<circle cx={d.x} cy={d.y} r="2.5" class="dot" />{/each}
      <text x={(L + W - R) / 2} y={H - 6} text-anchor="middle" class="label">Position (bp, 1-based window start)</text>
      <text transform="translate(12 {(T + H - B) / 2}) rotate(-90)" text-anchor="middle" class="label">{yLabel}</text>
    </svg>
    <p class="legend">
      Solid line: {yLabel.toLowerCase()} per window{#if reference !== undefined}. Dashed line: overall value for the whole sequence, {fmt(reference)}{/if}.
    </p>
    {#if statistics && statistics.count > 0}
      <p class="legend">
        Minimum {fmt(statistics.minimum)} (windows {pos(statistics.minimum_position)}) · Maximum {fmt(statistics.maximum)} (windows {pos(statistics.maximum_position)}) · Average {fmt(statistics.average)}
      </p>
    {/if}
    {#if shown < total}
      <p class="legend">Profile shown at {formatInt(shown)} of {formatInt(total)} windows</p>
    {/if}
  {/if}
</section>

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; }
  h3 { margin: 0 0 8px; font-size: 15px; display: flex; justify-content: space-between; align-items: center; }
  .sub { color: var(--muted); font-size: 12px; font-weight: 400; }
  svg { display: block; max-width: 100%; height: auto; }
  .grid { stroke: var(--line); }
  .axis { stroke: var(--muted); }
  .line { fill: none; stroke: var(--cyan); stroke-width: 1.6; }
  .dot { fill: var(--cyan); }
  .ref { stroke: var(--yellow); stroke-width: 1.2; stroke-dasharray: 5 4; }
  .tick { fill: var(--muted); font-size: 11px; }
  .label { fill: var(--muted); font-size: 12px; }
  .legend { color: var(--muted); font-size: 12px; margin: 6px 0 0; }
  .muted { color: var(--muted); margin: 0; }
</style>
