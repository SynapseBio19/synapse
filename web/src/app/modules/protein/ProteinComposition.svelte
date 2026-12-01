<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Amino Acid Composition": the terminal's table (_print_amino_acid_composition), ordered by count, then code.
  // Counts and percentages are the engine's; names and classes are the engine's amino-acid table.
  import { formatInt, formatPercent } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import ProteinApplicability from "./ProteinApplicability.svelte";
  import ProteinFields from "./ProteinFields.svelte";
  import { compositionRows, sortedComposition, type ProteinData, type Row } from "./proteinFormat";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as unknown as ProteinData);
  const rows = $derived(sortedComposition(data.composition.counts));
  const abundant = $derived(data.interpretation.most_abundant);
  const abundantRows = $derived<Row[]>(
    abundant
      ? [
          ["Most abundant residue", `${abundant.residue} (${data.amino_acids[abundant.residue].name})`],
          ["Occurrences", `${formatInt(abundant.count)} / ${formatInt(data.composition.resolved_length)}`],
          ["Relative abundance", formatPercent(data.percentages[abundant.residue])],
        ]
      : [],
  );
</script>

<section class="block">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="wrap" role="region" aria-label="Amino acid composition, scrollable" tabindex="0">
    <table aria-label="Amino acid composition">
      <thead>
        <tr>
          <th scope="col">AA</th><th scope="col">3L</th><th scope="col">Name</th><th scope="col">Type</th>
          <th scope="col" class="right">Count</th><th scope="col" class="right">Percent</th>
        </tr>
      </thead>
      <tbody>
        {#each rows as [code, count] (code)}
          {@const info = data.amino_acids[code]}
          <tr>
            <td class="mono">{code}</td><td>{info.three_letter}</td><td>{info.name}</td><td>{info.type}</td>
            <td class="right">{formatInt(count)}</td><td class="right">{formatPercent(data.percentages[code])}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>
<ProteinFields
  rows={[
    ["Resolved residues", formatInt(data.composition.resolved_length)],
    ["Unresolved residues", formatInt(data.composition.ambiguous_count)],
  ]}
/>
<ProteinFields title="Composition groups" rows={compositionRows(data)} />
{#if abundant}<ProteinFields rows={abundantRows} />{/if}
<ProteinApplicability {data} />

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  .wrap { overflow-x: auto; max-height: 30rem; overflow-y: auto; border: 1px solid var(--line); border-radius: 8px; }
  .wrap:focus-visible { outline: 2px solid var(--cyan); }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 4px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  thead th { position: sticky; top: 0; background: var(--panel2); color: var(--muted); font-weight: 600; }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
</style>
