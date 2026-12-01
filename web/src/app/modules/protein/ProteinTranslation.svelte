<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Translation & Sequence": the terminal's translation context, codon translation and protein sequence
  // (_print_translation_and_sequence). The codon records and the sequence are read from the worker in windows.
  import { formatInt } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import PagedTable from "../rna/PagedTable.svelte";
  import ProteinApplicability from "./ProteinApplicability.svelte";
  import ProteinFields from "./ProteinFields.svelte";
  import ProteinSequence from "./ProteinSequence.svelte";
  import { CODON_COLUMNS, readingFrame, translationQualityRows, type ProteinData } from "./proteinFormat";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as unknown as ProteinData);
  const t = $derived(data.translation);
</script>

{#if t === null}
  <section class="block">
    <p class="plain">Translation context: Not supplied.</p>
    <p class="plain">Protein sequence was supplied directly.</p>
  </section>
{:else}
  <ProteinFields
    title="Translation"
    rows={[
      ["Reading frame", readingFrame(data)],
      ["First codon", t.start_codon ?? "N/A"],
      ["AUG at start", t.starts_with_aug ? "Yes" : "No"],
      ["Codons processed", formatInt(t.codons_processed)],
    ]}
  />
  <ProteinFields title="Translation quality" rows={translationQualityRows(t)} />
  <section class="block">
    <h3>Codon translation</h3>
    <PagedTable
      label="Codon translation" resultId={view.result_id} field="translation.codon_records"
      total={t.codon_records.total} first={t.codon_records.first} columns={CODON_COLUMNS}
    />
  </section>
{/if}
<ProteinSequence {view} />
<ProteinApplicability {data} />

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  .plain { margin: 0; font-size: 13px; }
</style>
