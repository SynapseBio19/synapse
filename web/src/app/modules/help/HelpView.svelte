<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // Help: docs/USER_GUIDE.md, rendered by Astro at build time into <template id="user-guide"> (see pages/app.astro).
  // Nothing is fetched; the view clones the template, rewrites file links and builds the table of contents.
  import { onMount } from "svelte";
  import Notice from "../../components/Notice.svelte";
  import { prepareGuide } from "./guideLinks";
  import { HELP_LEAD_IN } from "./leadIn";

  let host: HTMLElement | undefined = $state();
  let contents: { id: string; text: string }[] = $state([]);
  let missing = $state(false);

  onMount(() => {
    const template = document.getElementById("user-guide");
    if (!(template instanceof HTMLTemplateElement) || !host) {
      missing = true;
      return;
    }
    const fragment = template.content.cloneNode(true) as DocumentFragment;
    prepareGuide(fragment);
    host.replaceChildren(fragment);
    // The guide's own "Contents" list stays in the text; the navigation lists every other section.
    contents = Array.from(host.querySelectorAll<HTMLHeadingElement>("h2[id]"))
      .filter((heading) => heading.textContent?.trim() !== "Contents")
      .map((heading) => ({ id: heading.id, text: heading.textContent?.trim() ?? "" }));
  });

  function jump(event: MouseEvent, id: string) {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ block: "start" });
  }
</script>

<Notice level="note" text={HELP_LEAD_IN} />
{#if missing}
  <Notice level="error" text="The user guide is not part of this page." />
{/if}
{#if contents.length > 0}
  <nav class="toc" aria-label="Contents of the user guide">
    <ul>
      {#each contents as entry (entry.id)}
        <li><a href={`#${entry.id}`} onclick={(event) => jump(event, entry.id)}>{entry.text}</a></li>
      {/each}
    </ul>
  </nav>
{/if}
<article class="guide" bind:this={host}></article>
<p class="notices">
  <a href="/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener">Third-party notices and license texts<span class="sr-only"> (opens in a new tab)</span></a>
</p>

<style>
  .toc { margin-bottom: 18px; border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; background: var(--panel2); max-width: 46rem; }
  .toc ul { margin: 0; padding-left: 18px; }
  .toc a, .guide :global(a), .notices a { color: var(--cyan); }
  .notices { max-width: 46rem; margin: 28px 0 0; font-size: 13px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .guide { max-width: 46rem; line-height: 1.55; }
  .guide :global(h1) { font-size: 22px; margin: 0 0 12px; }
  .guide :global(h2) { font-size: 18px; margin: 28px 0 8px; scroll-margin-top: 8px; }
  .guide :global(h3) { font-size: 15px; margin: 20px 0 6px; }
  .guide :global(p), .guide :global(li) { color: var(--text); }
  .guide :global(pre) { overflow-x: auto; background: var(--panel2); border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; }
  .guide :global(table) { border-collapse: collapse; display: block; overflow-x: auto; }
  .guide :global(th), .guide :global(td) { border: 1px solid var(--line); padding: 4px 8px; text-align: left; }
</style>
