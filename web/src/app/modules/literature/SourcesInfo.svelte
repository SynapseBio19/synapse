<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "Data Sources & Scientific Limitations": the engine's own texts (bridge `literature_sources_info`).
  import Notice from "../../components/Notice.svelte";
  import { literature as st } from "../../state/literature.svelte";
</script>

{#if st.info}
  <section aria-label="Data sources and scientific limitations" data-testid="sources-info">
    <dl class="facts"><dt>Sources</dt><dd>{st.info.sources}</dd></dl>
    <ul class="notes">
      {#each st.info.notes as note}<li>{note}</li>{/each}
    </ul>
  </section>
{:else if st.infoFailed}
  <Notice level="error" text="The description of the sources could not be read from the engine." />
{:else}
  <p class="muted">Loading the engine's description of the sources…</p>
{/if}

<style>
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0 0 8px; font-size: 13px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; }
  .notes { margin: 0; padding-left: 18px; font-size: 13px; color: var(--text); }
  .muted { color: var(--muted); margin: 0; }
</style>
