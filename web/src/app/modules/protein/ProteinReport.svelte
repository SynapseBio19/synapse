<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Complete Protein Report": the terminal's eight sections (_print_complete_protein_report).
  import { formatFixed, formatInt } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import ProteinFields from "./ProteinFields.svelte";
  import {
    compositionRows, extinctionRows, inputRows, interpretationRows, keyPropertyRows, qualityRows, readingFrame,
    type ProteinData, type Row,
  } from "./proteinFormat";

  let { view, identifier }: { view: ResultView; identifier: string } = $props();
  const data = $derived(view.data as unknown as ProteinData);
  const t = $derived(data.translation);
  const protein = $derived(
    data.protein.total > data.protein.first.length
      ? `${data.protein.first}… (first ${formatInt(data.protein.first.length)} of ${formatInt(data.protein.total)} aa)`
      : data.protein.first,
  );
  const translation = $derived<Row[]>(
    t === null
      ? [["Translation context", "Not supplied"], ["Protein sequence", protein]]
      : [
          ["Reading frame", readingFrame(data)],
          ["Start codon", t.start_codon ?? "Not detected"],
          ["Stop codon", t.stop_found && t.stop_codon ? t.stop_codon : "Not detected"],
          ["Complete endpoint", t.stop_found ? "Yes" : "No"],
          ["Translation status", t.stop_found ? "Complete" : "Partial"],
          ["Trailing nucleotides", formatInt(t.trailing_nucleotides)],
          ["Protein sequence", protein],
        ],
  );
  const abundant = $derived(data.interpretation.most_abundant);
  const composition = $derived<Row[]>([
    ...compositionRows(data),
    ...(abundant
      ? [
          ["Most abundant residue", `${abundant.residue} (${data.amino_acids[abundant.residue].name})`] as Row,
          ["Occurrences", formatInt(abundant.count)] as Row,
        ]
      : []),
  ]);
  const s = $derived(data.secondary_structure);
</script>

<ProteinFields title="1. Input" rows={inputRows(data, identifier)} />
<ProteinFields title="2. Translation" rows={translation} />
<ProteinFields title="3. Sequence quality" rows={qualityRows(data)} />
<ProteinFields title="4. Composition" rows={composition} />
<ProteinFields title="5. Physicochemistry" rows={[...keyPropertyRows(data), ...interpretationRows(data)]} />
<ProteinFields
  title="6. Structural screening"
  rows={[
    ["Helix propensity", formatFixed(s.helix, 3)],
    ["Turn propensity", formatFixed(s.turn, 3)],
    ["Sheet propensity", formatFixed(s.sheet, 3)],
    ["TM-like regions", formatInt(data.transmembrane_domains.total)],
    ["Signal peptide", data.signal_peptide.predicted ? "Possible" : "Not detected"],
    ["Structural method", "Sequence-level heuristics"],
  ]}
/>
<ProteinFields title="7. Extinction coefficient" rows={extinctionRows(data)} />
<ProteinFields
  title="8. Interpretation"
  rows={[
    ["Applicability level", data.interpretation.applicability.level],
    ["Reason", data.interpretation.applicability.reason],
  ]}
  note="All predictions are sequence-level descriptors or heuristics. They do not establish biological function, experimental stability, 3D structure, cellular localization or biological activity."
/>
