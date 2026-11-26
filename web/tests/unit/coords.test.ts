// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { displayRange, formatRange, frameLabel } from "../../src/app/format/coords";

describe("displayRange (0-based engine coordinates to 1-based inclusive)", () => {
  it("converts an ORF inside the sequence", () => {
    expect(displayRange(1625, 2485, 2686)).toEqual({ start: 1626, end: 2486, wraps: false });
  });
  it("wraps an ORF that crosses the origin of a circular sequence", () => {
    expect(displayRange(2640, 2720, 2686)).toEqual({ start: 2641, end: 35, wraps: true });
  });
  it("keeps a stop on the last base inside the sequence", () => {
    expect(displayRange(2600, 2685, 2686)).toEqual({ start: 2601, end: 2686, wraps: false });
    expect(displayRange(2600, 2686, 2686)).toEqual({ start: 2601, end: 1, wraps: true });
  });
});

describe("display text", () => {
  it("formats a range with en-US grouping and an en dash", () => {
    expect(formatRange(displayRange(1625, 2485, 2686))).toBe("1,626–2,486");
    expect(formatRange(displayRange(2640, 2720, 2686))).toBe("2,641–35");
  });
  it("labels frames with a sign, using the minus sign for the reverse strand", () => {
    expect(frameLabel(-3)).toBe("−3");
    expect(frameLabel(1)).toBe("+1");
  });
});
