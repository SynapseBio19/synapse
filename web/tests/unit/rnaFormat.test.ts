// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { orfName, qualityStatus, region, signed, sourceLine } from "../../src/app/modules/rna/rnaFormat";

describe("RNA display helpers", () => {
  it("the source line names the selected ORF with its 1-based range, or the whole record", () => {
    const orf = { rank: 1, strand: "-", frame: -3, start: 1625, stop: 2485 };
    expect(sourceLine({ source_label: "Selected ORF", selected_orf: orf }, 2686)).toBe(
      "Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)",
    );
    expect(sourceLine({ source_label: "Selected DNA", selected_orf: null }, 2686)).toBe(
      "Analyzed: Selected DNA (whole record)",
    );
  });

  it("an ORF across the origin of a circular record shows the wrapped range", () => {
    const orf = { rank: 16, strand: "+", frame: 1, start: 2640, stop: 2720 };
    expect(sourceLine({ source_label: "Selected ORF", selected_orf: orf }, 2686)).toBe(
      "Analyzed: Selected ORF (ORF 16, +1, 2,641–35)",
    );
  });

  it("names an ORF as the terminal does", () => {
    expect(orfName(1)).toBe("ORF-001");
    expect(orfName(42)).toBe("ORF-042");
    expect(orfName(1234)).toBe("ORF-1234");
  });

  it("the status label follows the engine's booleans (overview and report wording)", () => {
    const clean = { valid: true, ambiguous_count: 0 };
    expect(qualityStatus(clean, false)).toBe("VALID - Unambiguous");
    expect(qualityStatus(clean, true)).toBe("VALID - Unambiguous RNA");
    expect(qualityStatus({ valid: true, ambiguous_count: 2 }, false)).toBe("VALID - IUPAC ambiguity");
    expect(qualityStatus({ valid: true, ambiguous_count: 2 }, true)).toBe("VALID - IUPAC ambiguity present");
    expect(qualityStatus({ valid: false, ambiguous_count: 2 }, false)).toBe("INVALID");
    expect(qualityStatus({ valid: false, ambiguous_count: 0 }, true)).toBe("INVALID");
  });

  it("signed numbers carry their sign (minus sign for negatives)", () => {
    expect(signed(0.04491725768321513, 3)).toBe("+0.045");
    expect(signed(-0.01, 3)).toBe("−0.010");
    expect(signed(0, 3)).toBe("+0.000");
  });

  it("the engine's 1-based inclusive region is shown as it is, with an en dash and grouping", () => {
    expect(region(141, 163)).toBe("141–163");
    expect(region(1, 1_234)).toBe("1–1,234");
  });
});
