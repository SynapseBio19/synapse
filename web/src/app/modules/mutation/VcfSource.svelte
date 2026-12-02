<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // A VCF given as a file or as pasted text (the terminal asks for a path, or for pasted lines). A picked file is read
  // in the page; its text and name go to the engine, which says whether it can use them (a .vcf.gz is refused there).
  let { label, source = $bindable(), legend }: {
    label: string;
    source: { name: string; text: string };
    legend?: string;
  } = $props();

  const uid = $props.id();
  let picked: string | null = $state(null);
  let problem: string | null = $state(null);

  async function pick(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    problem = null;
    if (!file) return;
    try {
      // A compressed file is not read as text: its name is what the engine answers to.
      const text = file.name.toLowerCase().endsWith(".gz") ? "" : await file.text();
      picked = file.name;
      source = { name: file.name, text };
    } catch (error) {
      problem = `${file.name} could not be read: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  function clearFile() {
    picked = null;
    source = { name: "pasted.vcf", text: "" };
    const input = document.getElementById(`${uid}-file`) as HTMLInputElement | null;
    if (input) input.value = "";
  }
</script>

<fieldset class="source">
  <legend>{legend ?? label}</legend>
  <div class="field">
    <label for="{uid}-file">{label} file</label>
    <input id="{uid}-file" type="file" accept=".vcf,.txt,.gz,text/plain" onchange={pick} />
  </div>
  {#if picked}
    <p class="picked" data-testid="vcf-picked">
      File: {picked} ({source.text.length.toLocaleString("en-US")} characters)
      <button type="button" class="btn" onclick={clearFile}>Use pasted text instead</button>
    </p>
  {:else}
    <div class="field">
      <label for="{uid}-text">Or paste {label} text</label>
      <textarea
        id="{uid}-text" rows="6" spellcheck="false" placeholder="##fileformat=VCFv4.3 …"
        value={source.text} oninput={(e) => (source = { name: "pasted.vcf", text: e.currentTarget.value })}
      ></textarea>
    </div>
  {/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</fieldset>

<style>
  .source { border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  legend { padding: 0 6px; font-size: 13px; color: var(--muted); }
  .field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted); }
  textarea { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: 12px ui-monospace, Consolas, monospace; resize: vertical; width: 100%; box-sizing: border-box; }
  input[type="file"] { color: var(--text); font: inherit; }
  textarea:focus-visible, input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .picked { margin: 0; font-size: 13px; }
  .problem { margin: 0; font-size: 13px; color: var(--red); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 2px 10px; font: inherit; font-size: 12px; cursor: pointer; margin-left: 8px; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
