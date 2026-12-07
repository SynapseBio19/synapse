<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "Evidence Profile": for each hit the evidence score, its band and the engine's notes.
  import { pyFixed } from "../../format/numbers";
  import { EVALUE_HELP, type EvidenceItem } from "./blastFormat";

  let { items, total }: { items: EvidenceItem[]; total: number } = $props();
</script>

{#if total === 0}
  <p class="muted">No BLAST hits available.</p>
{:else}
  <p class="help">{EVALUE_HELP}</p>
  <ol class="profile" aria-label="Evidence profile" data-testid="blast-evidence">
    {#each items as item, index (index)}
      <li>
        <div class="head">{item.accession || item.hit_id}: {pyFixed(item.evidence_score, 2)}/100 | {item.evidence_band}</div>
        <div class="facts">E-value {item.evalue_text} | identity {pyFixed(item.identity_percent, 2)}% | coverage {pyFixed(item.query_coverage_percent, 2)}%</div>
        {#if item.notes.length > 0}
          <ul>{#each item.notes as note}<li>{note}</li>{/each}</ul>
        {/if}
      </li>
    {/each}
  </ol>
  <p class="count">{items.length} of {total} shown</p>
{/if}

<style>
  .muted { color: var(--muted); margin: 0; }
  .help { font-size: 12px; color: var(--muted); margin: 0 0 8px; max-width: 60rem; }
  .profile { margin: 0; padding-left: 22px; font-size: 13px; display: flex; flex-direction: column; gap: 8px; }
  .head { font-weight: 600; }
  .facts { color: var(--muted); font-size: 12px; }
  ul { margin: 2px 0 0; padding-left: 18px; }
  .count { font-size: 12px; color: var(--muted); margin: 6px 0 0; }
</style>
