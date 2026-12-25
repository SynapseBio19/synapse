<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The confirmation before anything is sent to NCBI: the engine's privacy notice and question (a search) or the
  // engine's resume question (a request ID). Nothing is sent until the confirming button is pressed.
  import { onMount, type Snippet } from "svelte";

  let {
    title, text, confirmLabel, onConfirm, onCancel, details,
  }: {
    title: string;
    text: string;
    confirmLabel: string;
    onConfirm: () => void;
    onCancel: () => void;
    details?: Snippet;
  } = $props();

  const uid = $props.id();
  let dialog: HTMLElement | undefined = $state();

  // The dialog takes the focus and gives it back to what had it (the button that opened it) when it goes, whichever
  // way it goes (Cancel, Escape or the confirming button).
  onMount(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialog?.focus();
    return () => opener?.focus?.();
  });

  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      onCancel();
      return;
    }
    if (event.key !== "Tab" || !dialog) return;
    // Modal: Tab and Shift+Tab stay inside the dialog.
    const buttons = [...dialog.querySelectorAll<HTMLElement>("button, a[href]")];
    if (buttons.length === 0) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialog)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
</script>

<div
  class="confirm" role="alertdialog" aria-modal="true" aria-labelledby="{uid}-title" aria-describedby="{uid}-text" tabindex="-1"
  bind:this={dialog} onkeydown={onKey}
>
  <h3 id="{uid}-title">{title}</h3>
  <p id="{uid}-text">{text}</p>
  {#if details}<div class="details">{@render details()}</div>{/if}
  <div class="row">
    <button type="button" class="btn primary" onclick={onConfirm}>{confirmLabel}</button>
    <button type="button" class="btn" onclick={onCancel}>Cancel</button>
    <a class="policy" href="/privacy/" target="_blank" rel="noopener">Privacy policy<span class="sr-only"> (opens in a new tab)</span></a>
  </div>
</div>

<style>
  .confirm { max-width: 46rem; margin-top: 14px; border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; background: var(--panel2); }
  .confirm:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .confirm h3 { font-size: 15px; margin: 0 0 6px; }
  .confirm p { margin: 0 0 8px; color: var(--text); }
  .details :global(p) { margin: 6px 0 0; }
  .details { margin: 0 0 8px; font-size: 12px; color: var(--muted); overflow-wrap: anywhere; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .policy { margin-left: auto; font-size: 12px; color: var(--cyan); }
  .policy:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
