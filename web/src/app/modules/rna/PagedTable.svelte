<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // A list of the RNA result that stays in the worker beyond its first 500 items: the table shows the items the
  // result carries and reads the rest through the bridge `page`, "N of M shown".
  import { session } from "../../state/session.svelte";

  interface Column {
    label: string;
    cell: (item: any, index: number) => string;
    align?: "right";
    mono?: boolean;
  }
  let {
    label, resultId, field, total, first, columns, empty = "None detected.", pageSize = 500,
  }: {
    label: string;
    resultId: string;
    field: string;
    total: number;
    first: any[];
    columns: Column[];
    empty?: string;
    pageSize?: number;
  } = $props();

  // Items read beyond `first`, valid for one result only.
  let more: { id: string; items: any[] } = $state.raw({ id: "", items: [] });
  let busy = $state(false);
  const loaded = $derived(more.id === resultId ? [...first, ...more.items] : first);

  async function loadMore() {
    const id = resultId;
    const offset = loaded.length;
    busy = true;
    const next = await session.pageResult(id, field, offset, pageSize);
    busy = false;
    // A newer result, or a window that arrived meanwhile, replaces this one.
    if (!next || next.items.length === 0 || resultId !== id || loaded.length !== offset) return;
    more = { id, items: [...(more.id === id ? more.items : []), ...next.items] };
  }
</script>

{#if total === 0}
  <p class="empty">{empty}</p>
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="wrap" role="region" aria-label={`${label}, scrollable`} tabindex="0">
    <table aria-label={label}>
      <thead>
        <tr>{#each columns as column}<th scope="col" class:right={column.align === "right"}>{column.label}</th>{/each}</tr>
      </thead>
      <tbody>
        {#each loaded as item, index}
          <tr>
            {#each columns as column}
              <td class:right={column.align === "right"} class:mono={column.mono}>{column.cell(item, index)}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <p class="count">
    <span>{loaded.length.toLocaleString("en-US")} of {total.toLocaleString("en-US")} shown</span>
    {#if loaded.length < total}
      <button type="button" class="btn" disabled={busy} aria-label={`Show more ${label}`} onclick={loadMore}>Show more</button>
    {/if}
  </p>
{/if}

<style>
  .wrap { overflow-x: auto; max-height: 24rem; overflow-y: auto; border: 1px solid var(--line); border-radius: 8px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 4px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  thead th { position: sticky; top: 0; background: var(--panel2); color: var(--muted); font-weight: 600; }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .count { display: flex; align-items: center; gap: 10px; margin: 6px 0 0; font-size: 12px; color: var(--muted); }
  .empty { margin: 0; color: var(--muted); font-size: 13px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 2px 10px; font: inherit; font-size: 12px; cursor: pointer; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .wrap:focus-visible { outline: 2px solid var(--cyan); }
</style>
