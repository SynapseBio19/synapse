<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "New Literature Search" prompts as a form: query (the suggestion of the selected record fills it,
  // and is only shown), providers, maximum per source, dates, open access and sort. "Search literature" opens the
  // consent dialog; nothing is sent until the dialog's "Search".
  import { tick } from "svelte";
  import Notice from "../../components/Notice.svelte";
  import { canSearch, chosenSources, confirmSearch, dismissConsent, literature as st, requestSearch } from "../../state/literature.svelte";
  import { consentText, PROVIDERS, SORTS } from "./literatureFormat";

  const uid = $props.id();
  const suggestion = $derived(st.suggestion?.suggested_query ?? "");
  const busy = $derived(st.status === "running");
  let opener: HTMLElement | null = null;
  let dialog: HTMLElement | undefined = $state();

  function submit(event: SubmitEvent) {
    event.preventDefault();
    opener = (event.submitter as HTMLElement | null) ?? null;
    requestSearch();
  }

  $effect(() => {
    if (st.consentOpen) void tick().then(() => dialog?.focus());
  });

  function close() {
    dismissConsent();
    opener?.focus();
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape") close();
  }
</script>

<form class="card" aria-label="Literature search settings" novalidate onsubmit={submit}>
  <p class="tip">
    Tip: use specific biological terms (gene/protein, organism, disease, pathway) instead of broad single words.
    Example: BRCA1 DNA repair breast cancer Homo sapiens
  </p>
  <div class="field wide">
    <label for="{uid}-query">Search query</label>
    <input
      id="{uid}-query" type="text" bind:value={st.query} disabled={busy} autocomplete="off"
      oninput={() => (st.queryTouched = true)} aria-describedby={suggestion ? `${uid}-suggestion` : undefined}
    />
    {#if suggestion}
      <p class="help" id="{uid}-suggestion" data-testid="suggestion">Suggestion from the active sequence header: {suggestion}</p>
    {/if}
  </div>
  <fieldset class="sources" disabled={busy}>
    <legend>Sources</legend>
    {#each PROVIDERS as provider (provider.id)}
      <label class="check"><input type="checkbox" bind:checked={st.sources[provider.id]} /> {provider.label}</label>
    {/each}
  </fieldset>
  <div class="field">
    <label for="{uid}-max">Maximum results per source</label>
    <input id="{uid}-max" type="text" inputmode="numeric" bind:value={st.maxResults} disabled={busy} />
  </div>
  <div class="field">
    <label for="{uid}-from">From date (YYYY or YYYY-MM-DD)</label>
    <input id="{uid}-from" type="text" bind:value={st.dateFrom} disabled={busy} placeholder="none" />
  </div>
  <div class="field">
    <label for="{uid}-to">To date (YYYY or YYYY-MM-DD)</label>
    <input id="{uid}-to" type="text" bind:value={st.dateTo} disabled={busy} placeholder="none" />
  </div>
  <div class="field">
    <label for="{uid}-sort">Sort</label>
    <select id="{uid}-sort" bind:value={st.sort} disabled={busy}>
      {#each SORTS as sort (sort.id)}<option value={sort.id}>{sort.label}</option>{/each}
    </select>
  </div>
  <label class="check"><input type="checkbox" bind:checked={st.openAccess} disabled={busy} /> Open-access only</label>
  <div class="actions">
    <button type="submit" class="btn primary" disabled={busy || !canSearch()}>Search literature</button>
    {#if !canSearch()}<span class="help">Enter a query and choose at least one source.</span>{/if}
  </div>
  {#if st.error}<Notice level="error" text={st.error} />{/if}
</form>

{#if st.consentOpen}
  <div
    class="confirm" role="alertdialog" aria-labelledby="{uid}-ctitle" aria-describedby="{uid}-ctext" tabindex="-1"
    bind:this={dialog} onkeydown={onKey}
  >
    <h3 id="{uid}-ctitle">Send the query?</h3>
    <p id="{uid}-ctext">{consentText(chosenSources())}</p>
    <p class="help">Query: <b>{st.query}</b></p>
    <div class="row">
      <button type="button" class="btn primary" onclick={() => void confirmSearch()}>Search</button>
      <button type="button" class="btn" onclick={close}>Cancel</button>
    </div>
  </div>
{/if}

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); max-width: 60rem; }
  .tip { flex: 1 1 100%; margin: 0; font-size: 12px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field.wide { flex: 1 1 100%; }
  input[type="text"], select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; }
  input:focus-visible, select:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .sources { border: 1px solid var(--line); border-radius: 8px; display: flex; gap: 12px; padding: 4px 10px 6px; }
  .sources legend { padding: 0 4px; }
  .check { display: inline-flex; align-items: center; gap: 6px; color: var(--text); }
  .help { margin: 0; font-size: 12px; color: var(--muted); }
  .actions { flex: 1 1 100%; display: flex; align-items: center; gap: 12px; }
  .card :global(.notice) { flex: 1 1 100%; margin: 0; }
  .confirm { max-width: 46rem; margin-top: 14px; border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; background: var(--panel2); }
  .confirm:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .confirm h3 { font-size: 15px; margin: 0 0 6px; }
  .confirm p { margin: 0 0 8px; color: var(--text); }
  .confirm .help { color: var(--muted); overflow-wrap: anywhere; }
  .row { display: flex; gap: 8px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
