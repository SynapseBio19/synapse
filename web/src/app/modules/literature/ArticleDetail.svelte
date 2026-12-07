<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // One article in full (the terminal's `print_article_detail`), as the engine's record.
  import Notice from "../../components/Notice.svelte";
  import { literature as st } from "../../state/literature.svelte";
  import {
    completenessText, componentText, futureDate, openAccessText, pyFloat, type Article,
  } from "./literatureFormat";

  let { article, number, onBack }: { article: Article; number: number; onBack: () => void } = $props();
  const or = (value: string | null | undefined) => value || "Not available";
  const completeness = $derived<number | null>(article.metadata?.metadata_completeness ?? null);
  const missing = $derived<string[]>(article.metadata?.missing_core_metadata ?? []);
  const dateNote = $derived<string | null>(article.metadata?.date_validation_note || null);
  const flagged = $derived(futureDate(article));
</script>

<button type="button" class="btn" onclick={onBack}>Back to results</button>
<h2 class="title">Literature article detail {number}</h2>
<dl class="facts" data-testid="article-facts">
  <dt>Title</dt><dd>{article.title}</dd>
  <dt>Authors</dt><dd>{article.authors.join(", ") || "Not available"}</dd>
  <dt>Journal</dt><dd>{or(article.journal)}</dd>
  <dt>Publication date</dt><dd>{or(article.publication_date)}{flagged && st.info ? ` ${st.info.labels.future_date}` : ""}</dd>
  <dt>DOI</dt><dd>{or(article.doi)}</dd>
  <dt>PMID</dt><dd>{or(article.pmid)} | PMCID: {or(article.pmcid)}</dd>
  <dt>Open access</dt><dd>{openAccessText(article.is_open_access)}</dd>
  <dt>Citation count</dt><dd>{article.citation_count !== null ? article.citation_count : "Not available"}</dd>
  <dt>Relevance</dt><dd>{article.relevance_score !== null ? pyFloat(article.relevance_score) : "Not scored"} / 100{st.info ? ` (${st.info.labels.relevance})` : ""}</dd>
  {#if completeness !== null}<dt>Metadata completeness</dt><dd>{completenessText(completeness)}{st.info ? ` (${st.info.labels.completeness})` : ""}</dd>{/if}
  {#if missing.length > 0}<dt>Missing core metadata</dt><dd>{missing.join(", ")}</dd>{/if}
  <dt>Publication type(s)</dt><dd>{article.publication_types.join(", ") || "Not available from retrieved metadata"}</dd>
  <dt>Sources</dt><dd>{Object.keys(article.source_ids).join(", ") || "Not available"}</dd>
</dl>
{#if dateNote}<Notice level="warning" text={`Date validation: ${dateNote}`} />{/if}
<h3>Matched terms/components</h3>
<dl class="facts" data-testid="article-components">
  {#each Object.entries(article.relevance_components) as [key, value] (key)}
    <dt>{key}</dt><dd>{componentText(value)}</dd>
  {/each}
</dl>
<h3>Links</h3>
<ul class="links">
  {#each article.source_urls as url}<li>{url}</li>{:else}<li>Not available</li>{/each}
</ul>
<h3>Abstract</h3>
<p class="text">{article.abstract || "Abstract not available from the retrieved sources."}</p>
<h3>Keywords / subject terms</h3>
<p class="text">{article.keywords.join(", ") || "Not available"}</p>
{#if st.info}<Notice level="note" text={st.info.labels.article_limitation} />{/if}

<style>
  .title { font-size: 16px; margin: 10px 0 8px; }
  h3 { font-size: 14px; margin: 14px 0 6px; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; font-size: 13px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; overflow-wrap: anywhere; }
  .links { margin: 0; padding-left: 18px; font-size: 13px; overflow-wrap: anywhere; }
  .text { margin: 0 0 14px; font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 12px; font: inherit; cursor: pointer; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
