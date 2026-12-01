<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The ranked primer pairs: one row per pair with the engine's Tm, GC, product size and screens, and below it each
  // pair's full report as the terminal prints it (positions are the engine's start + 1).
  import { formatFixed, formatInt } from "../../format/numbers";
  import { ampliconText, SCREENS_NOTE, specificityLabel, TM_NOTE, tmText } from "./primerFormat";

  let { pairs, total }: { pairs: any[]; total: number } = $props();

  const bp = (n: number) => `${formatInt(n)} bp`;
  const stem = (screen: { max_stem: number; severity: string }) => `${bp(screen.max_stem)} (${screen.severity})`;
  const kcal = (n: number) => `${formatFixed(n, 2)} kcal/mol`;
</script>

<div class="wrap" role="region" aria-label="Ranked primer pairs, scrollable" tabindex="0">
  <table aria-label="Ranked primer pairs">
    <thead>
      <tr>
        <th scope="col">Rank</th><th scope="col">Score</th><th scope="col">Forward primer</th><th scope="col">Reverse primer</th>
        <th scope="col" class="right">Forward Tm (°C)</th><th scope="col" class="right">Reverse Tm (°C)</th>
        <th scope="col" class="right">ΔTm (°C)</th><th scope="col" class="right">Forward GC (%)</th><th scope="col" class="right">Reverse GC (%)</th>
        <th scope="col" class="right">Product size (bp)</th><th scope="col">Amplicon</th><th scope="col">Screens</th>
      </tr>
    </thead>
    <tbody>
      {#each pairs as item, i}
        {@const pair = item.pair}
        <tr data-testid="pair-row">
          <th scope="row">{i + 1}</th>
          <td>{formatFixed(pair.score, 2)}/100 {pair.category}</td>
          <td class="mono">{pair.forward.sequence}</td>
          <td class="mono">{pair.reverse.sequence}</td>
          <td class="right" data-testid="forward-tm">{tmText(item.forward_thermodynamics.tm_C)}</td>
          <td class="right" data-testid="reverse-tm">{tmText(item.reverse_thermodynamics.tm_C)}</td>
          <td class="right" data-testid="tm-delta">{tmText(item.thermodynamic_tm_delta)}</td>
          <td class="right" data-testid="forward-gc">{formatFixed(pair.forward.gc_percent, 2)}</td>
          <td class="right" data-testid="reverse-gc">{formatFixed(pair.reverse.gc_percent, 2)}</td>
          <td class="right" data-testid="product-size">{formatInt(pair.amplicon_length)}</td>
          <td data-testid="amplicon">{ampliconText(pair)}</td>
          <td class="screens">
            <span>Hairpin: {pair.forward.hairpin.severity} / {pair.reverse.hairpin.severity}</span>
            <span>Self-dimer: {pair.forward.self_dimer.severity} / {pair.reverse.self_dimer.severity}</span>
            <span>Heterodimer: {pair.heterodimer.severity}</span>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
<p class="count">{formatInt(pairs.length)} of {formatInt(total)} pairs shown, best first. Severities are the engine's screens, forward / reverse.</p>
<p class="note">{SCREENS_NOTE}</p>
<p class="note">{TM_NOTE}</p>

<h3>Pair details</h3>
{#each pairs as item, i}
  {@const pair = item.pair}
  <details class="pair" open={i === 0}>
    <summary>Pair {i + 1}: {formatFixed(pair.score, 2)}/100 {pair.category}, amplicon {ampliconText(pair)} ({bp(pair.amplicon_length)})</summary>
    <div class="cols">
      {#each [["Forward", pair.forward, item.forward_thermodynamics, "forward"], ["Reverse", pair.reverse, item.reverse_thermodynamics, "reverse"]] as [title, primer, thermo, key]}
        <dl>
          <dt class="head">{title}</dt><dd></dd>
          <dt>Sequence</dt><dd class="mono">{primer.sequence}</dd>
          <dt>Position</dt><dd data-testid="pair-{i + 1}-{key}-position">{primer.start + 1}–{primer.end}</dd>
          <dt>Length</dt><dd>{bp(primer.length)}</dd>
          <dt>GC</dt><dd>{formatFixed(primer.gc_percent, 2)} %</dd>
          <dt>Tm</dt><dd>{tmText(thermo.tm_C)} °C</dd>
          <dt>ΔH</dt><dd>{formatFixed(thermo.delta_h_kcal_mol, 2)} kcal/mol</dd>
          <dt>ΔS</dt><dd>{formatFixed(thermo.delta_s_cal_mol_k, 2)} cal/(mol·K)</dd>
          <dt>ΔG at 25 °C</dt><dd>{kcal(thermo.delta_g_kcal_mol)}</dd>
          <dt>Effective salt</dt><dd>{formatFixed(thermo.effective_salt_mM, 2)} mM</dd>
          <dt>3′ GC clamp</dt><dd>{bp(primer.gc_clamp)}</dd>
          <dt>Hairpin stem (screen)</dt><dd>{stem(primer.hairpin)}</dd>
          <dt>Self-dimer stem (screen)</dt><dd>{stem(primer.self_dimer)}</dd>
        </dl>
      {/each}
      <dl>
        <dt class="head">Pair</dt><dd></dd>
        <dt>Amplicon</dt><dd>{ampliconText(pair)}</dd>
        <dt>Amplicon length</dt><dd>{bp(pair.amplicon_length)}</dd>
        <dt>ΔTm</dt><dd>{tmText(item.thermodynamic_tm_delta)} °C</dd>
        <dt>Thermodynamic score</dt><dd>{formatFixed(item.thermodynamic_pair_score, 2)}/15</dd>
        <dt>Heterodimer stem (screen)</dt><dd>{stem(pair.heterodimer)}</dd>
        <dt>Specificity screening</dt><dd data-testid="pair-{i + 1}-specificity">{specificityLabel(item, pair)}</dd>
      </dl>
    </div>
  </details>
{/each}

<style>
  .wrap { overflow-x: auto; max-height: 26rem; overflow-y: auto; border: 1px solid var(--line); border-radius: 8px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 4px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; font-weight: normal; vertical-align: top; }
  thead th { position: sticky; top: 0; background: var(--panel2); color: var(--muted); font-weight: 600; }
  tbody th { color: var(--text); }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .screens span { display: block; color: var(--muted); }
  .count { margin: 6px 0 0; font-size: 12px; color: var(--muted); }
  .note { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
  h3 { font-size: 15px; margin: 16px 0 6px; }
  .pair { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 6px 12px; margin-bottom: 8px; }
  summary { cursor: pointer; color: var(--text); }
  summary:focus-visible, .wrap:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .cols { display: flex; flex-wrap: wrap; gap: 8px 28px; margin-top: 8px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; font-size: 13px; }
  dt { color: var(--muted); }
  dt.head { color: var(--text); font-weight: 600; }
  dd { margin: 0; overflow-wrap: anywhere; }
</style>
