<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The predicted gel as one lane drawn from the engine's band data (size, copies, relative abundance). Larger
  // fragments run nearer the well (sizes on a log scale; the position is a drawing, not an engine value). The engine
  // provides no size ladder, so none is drawn. Every band carries its size as text.
  import { gelRows, num } from "./restrictionFormat";

  interface Band { size: number; copies: number; relative_abundance?: number }
  let { bands, total }: { bands: Band[]; total: number } = $props();

  const TOP = 56;
  const SPAN = 200;
  const LABEL_GAP = 14;
  const rows = $derived(gelRows(bands, TOP, SPAN));
  // A label is left out when the one above it would overlap; the table lists every band.
  const shown = $derived.by(() => {
    let last = -Infinity;
    return rows.map((row) => {
      if (row - last < LABEL_GAP) return false;
      last = row;
      return true;
    });
  });
  const omitted = $derived(shown.filter((s) => !s).length);
</script>

<figure>
  <svg
    data-testid="gel" viewBox="0 0 360 290" role="img"
    aria-label={`Predicted gel, one lane with ${bands.length === 1 ? "1 band" : `${num(bands.length)} bands`}: ${bands.slice(0, 12).map((b) => `${num(b.size)} bp`).join(", ")}${bands.length > 12 ? ", and more" : ""}.`}
  >
    <rect class="gel" x="10" y="10" width="340" height="270" rx="6" />
    <rect class="well" x="70" y="22" width="80" height="12" />
    <text class="note" x="110" y="48" text-anchor="middle">well</text>
    {#each bands as band, i}
      <g data-band data-size={band.size} data-copies={band.copies}>
        <rect class="band" x="70" y={rows[i] - 3} width="80" height="6" style="opacity: {0.35 + 0.65 * (band.relative_abundance ?? 1)}" />
        {#if shown[i]}
          <text class="band-label" x="162" y={rows[i] + 4}>{num(band.size)} bp</text>
          {#if band.copies > 1}<text class="copies-label" x="250" y={rows[i] + 4}>{num(band.copies)} fragments</text>{/if}
        {/if}
      </g>
    {/each}
  </svg>
  <figcaption>
    Bands are drawn from the engine's predicted sizes, larger ones nearer the well. There is no size ladder: the engine provides none.
    {#if total > bands.length}Drawn: {num(bands.length)} of {num(total)} bands. {/if}
    {#if omitted > 0}{num(omitted)} labels are left out where they would overlap; the table lists every band.{/if}
  </figcaption>
</figure>

<style>
  figure { margin: 0; }
  svg { width: 100%; max-width: 360px; height: auto; display: block; }
  .gel { fill: var(--panel2); stroke: var(--line); }
  .well { fill: var(--bg, #0b1220); stroke: var(--muted); }
  .band { fill: var(--text); }
  text { fill: var(--text); font-size: 12px; font-family: ui-monospace, Consolas, monospace; }
  .note, .copies-label { fill: var(--muted); }
  figcaption { font-size: 12px; color: var(--muted); margin-top: 4px; max-width: 30rem; }
</style>
