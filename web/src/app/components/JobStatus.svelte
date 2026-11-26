<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { EngineStatus } from "../engine/protocol";
  let { status, onCancel }: { status: EngineStatus; onCancel: () => void } = $props();
</script>

<span class="job" role="status" data-status={status}>
  {#if status === "loading"}
    <span>Engine loading…</span>
    <progress aria-label="Engine loading progress"></progress>
  {:else if status === "ready"}
    <span class="ok">Engine ready</span>
  {:else if status === "busy"}
    <span>Working…</span>
    <button class="btn" type="button" onclick={onCancel}>Cancel</button>
  {:else if status === "restarting"}
    <span>Restarting engine…</span>
    <progress aria-label="Engine restarting progress"></progress>
  {:else}
    <span class="bad">Engine failed</span>
  {/if}
</span>

<style>
  .job { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted); white-space: nowrap; }
  .ok { color: var(--green); }
  .bad { color: var(--red); }
  progress { width: 90px; height: 6px; accent-color: var(--cyan); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 2px 10px; font: inherit; cursor: pointer; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
