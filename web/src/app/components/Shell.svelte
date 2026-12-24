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

  let barHeight = $state(0);

  // The one place the bar's measured height is published: the menu's position and the root's scroll padding use it.
  $effect(() => {
    document.documentElement.style.setProperty("--bar-height", `${barHeight}px`);
    return () => document.documentElement.style.removeProperty("--bar-height");
  });

  // The height the window shows: 100vh includes a horizontal scrollbar, this does not. It is read from a fixed box
  // (.window below), whose size follows the window and the scrollbar and never the page's content.
  let windowHeight = $state(0);

  // Until the first measurement the menu falls back to 100vh.
  $effect(() => {
    if (windowHeight > 0) document.documentElement.style.setProperty("--window-height", `${windowHeight}px`);
    return () => document.documentElement.style.removeProperty("--window-height");
  });

  /** A module chosen in the menu, also the open one, and the start page are shown from their top. */
  const toTop = () => window.scrollTo(0, 0);
</script>

<div class="shell" data-testid="app-root">
  <TopBar {status} {onCancel} onLoad={() => { onLoad?.(); toTop(); }} {onSave} {canSave} {recordSwitcher} {saveStatus} bind:height={barHeight} />
  <div class="wrap">
    <Sidebar {current} onSelect={(id) => { current = id; onSelect?.(); toTop(); }} />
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
  <div class="window" aria-hidden="true" bind:clientHeight={windowHeight}></div>
  <!-- Raw engine state for tests and assistive tooling; the visible text is in the top bar. -->
  <span class="sr-only" data-testid="engine-status">{status}</span>
</div>

<style>
  /* The page's own jumps (focus by Tab, the Help contents, Page Down) keep clear of the sticky bar; the 4 px hold a
     focus ring. --bar-height exists only while the app is shown, so the website's pages keep their scrolling. While
     the focus is in the bar itself the padding is off: Chromium would otherwise scroll the page to "uncover" it. */
  :global(html) { scroll-padding-top: calc(var(--bar-height) + 4px); }
  :global(html:has([data-testid="app-root"] > header:focus-within)) { scroll-padding-top: 0; }
  .window { position: fixed; top: 0; bottom: 0; left: 0; width: 0; visibility: hidden; pointer-events: none; }
  .shell { display: flex; flex-direction: column; min-height: 100vh; }
  .wrap { display: flex; flex: 1; min-height: 0; }
  main { flex: 1; padding: 16px 20px; min-width: 0; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  .muted { color: var(--muted); margin: 0; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
