<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import type { EngineStatus } from "../engine/protocol";
  import JobStatus from "./JobStatus.svelte";

  let { status, onCancel, onLoad, onSave, canSave = false, recordSwitcher }: {
    status: EngineStatus;
    onCancel: () => void;
    onLoad?: () => void;
    /** Downloads the project file. */
    onSave?: () => void;
    canSave?: boolean;
    recordSwitcher?: Snippet;
  } = $props();
</script>

<header>
  <div class="logo">SYN<span>A</span>PSE</div>
  {#if recordSwitcher}<div class="slot">{@render recordSwitcher()}</div>{/if}
  <button class="btn" type="button" onclick={onLoad}>＋ Load sequence</button>
  <div class="grow"></div>
  <span class="saved">Saved in this browser</span>
  <JobStatus {status} {onCancel} />
  <button class="btn" type="button" disabled={!canSave} onclick={onSave}>Save project</button>
</header>

<style>
  header { display: flex; align-items: center; gap: 16px; padding: 10px 16px; border-bottom: 1px solid var(--line); background: var(--panel); }
  header :global(*) { white-space: nowrap; }
  .logo { font-weight: 600; letter-spacing: 0.35em; color: var(--text); }
  .logo span { color: var(--cyan); }
  .grow { flex: 1; }
  .saved { color: var(--muted); font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn:hover:not(:disabled) { background: var(--panel2); }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
