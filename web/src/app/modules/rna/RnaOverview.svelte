<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "RNA Overview": the terminal's compact overview (print_rna_overview). Every value is the engine's.
  import { frameLabel, strandLabel } from "../../format/coords";
  import { formatFixed, formatInt, formatPercent } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import RnaFields from "./RnaFields.svelte";
  import { orfName, qualityStatus, type RnaData } from "./rnaFormat";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as unknown as RnaData);
  const orf = $derived(data.source_label === "Selected ORF" ? data.selected_orf : null);

  const context = $derived<[string, string][]>(
    orf
      ? [
          ["Source", data.source_label],
          ["ORF", orfName(orf.rank)],
          ["ORF length", `${formatInt(data.length)} bp`],
          ["Strand", strandLabel(orf.strand)],
          ["Reading frame", frameLabel(orf.frame)],
          ["ORF status", orf.status],
          ["Analysis scope", "Selected ORF"],
        ]
      : [
          ["Source", data.source_label],
          ["Sequence length", `${formatInt(data.length)} bp`],
          ["Selected ORF", "None"],
          ["Analysis scope", "Entire DNA sequence"],
        ],
  );
</script>

<RnaFields title="Input context" rows={[...context, ["RNA length", `${formatInt(data.summary.length)} nt`]]} />
<RnaFields
  title="Composition"
  rows={[
    ["GC content", formatPercent(data.summary.gc_content)],
    ["AU content", formatPercent(data.summary.au_content)],
    ["Complexity", formatFixed(data.summary.complexity, 3)],
  ]}
/>
<RnaFields
  title="Sequence quality"
  rows={[
    ["Ambiguous bases", formatInt(data.summary.ambiguous_count)],
    ["Invalid symbols", formatInt(data.summary.invalid_count)],
    ["Status", qualityStatus(data.quality, false)],
  ]}
/>
<RnaFields
  title="Coding landscape"
  rows={[
    ["AUG starts", formatInt(data.summary.start_count)],
    ["Stop codons", formatInt(data.summary.stop_count)],
  ]}
/>
<RnaFields
  title="Feature screening"
  rows={[
    ["Feature score", `${data.feature_score.score}/100`],
    ["Classification", data.feature_score.classification],
  ]}
  note="This overview is sequence-level analysis. It does not establish biological function."
/>
