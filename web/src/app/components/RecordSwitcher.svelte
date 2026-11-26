<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import type { RecordInfo } from "../state/session.svelte";

  let { records, selected, onSelect }: {
    records: RecordInfo[];
    selected: RecordInfo | null;
    onSelect: (index: number) => void;
  } = $props();

  const fmt = (n: number) => n.toLocaleString("en-US");
  const kind = (r: RecordInfo) =>
    r.type_evidence === "INVALID" ? "invalid symbols"
    : r.type_evidence === "AMBIGUOUS" ? "type not determined"
    : r.alphabet;
  const size = (r: RecordInfo) => `${fmt(r.length)} ${r.alphabet === "PROTEIN" ? "aa" : "bp"}`;
  const label = (r: RecordInfo) => `${r.identifier} · ${size(r)} · ${r.topology} · ${kind(r)}`;
</script>

{#if records.length > 0}
  <div class="rec">
    <select
      aria-label="Record"
      value={selected?.index}
      onchange={(event) => onSelect(Number(event.currentTarget.value))}
    >
      {#each records as record (record.index)}
        <option value={record.index}>{label(record)}</option>
      {/each}
    </select>
    {#if selected}
      <span class="chip">{size(selected)}</span>
      <span class="chip cyan">{selected.topology}</span>
      <span class="chip">{kind(selected)}</span>
    {/if}
  </div>
{/if}

<style>
  .rec { display: flex; align-items: center; gap: 8px; background: var(--panel2); border: 1px solid var(--line); border-radius: 8px; padding: 4px 10px; }
  select { background: transparent; color: var(--text); border: 0; font: inherit; max-width: 28rem; }
  select option { background: var(--panel2); color: var(--text); }
  select:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .chip { font-size: 12px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); }
  .chip.cyan { border-color: #0ea5c6; color: var(--cyan); }
</style>
