<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The sites of the restriction map drawn on the molecule, linear or circular. Each site is a tick with its enzyme
  // and 1-based position as text (never by color alone); where labels would overlap, some are left out and the table
  // lists every site.
  import { layoutLabels, num, siteAngle } from "./restrictionFormat";

  let { sites, length, shape }: { sites: { enzyme: string; site_position: number }[]; length: number; shape: "linear" | "circular" } = $props();

  const LINEAR = { width: 800, left: 40, right: 760, axis: 120, lanes: 4, gap: 0.11 };
  const CIRCLE = { size: 640, c: 320, r: 150, lanes: 3, gap: 0.09 };

  const lanes = $derived(layoutLabels(sites.map((s) => s.site_position), length, shape === "linear" ? LINEAR.gap : CIRCLE.gap, shape === "linear" ? LINEAR.lanes : CIRCLE.lanes));
  const omitted = $derived(lanes.filter((lane) => lane === null).length);
  const label = (site: { enzyme: string; site_position: number }) => `${site.enzyme} ${num(site.site_position)}`;
  const linearX = (position: number) => LINEAR.left + ((position - 1) / Math.max(length - 1, 1)) * (LINEAR.right - LINEAR.left);
  const polar = (angle: number, radius: number) => ({ x: CIRCLE.c + radius * Math.sin(angle), y: CIRCLE.c - radius * Math.cos(angle) });
  const summary = $derived(
    `Restriction map of ${num(length)} bp, ${shape}: ${sites.length === 1 ? "1 site" : `${num(sites.length)} sites`} drawn. The table below lists every site.`,
  );
</script>

<figure>
  {#if shape === "linear"}
    <svg data-testid="cut-map" data-shape="linear" viewBox="0 0 {LINEAR.width} 190" role="img" aria-label={summary}>
      <line class="axis" x1={LINEAR.left} x2={LINEAR.right} y1={LINEAR.axis} y2={LINEAR.axis} />
      <text class="end" x={LINEAR.left} y={LINEAR.axis + 22} text-anchor="middle">1</text>
      <text class="end" x={LINEAR.right} y={LINEAR.axis + 22} text-anchor="middle">{num(length)}</text>
      {#each sites as site, i}
        {@const x = linearX(site.site_position)}
        <line class="tick" x1={x} x2={x} y1={LINEAR.axis - 8} y2={LINEAR.axis + 8} />
        {#if lanes[i] !== null}
          {@const y = LINEAR.axis - 16 - (lanes[i] ?? 0) * 22}
          <line class="lead" x1={x} x2={x} y1={LINEAR.axis - 8} y2={y + 3} />
          <text class="site-label" {x} {y} text-anchor="middle">{label(site)}</text>
        {/if}
      {/each}
    </svg>
  {:else}
    <svg data-testid="cut-map" data-shape="circular" viewBox="0 0 {CIRCLE.size} {CIRCLE.size}" role="img" aria-label={summary}>
      <circle class="axis" cx={CIRCLE.c} cy={CIRCLE.c} r={CIRCLE.r} fill="none" />
      <text class="end" x={CIRCLE.c} y={CIRCLE.c - 4} text-anchor="middle">{num(length)} bp</text>
      <text class="end" x={CIRCLE.c} y={CIRCLE.c + 16} text-anchor="middle">position 1 at the top</text>
      {#each sites as site, i}
        {@const angle = siteAngle(site.site_position, length)}
        {@const a = polar(angle, CIRCLE.r - 8)}
        {@const b = polar(angle, CIRCLE.r + 8)}
        <line class="tick" x1={a.x} x2={b.x} y1={a.y} y2={b.y} />
        {#if lanes[i] !== null}
          {@const inner = polar(angle, CIRCLE.r + 8)}
          {@const at = polar(angle, CIRCLE.r + 24 + (lanes[i] ?? 0) * 16)}
          <line class="lead" x1={inner.x} x2={at.x} y1={inner.y} y2={at.y} />
          <text class="site-label" x={at.x} y={at.y + 4} text-anchor={Math.sin(angle) >= 0 ? "start" : "end"} dx={Math.sin(angle) >= 0 ? 4 : -4}>{label(site)}</text>
        {/if}
      {/each}
    </svg>
  {/if}
  {#if omitted > 0}
    <figcaption>{num(omitted)} of {num(sites.length)} labels are left out where they would overlap; the table lists every site.</figcaption>
  {/if}
</figure>

<style>
  figure { margin: 0; }
  svg { width: 100%; max-width: 760px; height: auto; display: block; }
  .axis { stroke: var(--muted); stroke-width: 2; }
  .tick { stroke: var(--cyan); stroke-width: 2.5; }
  .lead { stroke: var(--line); stroke-width: 1; }
  text { fill: var(--text); font-size: 12px; font-family: ui-monospace, Consolas, monospace; }
  .end { fill: var(--muted); }
  figcaption { font-size: 12px; color: var(--muted); margin-top: 4px; }
</style>
