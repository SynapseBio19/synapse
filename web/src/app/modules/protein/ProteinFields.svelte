<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // One block of label/value lines (the terminal's `style.field` rows under a section title); a row that names a
  // guide entry shows the user guide's explanation beside its value.
  import { GUIDE_HELP, type Row } from "./proteinFormat";

  let { title, rows, note }: { title?: string; rows: Row[]; note?: string } = $props();
</script>

<section class="block">
  {#if title}<h3>{title}</h3>{/if}
  <dl>
    {#each rows as row}
      <dt>{row[0]}</dt><dd>{row[1]}{#if row[2]}<span class="help" data-help><i>{GUIDE_HELP[row[2]].term}</i>{GUIDE_HELP[row[2]].text}</span>{/if}</dd>
    {/each}
  </dl>
  {#if note}<p class="note">{note}</p>{/if}
</section>

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  dl { display: grid; grid-template-columns: minmax(10rem, max-content) minmax(0, 1fr); gap: 3px 16px; margin: 0; font-size: 13px; }
  dt { color: var(--muted); }
  dd { margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
  .help { display: block; margin: 1px 0 4px; font-size: 12px; color: var(--muted); }
  .note { margin: 8px 0 0; font-size: 12px; color: var(--muted); }
</style>
