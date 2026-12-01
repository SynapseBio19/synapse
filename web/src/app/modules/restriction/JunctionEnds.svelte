<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // End compatibility of a cloning strategy (design 7.4): for each junction, the vector and the insert end with the
  // enzyme, the 1-based position of its site and the overhang, the engine's status and its mechanism text. Every
  // value is the engine's own; nothing is derived here.
  import { num } from "./restrictionFormat";

  let { junctions }: { junctions: { left: any; right: any } } = $props();
  const end = (enzyme: string, position: number, overhang: string) =>
    `${enzyme} at ${num(position)} (overhang ${overhang || "-"})`;
  const rows = $derived([["Left", junctions.left], ["Right", junctions.right]] as [string, any][]);
</script>

<table class="ends" aria-label="Junction ends">
  <thead>
    <tr><th scope="col">Junction</th><th scope="col">Vector end</th><th scope="col">Insert end</th><th scope="col">Status</th><th scope="col">Mechanism</th></tr>
  </thead>
  <tbody>
    {#each rows as [side, j] (side)}
      <tr>
        <th scope="row">{side}</th>
        <td>{end(j.vector_enzyme, j.vector_position, j.vector_overhang)}</td>
        <td>{end(j.insert_enzyme, j.insert_position, j.insert_overhang)}</td>
        <td>{j.status}</td>
        <td>{j.mechanism}</td>
      </tr>
    {/each}
  </tbody>
</table>

<style>
  .ends { border-collapse: collapse; width: 100%; font-size: 13px; margin: 6px 0; }
  th, td { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  thead th { color: var(--muted); font-weight: 600; }
  tbody th { font-weight: 600; }
</style>
