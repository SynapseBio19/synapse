<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The selected ORF as the engine reports it; only the coordinates are converted to 1-based for display.
  import { displayRange, formatRange, strandLabel } from "../format/coords";
  import { formatInt } from "../format/numbers";
  import type { SelectedOrf } from "../state/session.svelte";

  let { orf, length, onClear }: { orf: SelectedOrf; length: number; onClear: () => void } = $props();
  const range = $derived(formatRange(displayRange(orf.start, orf.stop, length)));
</script>

<section class="selbar" data-testid="selected-orf-bar" aria-label="Selected ORF">
  <span>Selected ORF: <b>ORF {orf.rank}</b> · {strandLabel(orf.strand)} strand · {range} · {formatInt(orf.length)} bp · {formatInt(orf.protein_length)} aa · genetic code {orf.genetic_code}</span>
  <span class="grow"></span>
  <span class="muted">feeds RNA and Protein</span>
  <button type="button" class="btn" onclick={onClear}>Clear</button>
</section>

<style>
  .selbar { display: flex; gap: 12px; align-items: center; background: #08283a; border: 1px solid var(--cyan); border-radius: 10px; padding: 10px 14px; margin-bottom: 14px; }
  .selbar b { color: var(--cyan); }
  .grow { flex: 1; }
  .muted { color: var(--muted); font-size: 13px; white-space: nowrap; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 2px 10px; font: inherit; font-size: 12px; cursor: pointer; }
  .btn:hover { background: var(--panel2); }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
