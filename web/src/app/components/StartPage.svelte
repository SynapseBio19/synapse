<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { ACCEPTED_EXTENSIONS, EXAMPLES } from "../state/session.svelte";

  let { onFiles, onPaste, onExample, onOpenProject, onClear, recent, disabled = false }: {
    onFiles: (files: File[]) => void;
    onPaste: (text: string) => void;
    onExample: (file: string) => void;
    onOpenProject?: (file: File) => void;
    /** Deletes the saved session after the confirmation here. */
    onClear?: () => void;
    /** The list of recent projects. */
    recent?: Snippet;
    /** True while a load is pending; the load actions wait. */
    disabled?: boolean;
  } = $props();

  let pasted = $state("");
  let over = $state(false);
  let input: HTMLInputElement | undefined = $state();
  let confirming = $state(false);
  let cancelButton: HTMLButtonElement | undefined = $state();
  $effect(() => {
    if (confirming) cancelButton?.focus();
  });
  const accept = ACCEPTED_EXTENSIONS.join(",");

  /** A file picker made on demand, so the page keeps a single file input (the sequence files). */
  function chooseProject() {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".json,.synapse.json";
    picker.onchange = () => {
      const file = picker.files?.[0];
      if (file) onOpenProject?.(file);
    };
    picker.click();
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    over = false;
    const files = [...(event.dataTransfer?.files ?? [])];
    if (files.length > 0) onFiles(files);
  }
</script>

<section class="start" aria-labelledby="start-title">
  <h1 id="start-title">Load a sequence</h1>

  <div
    class="drop"
    class:over
    role="group"
    aria-label="Drop zone"
    ondragover={(event) => { event.preventDefault(); over = true; }}
    ondragleave={() => (over = false)}
    ondrop={drop}
  >
    <p>Drop FASTA or GenBank files here ({ACCEPTED_EXTENSIONS.join(" ")}). A file can hold several records.</p>
    <button class="btn primary" type="button" {disabled} onclick={() => input?.click()}>Choose files</button>
    <input
      bind:this={input}
      class="hidden"
      type="file"
      multiple
      {disabled}
      {accept}
      tabindex="-1"
      aria-label="Sequence files"
      onchange={(event) => {
        const files = [...(event.currentTarget.files ?? [])];
        event.currentTarget.value = "";
        if (files.length > 0) onFiles(files);
      }}
    />
  </div>

  <div class="card">
    <label for="paste">Paste a sequence</label>
    <textarea id="paste" rows="5" bind:value={pasted} spellcheck="false" placeholder="Plain sequence or FASTA text"></textarea>
    <button class="btn" type="button" disabled={disabled || pasted.trim() === ""} onclick={() => onPaste(pasted)}>
      Load pasted sequence
    </button>
  </div>

  <div class="card">
    <h2>Examples</h2>
    <div class="row">
      <button class="btn" type="button" {disabled} onclick={() => onExample(EXAMPLES.puc19.file)}>{EXAMPLES.puc19.label}</button>
      <button class="btn" type="button" {disabled} onclick={() => onExample(EXAMPLES.testGene.file)}>{EXAMPLES.testGene.label}</button>
    </div>
  </div>

  <div class="card" data-testid="recent-projects">
    <h2>Recent projects</h2>
    {#if recent}
      {@render recent()}
    {:else}
      <p class="muted">No saved projects yet.</p>
    {/if}
  </div>

  <div class="card">
    <h2>Project</h2>
    <div class="row">
      <button class="btn" type="button" {disabled} onclick={chooseProject}>Open project</button>
      <button class="btn" type="button" onclick={() => (confirming = true)}>Clear all data</button>
    </div>
    {#if confirming}
      <div class="confirm" role="alertdialog" aria-labelledby="clear-title" aria-describedby="clear-text">
        <h3 id="clear-title">Clear all data?</h3>
        <p id="clear-text">
          This deletes the session saved in this browser: your sequences, the selection and the recent projects. Project
          files you saved are not affected. This cannot be undone.
        </p>
        <div class="row">
          <button class="btn danger" type="button" onclick={() => { confirming = false; onClear?.(); }}>Clear all data</button>
          <button class="btn" type="button" bind:this={cancelButton} onclick={() => (confirming = false)}>Cancel</button>
        </div>
      </div>
    {/if}
  </div>

  <p class="privacy">Your sequences stay in this browser unless you send one to BLAST. Loading, saving and the analyses send none of your data to any server; a literature search sends your search text.</p>
</section>

<style>
  .start { max-width: 46rem; }
  h1 { font-size: 20px; margin: 0 0 12px; }
  h2 { font-size: 15px; margin: 0 0 8px; }
  .drop { border: 2px dashed var(--line); border-radius: 10px; padding: 20px; text-align: center; background: var(--panel); margin-bottom: 14px; }
  .drop.over { border-color: var(--cyan); background: #08283a; }
  .drop p { margin: 0 0 10px; color: var(--muted); }
  .hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; }
  label { display: block; font-size: 15px; font-weight: 600; margin-bottom: 8px; }
  textarea { width: 100%; box-sizing: border-box; background: var(--panel2); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 8px; font: 13px ui-monospace, Consolas, monospace; margin-bottom: 8px; resize: vertical; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  .muted { color: var(--muted); margin: 0; }
  .confirm { margin-top: 12px; border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; background: var(--panel2); }
  .confirm h3 { font-size: 15px; margin: 0 0 6px; }
  .confirm p { margin: 0 0 10px; color: var(--muted); }
  .btn.danger { border-color: var(--red); }
  .privacy { color: var(--muted); font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn:hover:not(:disabled) { background: var(--panel2); }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .btn:focus-visible, textarea:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
