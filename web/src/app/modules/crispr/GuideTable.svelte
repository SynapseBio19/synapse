<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The ranked guide candidates of the engine, in its rank order: the terminal's table (ID, guide, PAM, strand,
  // position, GC, score) with the PAM position, the modeled cut and the flags. The candidates beyond the first 500
  // stay in the worker and are read through `page`. No column holds a value the engine does not return.
  import PagedTable from "../rna/PagedTable.svelte";
  import type { ResultView } from "../../state/session.svelte";
  import { cutText, flagsText, gcText, positionText, scoreText, type GuideRow } from "./crisprFormat";

  let { view }: { view: ResultView } = $props();
  const candidates = $derived((view.data as any).candidates as { total: number; first: GuideRow[] });

  const columns = [
    { label: "#", cell: (_: GuideRow, i: number) => String(i + 1), align: "right" as const },
    { label: "ID", cell: (c: GuideRow) => c.candidate_id },
    { label: "Guide", cell: (c: GuideRow) => c.guide, mono: true },
    { label: "PAM", cell: (c: GuideRow) => c.pam, mono: true },
    { label: "Strand", cell: (c: GuideRow) => c.strand },
    { label: "Guide position", cell: (c: GuideRow) => positionText(c.guide_start, c.guide_end), align: "right" as const },
    { label: "PAM position", cell: (c: GuideRow) => positionText(c.pam_start, c.pam_end), align: "right" as const },
    { label: "Cut after", cell: (c: GuideRow) => cutText(c), align: "right" as const },
    { label: "GC", cell: (c: GuideRow) => gcText(c), align: "right" as const },
    { label: "Rank score", cell: (c: GuideRow) => scoreText(c), align: "right" as const },
    { label: "Flags", cell: (c: GuideRow) => flagsText(c) },
  ];
</script>

<PagedTable
  label="Ranked guide candidates" resultId={view.result_id} field="candidates"
  total={candidates.total} first={candidates.first} {columns} empty="No candidates."
/>
