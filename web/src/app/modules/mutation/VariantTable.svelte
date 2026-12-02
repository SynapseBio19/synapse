<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // A list of variants of an engine result (the first 500 come with the result, the rest is read through `page`):
  // the terminal's one line per variant (`format_variant`), the type and FILTER, and the annotation when there is one.
  import PagedTable from "../rna/PagedTable.svelte";
  import type { Listing, VariantItem } from "./variantFormat";

  let { label, resultId, field, list, empty = "None.", reasons = false }: {
    label: string;
    resultId: string;
    field: string;
    list: Listing<VariantItem[]>;
    empty?: string;
    /** The filter failures list the reasons under each variant. */
    reasons?: boolean;
  } = $props();

  const COLUMNS = $derived([
    { label: "Variant", mono: true, cell: (v: VariantItem) => v.text },
    { label: "Type", cell: (v: VariantItem) => v.variant_type },
    { label: "FILTER", cell: (v: VariantItem) => v.filter_status },
    { label: "Gene", cell: (v: VariantItem) => v.gene ?? "-" },
    { label: "Consequence", cell: (v: VariantItem) => v.consequence ?? "-" },
    ...(reasons ? [{ label: "Reasons", cell: (v: VariantItem) => (v.reasons ?? []).join("; ") || "-" }] : []),
  ]);
</script>

<PagedTable {label} {resultId} {field} total={list.total} first={list.first} columns={COLUMNS} {empty} />
