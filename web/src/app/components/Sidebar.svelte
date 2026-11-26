<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { GROUPS, type ModuleId } from "../modules";
  let { current, onSelect }: { current: ModuleId; onSelect: (id: ModuleId) => void } = $props();
</script>

<nav aria-label="Modules">
  {#each GROUPS as group (group.title)}
    <h2>{group.title}</h2>
    {#each group.entries as entry (entry.id)}
      {#if entry.disabled}
        <span class="item off" aria-disabled="true">
          {entry.label}
          {#if entry.badge}<small class="soon">{entry.badge}</small>{/if}
        </span>
      {:else}
        <a
          class="item"
          class:on={current === entry.id}
          href={"#" + entry.id}
          aria-current={current === entry.id ? "page" : undefined}
          onclick={(event) => {
            event.preventDefault();
            onSelect(entry.id);
          }}
        >
          {entry.label}
          {#if entry.badge}<small class="lim">{entry.badge}</small>{/if}
        </a>
      {/if}
    {/each}
  {/each}
</nav>

<style>
  nav { width: 230px; flex: none; background: var(--panel); border-right: 1px solid var(--line); padding: 12px 8px; overflow-y: auto; }
  h2 { font-size: 11px; letter-spacing: 0.12em; color: var(--muted); margin: 14px 10px 6px; font-weight: 600; }
  .item { display: flex; justify-content: space-between; align-items: center; padding: 7px 10px; border-radius: 8px; color: var(--text); text-decoration: none; }
  a.item:hover { background: var(--panel2); }
  a.item:focus-visible { outline: 2px solid var(--cyan); outline-offset: -2px; }
  .on { background: #0b3442; color: var(--cyan); }
  .off { color: #8fa0b6; cursor: not-allowed; }
  small { font-size: 10px; padding: 1px 6px; border-radius: 999px; }
  .lim { background: #3b2f0b; color: var(--yellow); }
  .soon { background: #1c2433; color: var(--muted); }
</style>
