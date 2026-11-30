<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The Sequence tab of the Sequence overview module: the virtualized viewer and the IUPAC motif search.
  import { isNucleotide, session } from "../../state/session.svelte";
  import MotifSearch from "./MotifSearch.svelte";
  import SequenceViewer from "./SequenceViewer.svelte";
  import type { MotifHit } from "./viewer";

  let { onOpenModule }: { onOpenModule: (id: "primers") => void } = $props();

  const record = $derived(session.selected);
  const usable = $derived(record !== null && isNucleotide(record));
  const hits = $derived(session.motifHitsCurrent() as MotifHit[]);
  let jump: { position0: number; nonce: number } | null = $state(null);
  let nonce = 0;
</script>

{#if !record}
  <p class="muted">Load a sequence to view it.</p>
{:else if !usable}
  <p class="muted">The sequence viewer needs a record that is determined to be DNA or RNA.</p>
{:else}
  {#key `${record.index}:${record.sha256}`}
    <SequenceViewer {record} {hits} jumpTo={jump} {onOpenModule} />
  {/key}
  <MotifSearch onGoTo={(position0) => (jump = { position0, nonce: ++nonce })} />
{/if}

<style>
  .muted { color: var(--muted); margin: 0; }
</style>
