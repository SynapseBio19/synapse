<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "Compare BLAST Runs": the run before the current one against it (`compare_blast_runs`). With one
  // run only, the engine's sentence says a second run is required.
  import Notice from "../../components/Notice.svelte";
    import { session } from "../../state/session.svelte";
  import { numberText, type CompareData } from "./blastFormat";

  let { resultId, texts }: { resultId: string; texts: Record<string, string> } = $props();
  let comparison = $state.raw<CompareData | null>(null);
  let error = $state("");
  let token = 0;

  $effect(() => {
    const id = resultId;
    const mine = ++token;
    error = "";
    session.rawCall<CompareData>("blast_compare", { result_id: id }).then(
      (reply) => { if (mine === token) comparison = reply; },
      (failure) => { if (mine === token) { comparison = null; error = failure instanceof Error ? failure.message : String(failure); } },
    );
  });
</script>

{#if error}<Notice level="error" text={error} />{/if}
{#if comparison && !comparison.available}
  <Notice level="note" text={texts.compare_needs_second_run ?? ""} />
{:else if comparison}
  <dl class="facts" data-testid="blast-compare">
    <dt>Query A</dt><dd>{comparison.query_a}</dd>
    <dt>Query B</dt><dd>{comparison.query_b}</dd>
    <dt>Common hits</dt><dd>{comparison.common_accessions.length}</dd>
    <dt>Unique to A</dt><dd>{comparison.unique_to_a.length}</dd>
    <dt>Unique to B</dt><dd>{comparison.unique_to_b.length}</dd>
  </dl>
  {#if comparison.common_accessions.length > 0}
    <table class="diff" aria-label="Common hits">
      <thead><tr><th scope="col">Accession</th><th scope="col">Identity difference (A minus B, percentage points)</th><th scope="col">Coverage difference (A minus B, percentage points)</th></tr></thead>
      <tbody>
        {#each comparison.common_accessions as accession (accession)}
          <tr>
            <th scope="row">{accession}</th>
            <td>{accession in comparison.identity_differences ? numberText(comparison.identity_differences[accession], 4) : ""}</td>
            <td>{accession in comparison.coverage_differences ? numberText(comparison.coverage_differences[accession], 4) : ""}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/if}

<style>
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0 0 10px; font-size: 13px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .diff { border-collapse: collapse; font-size: 13px; }
  .diff th, .diff td { text-align: left; padding: 3px 18px 3px 0; font-weight: normal; }
  .diff thead th { color: var(--muted); border-bottom: 1px solid var(--line); }
</style>
