<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The enzyme picker: the terminal's typed list ("EcoRI,HindIII"; ALL where it allows it) and the engine's enzyme
  // lists as checkboxes (Type II, and Type IIS for the digest) with a search by name. Both edit the same text.
  import { cutNotation, parseEnzymeList, TYPE_IIS_HINT, type EnzymeDatabase, type EnzymeEntry } from "./restrictionFormat";

  let {
    database, text = $bindable(), typeIIS, all, oninput,
  }: {
    database: EnzymeDatabase | null;
    text: string;
    /** The Type IIS group is offered (the digest). */
    typeIIS: boolean;
    /** ALL is accepted (the overview, map and report). */
    all: boolean;
    oninput?: () => void;
  } = $props();

  const uid = $props.id();
  let search = $state("");

  const chosen = $derived(new Set(parseEnzymeList(text)));
  const matches = (entry: EnzymeEntry) => entry.name.toLowerCase().includes(search.trim().toLowerCase());
  const typeII = $derived((database?.type_ii ?? []).filter(matches));
  const typeIIs = $derived((database?.type_iis ?? []).filter(matches));

  function toggle(name: string, checked: boolean) {
    const names = parseEnzymeList(text).filter((n) => n !== name);
    text = (checked ? [...names, name] : names).join(",");
    oninput?.();
  }
</script>

<div class="picker">
  <div class="field">
    <label for="{uid}-text">Enzymes</label>
    <input
      id="{uid}-text" type="text" autocomplete="off" spellcheck="false" bind:value={text} oninput={() => oninput?.()}
      placeholder="EcoRI,HindIII" aria-describedby="{uid}-help"
    />
    <span id="{uid}-help" class="help">
      Enter enzyme names separated by commas.{all ? " Enter ALL to analyze all Type II enzymes." : ""}
    </span>
  </div>
  <div class="field">
    <label for="{uid}-search">Search enzymes</label>
    <input id="{uid}-search" type="search" autocomplete="off" bind:value={search} />
  </div>
  {#if !database}
    <p class="help">Loading the enzyme list…</p>
  {:else}
    <fieldset>
      <legend>Type II</legend>
      <div class="list">
        {#each typeII as entry (entry.name)}
          <label class="item">
            <input type="checkbox" checked={chosen.has(entry.name)} onchange={(e) => toggle(entry.name, e.currentTarget.checked)} />
            <span class="name">{entry.name}</span> <span class="site">{entry.recognition_sequence}</span>
          </label>
        {/each}
        {#if typeII.length === 0}<span class="help">No Type II enzyme matches.</span>{/if}
      </div>
    </fieldset>
    {#if typeIIS}
      <fieldset>
        <legend>Type IIS</legend>
        <p class="help">{TYPE_IIS_HINT}</p>
        <div class="list">
          {#each typeIIs as entry (entry.name)}
            <label class="item">
              <input type="checkbox" checked={chosen.has(entry.name)} onchange={(e) => toggle(entry.name, e.currentTarget.checked)} />
              <span class="name">{entry.name}</span>
              <span class="site">{entry.recognition_sequence} {cutNotation(entry.cut_offsets ?? [])}</span>
            </label>
          {/each}
          {#if typeIIs.length === 0}<span class="help">No Type IIS enzyme matches.</span>{/if}
        </div>
      </fieldset>
    {/if}
  {/if}
</div>

<style>
  .picker { display: flex; flex-direction: column; gap: 10px; min-width: 0; flex: 1 1 100%; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  input[type="text"], input[type="search"] { background: var(--panel2); border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 5px 8px; font: inherit; max-width: 28rem; }
  input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .help { font-size: 12px; color: var(--muted); margin: 0; }
  fieldset { border: 1px solid var(--line); border-radius: 8px; margin: 0; padding: 6px 10px 8px; min-width: 0; }
  legend { color: var(--muted); padding: 0 4px; font-size: 12px; }
  .list { display: flex; flex-wrap: wrap; gap: 4px 14px; max-height: 9rem; overflow-y: auto; }
  .item { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; color: var(--text); }
  .item input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .site { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted); }
</style>
