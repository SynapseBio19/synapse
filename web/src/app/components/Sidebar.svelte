<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { GROUPS, type ModuleId } from "../modules";
  let { current, onSelect }: { current: ModuleId; onSelect: (id: ModuleId) => void } = $props();

  const SITE_LINKS = [
    { href: "/", label: "Website" },
    { href: "/privacy/", label: "Privacy policy" },
    { href: "/impressum/", label: "Impressum" },
  ];
</script>

<nav aria-label="Modules">
  <!-- The column is as tall as the page; this part stays below the top bar and scrolls by itself in a low window. -->
  <div class="stay">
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
    <!-- The website's pages. A new tab, so that a running analysis is not lost. -->
    <ul class="site" aria-label="Website and legal pages">
      {#each SITE_LINKS as link (link.href)}
        <li><a href={link.href} target="_blank" rel="noopener">{link.label}<span class="sr-only"> (opens in a new tab)</span></a></li>
      {/each}
    </ul>
  </div>
</nav>

<style>
  nav { width: 246px; flex: none; background: var(--panel); border-right: 1px solid var(--line); }
  .stay { position: sticky; top: var(--bar-height); max-height: calc(var(--window-height, 100vh) - var(--bar-height)); box-sizing: border-box; overflow-y: auto; padding: 12px 8px; background: var(--panel); }
  h2 { font-size: 11px; letter-spacing: 0.12em; color: var(--muted); margin: 14px 10px 6px; font-weight: 600; }
  .item { display: flex; justify-content: space-between; align-items: center; padding: 7px 10px; border-radius: 8px; color: var(--text); text-decoration: none; }
  a.item:hover { background: var(--panel2); }
  a.item:focus-visible { outline: 2px solid var(--cyan); outline-offset: -2px; }
  .on { background: #0b3442; color: var(--cyan); }
  .off { color: #8fa0b6; cursor: not-allowed; }
  small { font-size: 10px; padding: 1px 6px; border-radius: 999px; }
  .lim { background: #3b2f0b; color: var(--yellow); }
  .soon { background: #1c2433; color: var(--muted); }
  /* Quiet, in the look of the group titles. */
  .site { display: flex; flex-wrap: wrap; gap: 4px 10px; list-style: none; margin: 18px 10px 2px; padding: 10px 0 0; border-top: 1px solid var(--line); }
  .site a { display: inline-block; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; font-weight: 600; color: var(--muted); text-decoration: none; padding: 2px 0; }
  .site a:hover { color: var(--text); text-decoration: underline; }
  .site a:focus-visible { outline: 2px solid var(--cyan); outline-offset: 1px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media print { .stay { position: static; max-height: none; overflow: visible; } }
</style>
