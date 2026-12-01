<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The fragments of a digest as the engine reports them: number, 1-based start and end (inclusive), length and the
  // enzymes that cut them. A fragment that runs past the origin of a circular molecule says so in words.
  import PagedTable from "../rna/PagedTable.svelte";
  import { num, type Listed } from "./restrictionFormat";

  let { resultId, field, fragments }: { resultId: string; field: string; fragments: Listed<any> } = $props();

  const columns = [
    { label: "Fragment", cell: (f: any) => num(f.fragment), align: "right" as const },
    { label: "Start", cell: (f: any) => num(f.start), align: "right" as const },
    { label: "End", cell: (f: any) => num(f.end), align: "right" as const },
    { label: "Length (bp)", cell: (f: any) => num(f.length), align: "right" as const },
    { label: "Cut by", cell: (f: any) => (f.enzymes ?? []).join(", ") || "-" },
    { label: "Origin", cell: (f: any) => (f.wraps_origin ? "Spans the origin" : "-") },
  ];
</script>

<PagedTable
  label="Fragments" {resultId} {field} total={fragments.total} first={fragments.first} {columns}
  empty="No fragments: the sequence is not cut."
/>
