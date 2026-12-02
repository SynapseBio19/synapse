<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "Pipeline status" (ui/report.py print_pipeline_status) from PipelineContext.status_report().
  import { formatInt } from "../../format/numbers";
  import type { PipelineStatus } from "../../state/session.svelte";

  let { status }: { status: PipelineStatus } = $props();

  const fields = $derived.by(() => {
    const rows: [string, string][] = [
      ["Header", status.header || "-"],
      ["Length", `${formatInt(status.length)} bp`],
      ["Topology", status.topology],
    ];
    if (status.sequence_sha256) rows.push(["SHA-256", `${status.sequence_sha256.slice(0, 16)}...`]);
    if (status.source_path) rows.push(["Source file", status.source_path]);
    if (status.selected_orf_rank !== null) rows.push(["Selected ORF", `#${status.selected_orf_rank}`]);
    if (status.rna_source) rows.push(["RNA Source", status.rna_source]);
    if (status.protein_source) rows.push(["Protein Source", status.protein_source]);
    return rows;
  });
</script>

<section aria-labelledby="status-sequence">
  <h2 id="status-sequence">Current Sequence</h2>
  <dl class="facts" data-testid="status-sequence">
    {#each fields as [label, value]}
      <dt>{label}</dt><dd>{value}</dd>
    {/each}
  </dl>
</section>

<section aria-labelledby="status-analyses">
  <h2 id="status-analyses">Analysis Status</h2>
  <table data-testid="status-analyses" aria-labelledby="status-analyses">
    <thead><tr><th scope="col">Analysis</th><th scope="col">Status</th></tr></thead>
    <tbody>
      {#each status.analyses as entry (entry.key)}
        <tr data-key={entry.key}>
          <th scope="row">{entry.label}</th>
          <td class:run={entry.stored > 0}>{entry.stored > 0 ? `COMPLETED (${formatInt(entry.stored)} stored)` : "NOT RUN"}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  section { margin-bottom: 18px; max-width: 46rem; }
  h2 { font-size: 15px; margin: 0 0 8px; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; font-size: 13px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  table { border-collapse: collapse; font-size: 13px; width: 100%; }
  th, td { text-align: left; padding: 5px 16px 5px 0; border-bottom: 1px solid var(--line); font-weight: normal; }
  thead th { color: var(--muted); }
  td { color: var(--muted); }
  td.run { color: var(--green); }
</style>
