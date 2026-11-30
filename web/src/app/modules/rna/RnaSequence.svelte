<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "RNA Sequence": the whole RNA 5' -> 3' in lines of 60 with their 1-based ranges (print_rna_sequence_view).
  // The text stays in the worker; one window of 50 lines is read through the bridge `text_window` at a time.
  import { formatInt } from "../../format/numbers";
  import { session, type ResultView } from "../../state/session.svelte";
  import type { RnaData } from "./rnaFormat";

  const LINE = 60;
  const LINES = 50;
  const WINDOW = LINE * LINES;

  let { view }: { view: ResultView } = $props();
  const id = $derived(view.result_id);
  const total = $derived((view.data as unknown as RnaData).rna.total);
  const uid = $props.id();

  // The window start belongs to one result; another result starts at the beginning.
  let at: { id: string; start: number } = $state({ id: "", start: 0 });
  const start = $derived(at.id === id ? at.start : 0);
  let loaded: { id: string; start: number; text: string } | null = $state.raw(null);
  let target = $state("");

  $effect(() => {
    const wanted = { id, start };
    if (total === 0) return;
    void session.textWindow(wanted.id, "rna", wanted.start, WINDOW).then((reply) => {
      if (reply) loaded = { ...wanted, text: reply.text };
    });
  });

  const text = $derived(loaded && loaded.id === id && loaded.start === start ? loaded.text : null);
  const end = $derived(Math.min(start + WINDOW, total));
  const lines = $derived.by(() => {
    if (text === null) return [];
    const out: { range: string; bases: string }[] = [];
    for (let offset = 0; offset < text.length; offset += LINE) {
      const bases = text.slice(offset, offset + LINE);
      out.push({ range: `${formatInt(start + offset + 1)}–${formatInt(start + offset + bases.length)}`, bases });
    }
    return out;
  });

  function move(next: number) {
    at = { id, start: Math.max(0, Math.min(next, Math.max(total - 1, 0))) };
  }

  function go(event: SubmitEvent) {
    event.preventDefault();
    const position = Number(target);
    if (!Number.isInteger(position) || position < 1) return;
    move(Math.floor((Math.min(position, total) - 1) / WINDOW) * WINDOW);
  }
</script>

<section class="block" aria-label="RNA sequence">
  <p class="head"><b>Length</b> {formatInt(total)} nt</p>
  <p class="dir">5' -> 3'</p>
  {#if total === 0}
    <p class="muted">[empty]</p>
  {:else}
    <div class="nav">
      <button type="button" class="btn" disabled={start === 0} onclick={() => move(start - WINDOW)}>Previous window</button>
      <span class="muted">Showing {formatInt(start + 1)}–{formatInt(end)} of {formatInt(total)} nt</span>
      <button type="button" class="btn" disabled={end >= total} onclick={() => move(start + WINDOW)}>Next window</button>
      <form class="goto" onsubmit={go}>
        <label for="{uid}-go">Go to position</label>
        <input id="{uid}-go" type="number" min="1" max={total} step="1" bind:value={target} />
        <button type="submit" class="btn">Go</button>
      </form>
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="lines mono" role="region" aria-label="RNA sequence lines, scrollable" tabindex="0">
      {#if text === null}
        <span class="muted">Reading the sequence…</span>
      {:else}
        {#each lines as line, index (index)}
          <div class="line" data-line={index}><span class="rng">{line.range}</span><span class="bases">{line.bases}</span></div>
        {/each}
      {/if}
    </div>
  {/if}
</section>

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; min-width: 0; }
  .head { margin: 0 0 4px; font-size: 13px; }
  .head b { color: var(--muted); font-weight: 400; margin-right: 6px; }
  .dir { margin: 0 0 8px; color: var(--muted); font-size: 13px; }
  .muted { color: var(--muted); font-size: 13px; margin: 0; }
  .nav { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 8px; }
  .goto { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); margin-left: auto; }
  .goto input { width: 7rem; background: var(--panel2); border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 3px 8px; font: inherit; }
  .lines { overflow: auto; max-height: 30rem; border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; font-size: 13px; }
  .line { display: flex; gap: 14px; white-space: pre; }
  .rng { min-width: 8.5rem; text-align: right; color: var(--muted); }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 3px 10px; font: inherit; font-size: 12px; cursor: pointer; }
  .btn:disabled { opacity: 0.5; cursor: default; }
  .btn:focus-visible, .goto input:focus-visible, .lines:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
