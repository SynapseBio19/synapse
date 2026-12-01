<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Protein Overview": the terminal's overview (_print_protein_overview). Every value is the engine's.
  import { formatInt } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import ProteinFields from "./ProteinFields.svelte";
  import { compositionRows, inputRows, keyPropertyRows, qualityRows, type ProteinData, type Row } from "./proteinFormat";

  let { view, identifier }: { view: ResultView; identifier: string } = $props();
  const data = $derived(view.data as unknown as ProteinData);
  const sequence = $derived(
    data.protein.total > data.protein.first.length
      ? `${data.protein.first}… (first ${formatInt(data.protein.first.length)} of ${formatInt(data.protein.total)} aa; the whole sequence is under Translation & Sequence)`
      : data.protein.first,
  );
  const protein = $derived<Row[]>([
    ["Length", `${formatInt(data.length)} aa`],
    ["Sequence", sequence],
    ...(data.translation ? [["Translation", data.translation.stop_found ? "Complete" : "Partial"] as Row] : []),
  ]);
  const level = $derived(data.interpretation.applicability.level);
</script>

<ProteinFields title="Input" rows={inputRows(data, identifier)} />
<ProteinFields title="Protein" rows={protein} />
<ProteinFields title="Sequence quality" rows={qualityRows(data)} />
<ProteinFields title="Key properties" rows={keyPropertyRows(data)} />
<ProteinFields title="Composition" rows={compositionRows(data)} />
<ProteinFields
  title="Analysis quality"
  rows={[["Applicability level", level], ["Reason", data.interpretation.applicability.reason]]}
  note={level === "STANDARD"
    ? "This overview contains sequence-level descriptors only."
    : "This is a qualitative applicability label, not a statistical confidence probability. This overview contains sequence-level descriptors only."}
/>
