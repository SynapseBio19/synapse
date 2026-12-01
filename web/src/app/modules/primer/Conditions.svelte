<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The reaction conditions of the terminal's primer dialogs: salt and primer concentrations (the engine's defaults
  // until changed) and, for the two design tabs, the Tm model of the terminal's menu. A single primer shows every Tm.
  import type { PrimerDefaults } from "../../state/session.svelte";
  import { primerState as st } from "./primerState.svelte";

  let { defaults, tm, oninput }: { defaults: PrimerDefaults | null; tm: boolean; oninput?: () => void } = $props();
  const uid = $props.id();

  // The names of the engine's Tm models as the terminal's menu words them.
  const MODEL_NAMES: Record<string, string> = { nearest_neighbor: "Nearest-neighbor", wallace: "Wallace", salt_adjusted: "Salt-adjusted" };
</script>

<fieldset class="conditions">
  <legend>Thermodynamic conditions</legend>
  {#if tm}
    <div class="field">
      <label for="{uid}-tm">Tm model</label>
      <select id="{uid}-tm" bind:value={st.tmMethod} onchange={oninput}>
        {#each defaults?.tm_methods ?? [] as method (method)}
          <option value={method}>{MODEL_NAMES[method] ?? method}</option>
        {/each}
      </select>
    </div>
  {/if}
  <div class="field">
    <label for="{uid}-na">Na+ / salt (mM)</label>
    <input id="{uid}-na" type="text" inputmode="decimal" autocomplete="off" bind:value={st.sodium} {oninput} />
  </div>
  <div class="field">
    <label for="{uid}-mg">Mg2+ (mM)</label>
    <input id="{uid}-mg" type="text" inputmode="decimal" autocomplete="off" bind:value={st.magnesium} {oninput} />
  </div>
  <div class="field">
    <label for="{uid}-dntp">dNTPs (mM)</label>
    <input id="{uid}-dntp" type="text" inputmode="decimal" autocomplete="off" bind:value={st.dntp} {oninput} />
  </div>
  <div class="field">
    <label for="{uid}-primer">Primer concentration (nM)</label>
    <input id="{uid}-primer" type="text" inputmode="decimal" autocomplete="off" bind:value={st.primerNM} {oninput} />
  </div>
</fieldset>

<style>
  .conditions { border: 1px solid var(--line); border-radius: 8px; margin: 0; padding: 6px 10px 8px; display: flex; flex-wrap: wrap; gap: 8px 14px; flex: 1 1 100%; }
  .conditions legend { padding: 0 4px; font-size: 12px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field input { width: 8rem; }
  .field select, .field input { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; }
  select:focus-visible, input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
