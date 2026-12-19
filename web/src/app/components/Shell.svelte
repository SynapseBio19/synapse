<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { EngineStatus } from "../engine/protocol";
  import { labelOf, type ModuleId, type NoticeItem } from "../modules";
  import type { SaveStatus } from "../persistence/autosave";
  import Notice from "./Notice.svelte";
  import Sidebar from "./Sidebar.svelte";
  import TopBar from "./TopBar.svelte";

  let { status, notices = [], onCancel, onDismiss, onLoad, onSelect, onSave, canSave = false, recordSwitcher, view, current = $bindable("overview"), saveStatus = "saved" }: {
    status: EngineStatus;
    /** The autosave state shown in the top bar. */
    saveStatus?: SaveStatus;
    notices?: NoticeItem[];
    onCancel: () => void;
    onDismiss?: (notice: NoticeItem) => void;
    /** The top bar's "Load sequence" button. */
    onLoad?: () => void;
    /** The user chose a module in the sidebar, also the one that is already open. */
    onSelect?: () => void;
    /** The top bar's "Save project" button. */
    onSave?: () => void;
    canSave?: boolean;
    current?: ModuleId;
    recordSwitcher?: Snippet;
    /** Later tasks render real modules here; unset modules show the placeholder. */
    view?: Snippet<[ModuleId]>;
  } = $props();
</script>

<div class="shell" data-testid="app-root">
  <TopBar {status} {onCancel} {onLoad} {onSave} {canSave} {recordSwitcher} {saveStatus} />
  <div class="wrap">
    <Sidebar {current} onSelect={(id) => { current = id; onSelect?.(); }} />
    <main>
      {#each notices as notice}
        <Notice level={notice.level} text={notice.text} onDismiss={onDismiss && (() => onDismiss(notice))} />
      {/each}
      {#if view}
        {@render view(current)}
      {:else}
        <h1>{labelOf(current)}</h1>
        <p class="muted">Available in a coming version of the web app</p>
      {/if}
    </main>
  </div>
  <!-- Raw engine state for tests and assistive tooling; the visible text is in the top bar. -->
  <span class="sr-only" data-testid="engine-status">{status}</span>
</div>

<style>
  .shell { display: flex; flex-direction: column; min-height: 100vh; }
  .wrap { display: flex; flex: 1; min-height: 0; }
  main { flex: 1; padding: 16px 20px; min-width: 0; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  .muted { color: var(--muted); margin: 0; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
