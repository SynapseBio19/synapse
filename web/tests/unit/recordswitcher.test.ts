// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import RecordSwitcher from "../../src/app/components/RecordSwitcher.svelte";
import type { RecordInfo } from "../../src/app/state/session.svelte";

afterEach(cleanup);

const base: RecordInfo = {
  index: 0, identifier: "r", description: "", length: 2686, topology: "linear", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0,
  sha256: "x", source_name: "f",
};

function optionTexts(records: RecordInfo[]): string[] {
  render(RecordSwitcher, { records, selected: records[0], onSelect: () => {} });
  return screen.getAllByRole("option").map((o) => o.textContent ?? "");
}

describe("RecordSwitcher labels", () => {
  it("shows bp and the alphabet for nucleotide records with en-US grouping", () => {
    expect(optionTexts([base])).toEqual(["r · 2,686 bp · linear · DNA"]);
  });

  it("shows aa for protein records", () => {
    expect(optionTexts([{ ...base, alphabet: "PROTEIN", length: 70 }])).toEqual(["r · 70 aa · linear · PROTEIN"]);
  });

  it("labels INVALID and AMBIGUOUS records by their type evidence", () => {
    expect(
      optionTexts([
        { ...base, alphabet: "", type_evidence: "INVALID" },
        { ...base, index: 1, alphabet: "", type_evidence: "AMBIGUOUS" },
      ]),
    ).toEqual(["r · 2,686 bp · linear · invalid symbols", "r · 2,686 bp · linear · type not determined"]);
  });
});
