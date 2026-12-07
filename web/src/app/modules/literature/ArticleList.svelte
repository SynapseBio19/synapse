<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The merged ranked list (the terminal's `print_results`): one entry per article with the engine's relevance score.
  import { formatInt } from "../../format/numbers";
  import { literature as st, openArticle, PAGE_SIZE, runOf, showMore } from "../../state/literature.svelte";
  import {
    abstractExcerpt, authorsLine, completenessText, futureDate, pyFloat, RANKING_CAUTION, type Article,
  } from "./literatureFormat";

  const run = $derived(runOf(st.view));
  const visible = $derived(st.articles.slice(0, st.shown));
  const total = $derived(run?.articles.total ?? 0);
  let loadingMore = $state(false);

  const missing = (article: Article): string[] => article.metadata?.missing_core_metadata ?? [];
  const completeness = (article: Article): number | null => article.metadata?.metadata_completeness ?? null;
  const or = (value: string | null | undefined) => value || "Not available";

  async function more() {
    loadingMore = true;
    try {
      await showMore();
    } finally {
      loadingMore = false;
    }
  }
</script>

<p class="caution" data-testid="ranking-caution">{RANKING_CAUTION}</p>
{#if total === 0}
  <p class="muted">No articles were retrieved.</p>
{:else}
  <ol class="articles" aria-label="Ranked articles">
    {#each visible as article, index (index)}
      <li class="article">
        <h3>
          <span class="number">{index + 1}.</span> {article.title}{#if futureDate(article) && st.info} <span class="flag">{st.info.labels.future_publication_date}</span>{/if}
        </h3>
        <p>
          Relevance: {article.relevance_score !== null ? pyFloat(article.relevance_score) : "N/A"} / 100{#if st.info}{" "}({st.info.labels.relevance}){/if}
        </p>
        {#if completeness(article) !== null}
          <p>Metadata completeness: {completenessText(completeness(article)!)} {#if st.info}({st.info.labels.completeness}){/if}</p>
        {/if}
        {#if missing(article).length > 0}<p>Missing metadata: {missing(article).join(", ")}</p>{/if}
        <p>Authors: {authorsLine(article.authors)}</p>
        <p>
          Journal: {or(article.journal)} | Date: {or(article.publication_date)}{#if futureDate(article) && st.info} {st.info.labels.future_date}{/if}
        </p>
        <p>DOI: {or(article.doi)} | PMID: {or(article.pmid)}</p>
        <p>Abstract: {abstractExcerpt(article.abstract)}</p>
        <p class="url">URL: {article.source_urls.length > 0 ? article.source_urls[0] : "Not available"}</p>
        {#if article.publication_types.length > 0}<p>Publication type: {article.publication_types.slice(0, 3).join(", ")}</p>{/if}
        <p>Sources: {Object.keys(article.source_ids).join(", ") || "Unknown"}</p>
        <button type="button" class="btn" aria-label={`Article detail ${index + 1}`} onclick={() => void openArticle(index)}>
          Article detail
        </button>
      </li>
    {/each}
  </ol>
  <p class="count" data-testid="article-count">{formatInt(visible.length)} of {formatInt(total)} shown</p>
  {#if visible.length < total}
    <button type="button" class="btn" disabled={loadingMore} onclick={() => void more()}>
      Show {formatInt(Math.min(PAGE_SIZE, total - visible.length))} more
    </button>
  {/if}
{/if}

<style>
  .caution { margin: 0 0 10px; font-size: 13px; color: var(--muted); }
  .muted { color: var(--muted); margin: 0; }
  .articles { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .article { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; font-size: 13px; }
  .article h3 { font-size: 15px; margin: 0 0 6px; }
  .article p { margin: 0 0 3px; color: var(--muted); overflow-wrap: anywhere; }
  .number { color: var(--muted); }
  .flag { color: var(--yellow); font-weight: 600; }
  .count { margin: 0 0 8px; font-size: 13px; color: var(--muted); }
  .btn { margin-top: 6px; background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 12px; font: inherit; cursor: pointer; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
