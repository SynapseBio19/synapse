<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "Result Summary": the query and search facts, then the ranked hits with identity, query coverage,
  // E-value (the engine's three significant figures), bit score and the evidence label.
  import KpiCard from "../../components/KpiCard.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatInt, pyFixed } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import { percent, type EvidenceItem, type RankedHit } from "./blastFormat";

  let {
    result, hits, total, evidence, texts, onOpen,
  }: {
    result: ResultView;
    hits: RankedHit[];
    total: number;
    evidence: EvidenceItem[];
    texts: Record<string, string>;
    onOpen: (rank: number) => void;
  } = $props();

  const data = $derived(result.data as {
    metadata: { rid: string; program: string; database: string; warnings: string[] };
    query: { name: string; sequence_type: string };
    summary: { hit_count: number; significant_hit_count: number };
    interpretation_notes?: string[];
  });
  const length = $derived((result.data as { metadata: { query_length: number } }).metadata.query_length);
</script>

<div class="kpis" data-testid="blast-kpis">
  <KpiCard label="Request ID" value={data.metadata.rid} />
  <KpiCard label="Query" value={data.query.name} />
  <KpiCard label="Type" value={data.query.sequence_type} />
  <KpiCard label="Length" value={formatInt(length)} />
  <KpiCard label="Program" value={data.metadata.program} />
  <KpiCard label="Database" value={data.metadata.database} />
  <KpiCard label="Hits" value={formatInt(data.summary.hit_count)} />
  <KpiCard label="Significant hits" value={formatInt(data.summary.significant_hit_count)} />
</div>
{#each data.metadata.warnings as warning}<Notice level="warning" text={warning} />{/each}
{#if total === 0}
  <Notice level="note" text={texts.no_hits ?? ""} />
{:else}
  <table class="hits" aria-label="Ranked hits">
    <thead>
      <tr>
        <th scope="col">Rank</th><th scope="col">Accession</th><th scope="col">Identity</th><th scope="col">Coverage</th>
        <th scope="col">E-value</th><th scope="col">Bit score</th><th scope="col">Evidence</th><th scope="col"><span class="sr">Detail</span></th>
      </tr>
    </thead>
    <tbody>
      {#each hits as hit, index (index)}
        <tr data-testid="blast-hit-row">
          <th scope="row">{index + 1}</th>
          <td>{hit.accession || hit.hit_id}</td>
          <td>{percent(hit.best_identity_percent)}</td>
          <td>{percent(hit.best_coverage_percent)}</td>
          <td data-testid="blast-evalue">{hit.best_evalue_text}</td>
          <td>{pyFixed(hit.best_bit_score, 2)}</td>
          <td>{evidence[index]?.evidence_band ?? ""}</td>
          <td><button type="button" class="btn" aria-label={`Hit detail ${index + 1}`} onclick={() => onOpen(index + 1)}>Detail</button></td>
        </tr>
      {/each}
    </tbody>
  </table>
  <p class="count" data-testid="blast-hit-count">{hits.length} of {total} shown</p>
{/if}

<style>
  .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 10px; }
  .hits { border-collapse: collapse; font-size: 13px; width: 100%; }
  .hits th, .hits td { text-align: left; padding: 4px 12px 4px 0; font-weight: normal; border-bottom: 1px solid var(--line); }
  .hits thead th { color: var(--muted); }
  .count { font-size: 12px; color: var(--muted); margin: 6px 0 0; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 2px 10px; font: inherit; cursor: pointer; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
