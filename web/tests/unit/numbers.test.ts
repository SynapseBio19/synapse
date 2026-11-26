// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { formatBp, formatInt, formatPercent } from "../../src/app/format/numbers";

describe("number formatting (en-US)", () => {
  it("formats base pairs with grouping", () => {
    expect(formatBp(2686)).toBe("2,686 bp");
    expect(formatBp(0)).toBe("0 bp");
  });
  it("formats percentages with two digits by default", () => {
    expect(formatPercent(50.63291139)).toBe("50.63 %");
    expect(formatPercent(100)).toBe("100.00 %");
    expect(formatPercent(24.8324, 1)).toBe("24.8 %");
  });
  it("groups integers", () => {
    expect(formatInt(4641652)).toBe("4,641,652");
    expect(formatInt(12)).toBe("12");
  });
});
