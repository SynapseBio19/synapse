<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The shared frame of an analysis module: settings, tab strip, KPI row, body, and the method box beside the
  // body. While a run is under way it shows the job status; a cancelled run shows the NOTE and "Run again".
  import type { Snippet } from "svelte";
  import { session, type ResultView, type RunStatus } from "../state/session.svelte";
  import JobStatus from "./JobStatus.svelte";
  import MethodLimits from "./MethodLimits.svelte";
  import Notice from "./Notice.svelte";

  let {
    tabs, current = $bindable(), status, view, onRunAgain, onTab, settings, kpis, body, open = [],
  }: {
    tabs: { id: string; label: string }[];
    current: string;
    status: RunStatus;
    view: ResultView | null;
    onRunAgain: () => void;
    /** Called with the tab id after the user picks a tab. */
    onTab?: (id: string) => void;
    settings?: Snippet;
    kpis?: Snippet;
    /** Receives the current tab id. */
    body?: Snippet<[string]>;
    /** Tab ids that stay reachable (tab strip and body) while the run is under way, cancelled or failed. */
    open?: string[];
  } = $props();

  /** The panel of a tab is in the document: a finished run shows every tab's, otherwise only the open tab's. */
  function panelShown(id: string): boolean {
    return status === "done" && view ? current === id : open.includes(id) && current === id;
  }

  function pick(id: string) {
    current = id;
    onTab?.(id);
  }

  function onKey(event: KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = tabs[(index + step + tabs.length) % tabs.length];
    pick(next.id);
    queueMicrotask(() => document.getElementById(`tab-${next.id}`)?.focus());
  }
</script>

{#snippet strip()}
  {#if tabs.length > 0}
    <div class="tabs" role="tablist">
      {#each tabs as tab, index (tab.id)}
        <button
          type="button" role="tab" id={`tab-${tab.id}`} class="tab"
          aria-selected={current === tab.id}
          aria-controls={panelShown(tab.id) ? `panel-${tab.id}` : undefined}
          tabindex={current === tab.id ? 0 : -1}
          onclick={() => pick(tab.id)} onkeydown={(event) => onKey(event, index)}
        >{tab.label}</button>
      {/each}
    </div>
  {/if}
{/snippet}

<div class="frame">
  {#if settings}<div class="settings">{@render settings()}</div>{/if}

  {#if status === "running"}
    <div data-testid="module-job"><JobStatus status="busy" onCancel={() => session.cancel()} /></div>
  {:else if status === "cancelled"}
    <Notice level="note" text="Cancelled. Run the analysis again when you are ready." />
    <button type="button" class="btn" onclick={onRunAgain}>Run again</button>
  {:else if status === "error"}
    <p class="muted">The analysis could not be computed; the message above says why.</p>
    <button type="button" class="btn" onclick={onRunAgain}>Run again</button>
  {:else if status === "done" && view}
    {@render strip()}
    {#if kpis}<div class="kpis">{@render kpis()}</div>{/if}
    <div class="split">
      <div class="body" role="tabpanel" id={`panel-${current}`} aria-labelledby={`tab-${current}`}>
        {#if body}{@render body(current)}{/if}
      </div>
      <aside class="method"><MethodLimits {view} /></aside>
    </div>
  {/if}
  {#if open.length > 0 && !(status === "done" && view)}
    {@render strip()}
    {#if open.includes(current)}
      <div class="body" role="tabpanel" id={`panel-${current}`} aria-labelledby={`tab-${current}`}>
        {#if body}{@render body(current)}{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .frame { display: flex; flex-direction: column; gap: 12px; }
  .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); }
  .tab { background: transparent; border: 0; border-bottom: 2px solid transparent; color: var(--muted); padding: 6px 12px; font: inherit; cursor: pointer; }
  .tab[aria-selected="true"] { color: var(--text); border-bottom-color: var(--cyan); }
  .tab:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .kpis { display: flex; flex-wrap: wrap; gap: 10px; }
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, 340px); gap: 16px; align-items: start; }
  @media (max-width: 900px) { .split { grid-template-columns: minmax(0, 1fr); } }
  .muted { color: var(--muted); margin: 0; }
  .btn { align-self: flex-start; background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 12px; font: inherit; cursor: pointer; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
