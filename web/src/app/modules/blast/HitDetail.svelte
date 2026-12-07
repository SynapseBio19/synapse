<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "Hit Detail & Alignment": the hit's facts, every HSP and its alignment (the engine's
  // `alignment_text`), the evidence and where the taxonomy label came from.
  import Notice from "../../components/Notice.svelte";
  import { formatInt, pyFixed } from "../../format/numbers";
  import { session } from "../../state/session.svelte";
  import { hspLine, type HitDetailData } from "./blastFormat";

  let { resultId, count, rank, onRank }: { resultId: string; count: number; rank: number; onRank: (rank: number) => void } = $props();
  const uid = $props.id();
  let detail = $state.raw<HitDetailData | null>(null);
  let error = $state("");
  let token = 0;

  $effect(() => {
    const id = resultId;
    const wanted = rank;
    if (count === 0) return;
    const mine = ++token;
    error = "";
    session.rawCall<HitDetailData>("blast_hit", { result_id: id, rank: wanted }).then(
      (reply) => { if (mine === token) detail = reply; },
      (failure) => { if (mine === token) { detail = null; error = failure instanceof Error ? failure.message : String(failure); } },
    );
  });
</script>

{#if count === 0}
  <p class="muted">No BLAST hits available.</p>
{:else}
  <div class="pick">
    <label for="{uid}-rank">Hit number</label>
    <select id="{uid}-rank" value={String(rank)} onchange={(event) => onRank(Number(event.currentTarget.value))}>
      {#each Array.from({ length: count }, (_, i) => i + 1) as number (number)}<option value={String(number)}>{number}</option>{/each}
    </select>
  </div>
  {#if error}<Notice level="error" text={error} />{/if}
  {#if detail}
    <h2 class="title">BLAST hit detail {detail.rank}</h2>
    <dl class="facts" data-testid="blast-hit-facts">
      <dt>Accession</dt><dd>{detail.hit.accession}</dd>
      <dt>Hit ID</dt><dd>{detail.hit.hit_id}</dd>
      <dt>Definition</dt><dd>{detail.hit.definition}</dd>
      <dt>Subject length</dt><dd>{formatInt(detail.hit.length)}</dd>
      <dt>HSPs</dt><dd>{detail.hit.hsps.length}</dd>
      <dt>Taxonomy label</dt><dd>{detail.taxonomy_source}</dd>
      <dt>Evidence</dt><dd>{pyFixed(detail.evidence.evidence_score, 2)}/100 | {detail.evidence.evidence_band}</dd>
    </dl>
    <ul class="hsps" aria-label="High-scoring segment pairs">
      {#each detail.hit.hsps as hsp (hsp.number)}<li>{hspLine(hsp)}</li>{/each}
    </ul>
    {#each detail.alignments as alignment (alignment.number)}
      <h3>Alignment of HSP {alignment.number}{alignment.number === detail.best_hsp_number ? " (best)" : ""}</h3>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <pre class="alignment" role="region" tabindex="0" aria-label={`Alignment of HSP ${alignment.number}`}>{alignment.text}</pre>
    {/each}
  {/if}
{/if}

<style>
  .muted { color: var(--muted); margin: 0; }
  .pick { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-size: 13px; color: var(--muted); }
  select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 4px 8px; font: inherit; }
  select:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .title { font-size: 16px; margin: 8px 0; }
  h3 { font-size: 14px; margin: 12px 0 4px; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0 0 8px; font-size: 13px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .hsps { margin: 0; padding-left: 18px; font-size: 13px; }
  .alignment { margin: 0; padding: 8px 10px; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; font-size: 12px; overflow-x: auto; }
  .alignment:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
