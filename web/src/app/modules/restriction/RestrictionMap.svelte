<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Restriction Map": the sites of the analysis drawn on the molecule (linear, or circular for a circular record)
  // and listed as the terminal lists them: enzyme, site, cut top/bottom, cut type, overhang. Positions are the
  // engine's 1-based values.
  import type { ResultView } from "../../state/session.svelte";
  import PagedTable from "../rna/PagedTable.svelte";
  import CutMap from "./CutMap.svelte";
  import { num } from "./restrictionFormat";
  import { restrictionState } from "./restrictionState.svelte";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as any);
  const map = $derived(data.restriction_map as { total: number; first: any[] });
  const circular = $derived(data.topology === "circular");
  const shape = $derived(circular ? restrictionState.mapShape : "linear");

  const columns = [
    { label: "Enzyme", cell: (s: any) => s.enzyme },
    { label: "Site", cell: (s: any) => num(s.site_position), align: "right" as const },
    { label: "Cut top / bottom", cell: (s: any) => `${num(s.top_cut)} / ${num(s.bottom_cut)}`, align: "right" as const },
    { label: "Cut type", cell: (s: any) => s.cut_type },
    { label: "Overhang", cell: (s: any) => s.overhang_sequence || "-", mono: true },
  ];
</script>

{#if circular}
  <div class="shape" role="radiogroup" aria-label="Map shape">
    <label><input type="radio" name="map-shape" value="circular" bind:group={restrictionState.mapShape} /> <span>Circular map</span></label>
    <label><input type="radio" name="map-shape" value="linear" bind:group={restrictionState.mapShape} /> <span>Linear map</span></label>
  </div>
{/if}

{#if map.total > 0}
  <CutMap sites={map.first} length={data.sequence_length} {shape} />
  {#if map.total > map.first.length}
    <p class="muted">The map draws the {num(map.first.length)} sites listed below; "Show more" adds more sites to the table, not to the drawing.</p>
  {/if}
{/if}

<PagedTable
  label="Restriction map" resultId={view.result_id} field="restriction_map" total={map.total} first={map.first}
  {columns} empty="No restriction sites detected."
/>

<style>
  .shape { display: flex; gap: 16px; margin: 0 0 10px; }
  .shape label { display: inline-flex; gap: 6px; align-items: center; }
  .shape input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .muted { color: var(--muted); font-size: 13px; }
  p { margin: 0 0 8px; }
</style>
