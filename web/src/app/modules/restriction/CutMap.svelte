<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The sites of the restriction map drawn on the molecule, linear or circular. Each site is a tick with its enzyme
  // and 1-based position as text (never by color alone). Labels never overlap (see mapLayout.ts); a label that does
  // not fit is left out and the table lists every site.
  import { CIRCLE, circularLayout, LINEAR, linearLayout, linearX, polar } from "./mapLayout";
  import { num, siteAngle } from "./restrictionFormat";

  let { sites, length, shape }: { sites: { enzyme: string; site_position: number }[]; length: number; shape: "linear" | "circular" } = $props();

  const label = (site: { enzyme: string; site_position: number }) => `${site.enzyme} ${num(site.site_position)}`;
  const placed = $derived(
    shape === "linear"
      ? linearLayout(sites.map((s) => ({ text: label(s), x: linearX(s.site_position, length) })))
      : circularLayout(sites.map((s) => ({ text: label(s), angle: siteAngle(s.site_position, length) }))),
  );
  const omitted = $derived(placed.filter((p) => p === null).length);
  const summary = $derived(
    `Restriction map of ${num(length)} bp, ${shape}: ${sites.length === 1 ? "1 site" : `${num(sites.length)} sites`} drawn. The table below lists every site.`,
  );
</script>

<figure>
  {#if shape === "linear"}
    <svg data-testid="cut-map" data-shape="linear" viewBox="0 0 {LINEAR.width} {LINEAR.axis + 40}" role="img" aria-label={summary}>
      <line class="axis" x1={LINEAR.left} x2={LINEAR.right} y1={LINEAR.axis} y2={LINEAR.axis} />
      <text class="end" x={LINEAR.left} y={LINEAR.axis + 24} text-anchor="middle">1</text>
      <text class="end" x={LINEAR.right} y={LINEAR.axis + 24} text-anchor="middle">{num(length)}</text>
      {#each sites as site, i}
        {@const x = linearX(site.site_position, length)}
        {@const p = placed[i]}
        <line class="tick" x1={x} x2={x} y1={LINEAR.axis - 8} y2={LINEAR.axis + 8} />
        {#if p}
          <line class="lead" x1={p.from.x} x2={p.to.x} y1={p.from.y} y2={p.to.y} />
          <text class="site-label" x={p.x} y={p.y} text-anchor={p.anchor} data-box="{p.box.x0},{p.box.y0},{p.box.x1},{p.box.y1}">{p.text}</text>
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
        {@const p = placed[i]}
        <line class="tick" x1={a.x} x2={b.x} y1={a.y} y2={b.y} />
        {#if p}
          <line class="lead" x1={p.from.x} x2={p.to.x} y1={p.from.y} y2={p.to.y} />
          <text class="site-label" x={p.x} y={p.y} text-anchor={p.anchor} data-box="{p.box.x0},{p.box.y0},{p.box.x1},{p.box.y1}">{p.text}</text>
        {/if}
      {/each}
    </svg>
  {/if}
  {#if omitted > 0}
    <figcaption>{num(omitted)} of {num(sites.length)} labels are left out where they would not fit; the table lists every site.</figcaption>
  {/if}
</figure>

<style>
  figure { margin: 0; }
  svg { width: 100%; max-width: 760px; height: auto; display: block; }
  .axis { stroke: var(--muted); stroke-width: 2; }
  .tick { stroke: var(--cyan); stroke-width: 2.5; }
  .lead { stroke: var(--muted); stroke-width: 0.75; opacity: 0.7; }
  text { fill: var(--text); font-size: 12px; font-family: ui-monospace, Consolas, monospace; }
  .end { fill: var(--muted); }
  figcaption { font-size: 12px; color: var(--muted); margin-top: 4px; }
</style>
