<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Variant Statistics" (terminal choice 5): the terminal's 17 fields with its formats ("." for a missing value, QUAL
  // with 2 decimals, AF with 5, the Ti/Tv ratio with 3 or "inf"). The values are `calculate_variant_statistics`.
  import Notice from "../../components/Notice.svelte";
  import { variants } from "../../state/variants.svelte";
  import ProteinFields from "../protein/ProteinFields.svelte";
  import { statisticsRows } from "./variantFormat";

  const busy = $derived(variants.status === "running");
  const statistics = $derived(variants.statistics);
</script>

{#if variants.count === 0}
  <Notice level="note" text="No variants loaded." />
{:else}
  <button type="button" class="btn primary" disabled={busy} onclick={() => void variants.loadStatistics()}>Show statistics</button>
  {#if statistics}
    <ProteinFields title="Variant statistics" rows={statisticsRows(statistics)} />
  {:else}
    <p class="muted">Nothing is calculated until you choose Show statistics.</p>
  {/if}
{/if}

<style>
  .muted { color: var(--muted); margin: 10px 0 0; font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; margin-bottom: 12px; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
