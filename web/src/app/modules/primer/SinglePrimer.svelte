<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The result of Single Primer Analysis (_primer_ui_single_analysis): the engine computes the nearest-neighbor,
  // Wallace and salt-adjusted Tm of the primer for the same conditions, and the page shows all three, labeled.
  import { formatFixed, formatInt } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import { SCREENS_NOTE, TM_NOTE } from "./primerFormat";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as any);
  const deg = (x: number) => `${formatFixed(x, 2)} °C`;
  const bp = (n: number) => `${formatInt(n)} bp`;
</script>

<section aria-label="Primer analysis" data-testid="single-result">
  <dl class="facts">
    <dt>Sequence</dt><dd class="mono">{data.sequence}</dd>
    <dt>Length</dt><dd>{bp(data.length)}</dd>
    <dt>GC content</dt><dd>{formatFixed(data.gc_percent, 2)} %</dd>
    <dt>Nearest-neighbor Tm</dt><dd data-testid="tm-nearest-neighbor">{deg(data.nearest_neighbor_tm)}</dd>
    <dt>Wallace Tm</dt><dd data-testid="tm-wallace">{deg(data.wallace_tm)}</dd>
    <dt>Salt-adjusted Tm</dt><dd data-testid="tm-salt-adjusted">{deg(data.salt_adjusted_tm)}</dd>
    <dt>ΔH</dt><dd>{formatFixed(data.delta_h_kcal_mol, 2)} kcal/mol</dd>
    <dt>ΔS</dt><dd>{formatFixed(data.delta_s_cal_mol_k, 2)} cal/(mol·K)</dd>
    <dt>ΔG at 25 °C</dt><dd>{formatFixed(data.delta_g_kcal_mol, 2)} kcal/mol</dd>
    <dt>Effective salt</dt><dd>{formatFixed(data.effective_salt_mM, 2)} mM</dd>
    <dt>3′ GC clamp</dt><dd>{bp(data.gc_clamp)}</dd>
    <dt>Longest homopolymer</dt><dd>{data.max_homopolymer}</dd>
    <dt>Longest tandem repeat</dt><dd>{data.max_tandem_repeat_copies}</dd>
    <dt>Hairpin stem (screen)</dt><dd>{bp(data.hairpin.max_stem)} ({data.hairpin.severity})</dd>
    <dt>Self-dimer stem (screen)</dt><dd>{bp(data.self_dimer.max_stem)} ({data.self_dimer.severity})</dd>
  </dl>
  <p class="note">The three Tm values are computed for the same conditions.</p>
  <p class="note">{SCREENS_NOTE}</p>
  <p class="note">{TM_NOTE}</p>
</section>

<style>
  section { display: flex; flex-direction: column; gap: 6px; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; font-size: 13px; }
  dt { color: var(--muted); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .note { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
</style>
