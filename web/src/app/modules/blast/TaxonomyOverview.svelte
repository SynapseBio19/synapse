<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "Taxonomic Overview" (`taxonomy_overview`); its notes are the engine's phrases.
  import Notice from "../../components/Notice.svelte";
  import { session } from "../../state/session.svelte";
  import type { TaxonomyData } from "./blastFormat";

  let { resultId, texts }: { resultId: string; texts: Record<string, string> } = $props();
  let overview = $state.raw<TaxonomyData | null>(null);
  let error = $state("");
  let token = 0;

  $effect(() => {
    const id = resultId;
    const mine = ++token;
    error = "";
    session.rawCall<TaxonomyData>("blast_taxonomy", { result_id: id }).then(
      (reply) => { if (mine === token) overview = reply; },
      (failure) => { if (mine === token) { overview = null; error = failure instanceof Error ? failure.message : String(failure); } },
    );
  });
</script>

{#if error}<Notice level="error" text={error} />{/if}
{#if overview}
  <dl class="facts" data-testid="blast-taxonomy">
    <dt>Hits analyzed</dt><dd>{overview.hits_analyzed}</dd>
    <dt>Taxa identified</dt><dd>{overview.identified}</dd>
    <dt>Unknown</dt><dd>{overview.unknown}</dd>
    {#if overview.inferred}<dt>Definition-inferred</dt><dd>{overview.inferred} {texts.inferred_qualifier ?? ""}</dd>{/if}
  </dl>
  {#if overview.groups.length === 0}
    <Notice level="note" text={texts.no_taxonomy ?? ""} />
  {:else}
    <table class="groups" aria-label="Taxon counts">
      <thead><tr><th scope="col">Taxon / organism</th><th scope="col">Hits</th></tr></thead>
      <tbody>
        {#each overview.groups as group (group.name)}<tr><th scope="row">{group.name}</th><td>{group.hits}</td></tr>{/each}
      </tbody>
    </table>
  {/if}
  {#if overview.inferred}<Notice level="note" text={texts.inferred_taxonomy ?? ""} />{/if}
{/if}

<style>
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0 0 10px; font-size: 13px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; }
  .groups { border-collapse: collapse; font-size: 13px; }
  .groups th, .groups td { text-align: left; padding: 3px 18px 3px 0; font-weight: normal; }
  .groups thead th { color: var(--muted); border-bottom: 1px solid var(--line); }
</style>
