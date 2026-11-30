<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The Sequence overview module has two tabs: the overview itself (unchanged) and the sequence viewer.
  import SequenceView from "../sequence/SequenceView.svelte";
  import OverviewView from "./OverviewView.svelte";

  let { onOpenModule }: { onOpenModule: (id: "primers") => void } = $props();

  const TABS = [
    { id: "overview", label: "Overview" },
    { id: "sequence", label: "Sequence" },
  ] as const;
  let current: (typeof TABS)[number]["id"] = $state("overview");

  function onKey(event: KeyboardEvent, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length];
    current = next.id;
    queueMicrotask(() => document.getElementById(`overview-tab-${next.id}`)?.focus());
  }
</script>

<div class="tabs" role="tablist" aria-label="Sequence overview views">
  {#each TABS as tab, index (tab.id)}
    <button
      type="button" role="tab" id={`overview-tab-${tab.id}`} class="tab"
      aria-selected={current === tab.id} aria-controls="overview-panel"
      tabindex={current === tab.id ? 0 : -1}
      onclick={() => (current = tab.id)} onkeydown={(event) => onKey(event, index)}
    >{tab.label}</button>
  {/each}
</div>
<div role="tabpanel" id="overview-panel" aria-labelledby={`overview-tab-${current}`}>
  {#if current === "overview"}
    <OverviewView />
  {:else}
    <SequenceView {onOpenModule} />
  {/if}
</div>

<style>
  .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); margin-bottom: 12px; }
  .tab { background: transparent; border: 0; border-bottom: 2px solid transparent; color: var(--muted); padding: 6px 12px; font: inherit; cursor: pointer; }
  .tab[aria-selected="true"] { color: var(--text); border-bottom-color: var(--cyan); }
  .tab:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
