<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Mutation Statistics": the terminal's 16 fields (`last_result.statistics`, with its formats). After a coding run
  // the terminal's statistics are the ones recomputed for that coding run; `data` is the comparison it shows.
  import { formatInt } from "../../format/numbers";
  import ProteinFields from "../protein/ProteinFields.svelte";
  import type { Row } from "../protein/proteinFormat";
  import { percentText, perKb, ratioText, signedBp, type MutationStatistics } from "./mutationFormat";

  let { statistics, identity, similarity }: { statistics: MutationStatistics; identity: number; similarity: number } = $props();

  const rows = $derived<Row[]>([
    ["Total mutations", formatInt(statistics.total_mutations)],
    ["Alignment identity", percentText(identity)],
    ["Sequence similarity", percentText(similarity)],
    ["SNPs", formatInt(statistics.snps)],
    ["Insertions", formatInt(statistics.insertions)],
    ["Deletions", formatInt(statistics.deletions)],
    ["Transitions", formatInt(statistics.transitions)],
    ["Transversions", formatInt(statistics.transversions)],
    ["Ti/Tv ratio", ratioText(statistics.transition_transversion_ratio)],
    ["Net length change", signedBp(statistics.net_length_change)],
    ["Mutation density", perKb(statistics.mutation_density_per_kb)],
    ["Synonymous", formatInt(statistics.synonymous)],
    ["Missense", formatInt(statistics.missense)],
    ["Nonsense", formatInt(statistics.nonsense)],
    ["Frameshifts", formatInt(statistics.frameshifts)],
    ["In-frame indels", formatInt(statistics.in_frame_indels)],
  ]);
</script>

<ProteinFields title="Mutation statistics" {rows} />
