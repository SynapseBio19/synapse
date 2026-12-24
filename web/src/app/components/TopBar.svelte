<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { EngineStatus } from "../engine/protocol";
  import type { SaveStatus } from "../persistence/autosave";
  import JobStatus from "./JobStatus.svelte";

  let { status, onCancel, onLoad, onSave, canSave = false, recordSwitcher, saveStatus = "saved", height = $bindable(0) }: {
    status: EngineStatus;
    /** The autosave state: the label never claims a save that failed. */
    saveStatus?: SaveStatus;
    onCancel: () => void;
    onLoad?: () => void;
    /** Downloads the project file. */
    onSave?: () => void;
    canSave?: boolean;
    recordSwitcher?: Snippet;
    /** The bar's rendered height in px: the menu below it and the page's jumps follow it. */
    height?: number;
  } = $props();
  let box: ResizeObserverSize[] | undefined = $state();
  $effect(() => {
    if (box) height = box[0].blockSize;
  });
  const SAVE_LABELS: Record<SaveStatus, string> = {
    saved: "Saved in this browser",
    saving: "Saving…",
    failed: "Not saved — see the message",
  };
</script>

<header bind:borderBoxSize={box}>
  <div class="logo">SYN<span>A</span>PSE</div>
  {#if recordSwitcher}<div class="slot">{@render recordSwitcher()}</div>{/if}
  <button class="btn" type="button" onclick={onLoad}>＋ Load sequence</button>
  <div class="grow"></div>
  <span class="saved" class:failed={saveStatus === "failed"} data-testid="save-status">{SAVE_LABELS[saveStatus]}</span>
  <JobStatus {status} {onCancel} />
  <button class="btn" type="button" disabled={!canSave} onclick={onSave}>Save project</button>
</header>

<style>
  header { display: flex; align-items: center; gap: 16px; padding: 10px 16px; border-bottom: 1px solid var(--line); background: var(--panel); position: sticky; top: 0; z-index: 10; min-width: max-content; }
  header :global(*) { white-space: nowrap; }
  .logo { font-weight: 600; letter-spacing: 0.35em; color: var(--text); }
  .logo span { color: var(--cyan); }
  .grow { flex: 1; }
  .saved { color: var(--muted); font-size: 13px; }
  .saved.failed { color: var(--yellow); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn:hover:not(:disabled) { background: var(--panel2); }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  @media print { header { position: static; } }
</style>
