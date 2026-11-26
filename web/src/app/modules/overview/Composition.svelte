<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { formatInt, formatPercent } from "../../format/numbers";

  let { counts, percentages }: { counts: Record<string, number>; percentages: Record<string, number> } = $props();
  const ORDER = ["A", "C", "G", "T", "U"];
  const symbols = $derived(ORDER.filter((s) => s in percentages));
</script>

<section class="card">
  <h3>Composition</h3>
  <ul>
    {#each symbols as s}
      <li data-testid="composition-{s}">
        <span class="sym">{s}</span>
        <span class="track" aria-hidden="true"><span class="bar" style="width: {percentages[s]}%"></span></span>
        <span class="pct">{formatPercent(percentages[s])}</span>
        <span class="cnt">{formatInt(counts[s] ?? 0)}</span>
      </li>
    {/each}
  </ul>
</section>

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; }
  h3 { margin: 0 0 8px; font-size: 15px; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  li { display: grid; grid-template-columns: 1.5em 1fr 6em 6em; gap: 10px; align-items: center; font-size: 13px; }
  .sym { font-weight: 600; font-family: ui-monospace, Consolas, monospace; }
  .track { background: var(--panel2); border: 1px solid var(--line); border-radius: 4px; height: 12px; display: block; overflow: hidden; }
  .bar { display: block; height: 100%; background: var(--cyan); }
  .pct, .cnt { text-align: right; font-variant-numeric: tabular-nums; }
  .cnt { color: var(--muted); }
</style>
