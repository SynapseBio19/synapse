// SPDX-License-Identifier: AGPL-3.0-or-later
// core.api passes an empty sequence, and so records no input checksum, for the variant results, the mutation report,
// a BLAST search resumed by its request ID and the literature search.
const VARIANT_MODULES = new Set(["variant", "variant_filter", "variant_comparison"]);

/** The sentence Method & limits shows when a result has no input checksum. */
export function noChecksumReason(module: string): string {
  if (VARIANT_MODULES.has(module)) return "None: the input is a set of variants, not a sequence.";
  if (module === "literature") return "None: the input is a search query, not a sequence.";
  if (module === "blast") return "None: this result was collected by its request ID, without the query sequence.";
  return "None: this result reads no single input sequence.";
}
