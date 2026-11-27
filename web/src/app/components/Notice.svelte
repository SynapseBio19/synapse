<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  let { level, text, onDismiss, id }: {
    level: "error" | "warning" | "note";
    text: string;
    onDismiss?: () => void;
    /** For a notice that describes a form field (aria-describedby). */
    id?: string;
  } = $props();
  const WORDS = { error: "ERROR", warning: "WARNING", note: "NOTE" } as const;
</script>

<div class="notice {level}" {id} role={level === "error" ? "alert" : "status"}>
  <b>{WORDS[level]}</b> {text}
  {#if onDismiss}<button type="button" class="dismiss" aria-label={`Dismiss: ${text}`} onclick={onDismiss}>Dismiss</button>{/if}
</div>

<style>
  .notice { border-left: 4px solid var(--blue); background: #0c1a30; padding: 8px 12px; border-radius: 6px; margin-bottom: 14px; color: var(--text); white-space: pre-line; }
  .notice b { color: var(--blue); margin-right: 4px; }
  .warning { border-left-color: var(--yellow); background: #2a2208; }
  .warning b { color: var(--yellow); }
  .error { border-left-color: var(--red); background: #2d1115; }
  .error b { color: var(--red); }
  .dismiss { float: right; background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 6px; padding: 0 8px; font: inherit; font-size: 12px; cursor: pointer; }
  .dismiss:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
