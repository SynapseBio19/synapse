<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Translation & Codon Analysis": the three forward frames (print_rna_translation_report) and the codon usage.
  import { formatFixed, formatInt, formatPercent } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import RnaFields from "./RnaFields.svelte";
  import type { RnaData } from "./rnaFormat";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as unknown as RnaData);
  const frames = $derived(data.translation_frames.frames);
  const best = $derived(data.translation_frames.best_frame);
  const usage = $derived(data.codon_usage);
  const counts = $derived(Object.entries(usage.codon_counts).sort(([a], [b]) => (a < b ? -1 : 1)));
</script>

{#each frames as frame (frame.frame)}
  <RnaFields
    title={`Frame +${frame.frame}`}
    rows={[
      ["Codons", formatInt(frame.codon_count)],
      ["Protein length", `${formatInt(frame.protein_length)} aa`],
      ["Stop detected", frame.complete ? "YES" : "NO"],
      ["Stop position", frame.stop_position ? formatInt(frame.stop_position) : "-"],
      ["Protein preview", frame.protein.first.slice(0, 60) || "-"],
    ]}
  />
{/each}
{#if best}
  <p class="best">Longest/complete frame by heuristic: +{best.frame}</p>
{/if}
<p class="muted">Interpretation: frame comparison is sequence-based and does not establish biological translation.</p>

<RnaFields
  title={`Codon usage (genetic code ${data.genetic_code})`}
  rows={[
    ["Resolved codons", formatInt(usage.total_codons)],
    ["Unique codons", formatInt(usage.unique_codons)],
    ["Codon diversity", formatFixed(data.codon_diversity, 3)],
    ["GC3 content", usage.gc3_content === null ? "Not available" : formatPercent(usage.gc3_content)],
  ]}
  note="Codon statistics are frame-dependent (reading frame 0) and should only be interpreted as coding information when the RNA represents a CDS."
/>
{#if counts.length > 0}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="wrap" role="region" aria-label="Codon counts, scrollable" tabindex="0">
    <table aria-label="Codon counts">
      <thead><tr><th scope="col">Codon</th><th scope="col" class="right">Count</th></tr></thead>
      <tbody>
        {#each counts as [codon, count]}
          <tr><td class="mono">{codon}</td><td class="right">{formatInt(count)}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
{/if}

<style>
  .best { margin: 0 0 8px; font-weight: 600; }
  .muted { margin: 0 0 14px; color: var(--muted); font-size: 13px; }
  .wrap { overflow: auto; max-height: 20rem; border: 1px solid var(--line); border-radius: 8px; max-width: 22rem; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 3px 10px; border-bottom: 1px solid var(--line); }
  thead th { position: sticky; top: 0; background: var(--panel2); color: var(--muted); }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .wrap:focus-visible { outline: 2px solid var(--cyan); }
</style>
