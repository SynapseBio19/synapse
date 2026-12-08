// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { noChecksumReason } from "../../src/app/components/checksumReason";

describe("noChecksumReason", () => {
  it("names a set of variants for the variant results", () => {
    for (const module of ["variant", "variant_filter", "variant_comparison"]) {
      expect(noChecksumReason(module)).toBe("None: the input is a set of variants, not a sequence.");
    }
  });

  it("names a search query for literature", () => {
    expect(noChecksumReason("literature")).toBe("None: the input is a search query, not a sequence.");
  });

  it("names the request ID for a resumed BLAST search", () => {
    expect(noChecksumReason("blast")).toBe("None: this result was collected by its request ID, without the query sequence.");
  });

  it("has a neutral sentence for any other result", () => {
    expect(noChecksumReason("mutation_report")).toBe("None: this result reads no single input sequence.");
  });
});
