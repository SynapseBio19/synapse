<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The Literature module: the terminal's "Literature search" menu. The search runs in the network worker after the
  // user confirms what is sent where; the ranked list, the article detail and the exports are the engine's.
  import { untrack } from "svelte";
  import KpiCard from "../../components/KpiCard.svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import {
    cancelSearch, closeArticle, exportSearch, literature as st, loadInfo, loadSuggestion, runOf,
  } from "../../state/literature.svelte";
  import { session } from "../../state/session.svelte";
  import ArticleDetail from "./ArticleDetail.svelte";
  import ArticleList from "./ArticleList.svelte";
  import LiteratureForm from "./LiteratureForm.svelte";
  import { EXPORTS, LITERATURE_TABS, type LiteratureTab } from "./literatureFormat";
  import SourcesInfo from "./SourcesInfo.svelte";

  const uid = $props.id();
  const run = $derived(runOf(st.view));
  const view = $derived(st.view);

  $effect(() => {
    untrack(() => void loadInfo());
  });

  // The suggestion follows the selected record and ORF until the user writes a query of their own.
  $effect(() => {
    void session.selected?.sha256;
    void session.selectedOrf?.key;
    untrack(() => void loadSuggestion());
  });

  const statusRows = $derived(run ? Object.entries(run.source_status) : []);
  const detailNumber = $derived(st.detail ? st.detail.index + 1 : 0);
</script>

<h1 class="module">Literature search</h1>

{#if st.status === "running"}
  <div class="job" role="status" data-testid="literature-job">
    <span>Searching the selected sources. A source may fail independently…</span>
    <progress aria-label="Search progress"></progress>
    <button type="button" class="btn" onclick={() => void cancelSearch()}>Cancel</button>
  </div>
{:else if st.status === "cancelled"}
  <Notice level="note" text="Cancelled. Run the analysis again when you are ready." />
{/if}

<ModuleFrame
  tabs={LITERATURE_TABS} open={LITERATURE_TABS.map((t) => t.id)} current={st.tab}
  onTab={(id) => (st.tab = id as LiteratureTab)} status={st.status === "done" ? "done" : "idle"} view={st.view} onRunAgain={() => undefined}
>
  {#snippet body(id)}
    {#if id === "search"}
      <LiteratureForm />
    {:else if id === "results"}
      {#if st.status === "running"}
        <p class="muted">The search is running.</p>
      {:else if view && run}
        {#if st.detail}
          <ArticleDetail article={st.detail.article} number={detailNumber} onBack={closeArticle} />
        {:else}
          <div class="kpis" data-testid="literature-kpis">
            <KpiCard label="Unique articles" value={formatInt(run.total_results_after_deduplication)} />
            <KpiCard label="Retrieved before deduplication" value={formatInt(run.total_results_before_deduplication)} />
            <KpiCard label="Query" value={run.query.query} />
          </div>
          <p class="sources">Sources: {run.query.sources.join(", ")}</p>
          {#if statusRows.length > 0}
            <table class="status" aria-label="Source status">
              <thead><tr><th scope="col">Source</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {#each statusRows as [source, text] (source)}
                  <tr><th scope="row">{source}</th><td>{text}</td></tr>
                {/each}
              </tbody>
            </table>
          {/if}
          {#each run.warnings as warning}<Notice level="warning" text={warning} />{/each}
          {#each run.errors as error}<Notice level="warning" text={error} />{/each}
          <div class="exports" role="group" aria-label="Export the search">
            <span>Export:</span>
            {#each EXPORTS as format (format.fmt)}
              <button type="button" class="btn" disabled={st.exporting !== null} onclick={() => void exportSearch(format.fmt)}>
                {format.label}
              </button>
            {/each}
          </div>
          {#if st.error}<Notice level="error" text={st.error} />{/if}
          <ArticleList />
        {/if}
      {:else}
        <p class="muted">No search yet. Start one under New Literature Search; nothing is sent until you confirm it.</p>
      {/if}
    {:else}
      <SourcesInfo />
    {/if}
  {/snippet}
</ModuleFrame>

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0; }
  .job { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; font-size: 13px; color: var(--muted); }
  progress { width: 140px; height: 6px; accent-color: var(--cyan); }
  .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 10px; }
  .sources { margin: 0 0 8px; font-size: 13px; color: var(--muted); }
  .status { border-collapse: collapse; margin: 0 0 12px; font-size: 13px; }
  .status th, .status td { text-align: left; padding: 3px 14px 3px 0; font-weight: normal; }
  .status thead th { color: var(--muted); border-bottom: 1px solid var(--line); }
  .exports { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; font-size: 13px; color: var(--muted); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 12px; font: inherit; cursor: pointer; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
