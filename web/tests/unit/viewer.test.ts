// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  LruCache, MAX_COPY_BASES, hitCovers, WINDOW_BASES, fastaText, hitCountText, lineIndexOf, lineLabel, lineLayout, lineRange,
  markLine, rangeLabel, selectionToRange, visibleLines, windowOfLine,
} from "../../src/app/modules/sequence/viewer";

describe("lineLayout", () => {
  it("lays pUC19 (2,686 bases) out in lines of 60", () => {
    const layout = lineLayout(2686);
    expect(layout).toMatchObject({ lineWidth: 60, group: 10, lineCount: 45, totalLength: 2686 });
    expect(lineRange(layout, 0)).toEqual({ start0: 0, length: 60 });
    expect(lineRange(layout, 44)).toEqual({ start0: 2640, length: 46 });
  });

  it("has no partial last line when the length is a multiple of the width", () => {
    const layout = lineLayout(120);
    expect(layout.lineCount).toBe(2);
    expect(lineRange(layout, 1)).toEqual({ start0: 60, length: 60 });
  });

  it("handles other widths and an empty record", () => {
    expect(lineLayout(100, 50, 10).lineCount).toBe(2);
    expect(lineLayout(0).lineCount).toBe(0);
  });

  it("labels each line with its 1-based first base", () => {
    const layout = lineLayout(2686);
    expect(lineLabel(layout, 0)).toBe("1");
    expect(lineLabel(layout, 20)).toBe("1,201");
    expect(lineLabel(layout, 44)).toBe("2,641");
  });

  it("finds the line of a base", () => {
    const layout = lineLayout(2686);
    expect(lineIndexOf(layout, 0)).toBe(0);
    expect(lineIndexOf(layout, 59)).toBe(0);
    expect(lineIndexOf(layout, 60)).toBe(1);
    expect(lineIndexOf(layout, 2685)).toBe(44);
  });

  it("groups windows of whole lines, never above 20,000 bases", () => {
    expect(WINDOW_BASES).toBeLessThanOrEqual(20_000);
    expect(WINDOW_BASES % 60).toBe(0);
    const linesPerWindow = WINDOW_BASES / 60;
    expect(windowOfLine(0, 60)).toBe(0);
    expect(windowOfLine(linesPerWindow - 1, 60)).toBe(0);
    expect(windowOfLine(linesPerWindow, 60)).toBe(1);
  });
});

describe("visibleLines", () => {
  it("returns the lines in view plus the overscan", () => {
    expect(visibleLines(0, 20, 100, 2)).toEqual({ first: 0, last: 6 });
    expect(visibleLines(200, 20, 100, 2)).toEqual({ first: 8, last: 16 });
  });

  it("counts a partly visible line", () => {
    expect(visibleLines(10, 20, 100, 0)).toEqual({ first: 0, last: 5 });
  });

  it("clamps to the line count", () => {
    expect(visibleLines(10_000, 20, 100, 3, 45)).toEqual({ first: 44, last: 44 });
    expect(visibleLines(800, 20, 100, 3, 45)).toEqual({ first: 37, last: 44 });
    expect(visibleLines(0, 20, 100, 0, 3)).toEqual({ first: 0, last: 2 });
  });

  it("is empty without lines", () => {
    const none = visibleLines(0, 20, 100, 2, 0);
    expect(none.last).toBeLessThan(none.first);
  });
});

describe("selection", () => {
  it("orders anchor and focus", () => {
    expect(selectionToRange(395, 446)).toEqual({ start0: 395, end0Inclusive: 446 });
    expect(selectionToRange(446, 395)).toEqual({ start0: 395, end0Inclusive: 446 });
    expect(selectionToRange(7, 7)).toEqual({ start0: 7, end0Inclusive: 7 });
  });

  it("labels a range 1-based with en dash and grouping", () => {
    expect(rangeLabel(395, 446)).toBe("396–447");
    expect(rangeLabel(1200, 1259)).toBe("1,201–1,260");
    expect(rangeLabel(0, 0)).toBe("1–1");
  });
});

describe("fastaText", () => {
  it("writes the 1-based range in the header and wraps at 60", () => {
    const sequence = "ACGT".repeat(13);
    const text = fastaText("L09137.2", 395, 446, sequence);
    const lines = text.split("\n");
    expect(lines[0]).toBe(">L09137.2 396-447");
    expect(lines[1]).toBe(sequence.slice(0, 60));
    expect(lines[2]).toBe(sequence.slice(60));
    expect(text.endsWith("\n")).toBe(true);
  });

  it("bounds copy and download", () => {
    expect(MAX_COPY_BASES).toBeGreaterThanOrEqual(WINDOW_BASES);
  });
});

describe("hitCountText", () => {
  it("counts all hits", () => {
    expect(hitCountText(1, 1)).toBe("1 hit");
    expect(hitCountText(0, 0)).toBe("0 hits");
    expect(hitCountText(2, 2)).toBe("2 hits");
    expect(hitCountText(1234, 1234)).toBe("1,234 hits");
  });

  it("says N of M hits shown when rows or the search are capped", () => {
    expect(hitCountText(100, 5372)).toBe("100 of 5,372 hits shown");
    expect(hitCountText(10_000, 12_345)).toBe("10,000 of 12,345 hits shown");
    expect(hitCountText(1, 2)).toBe("1 of 2 hits shown");
  });
});

describe("markLine", () => {
  const hit = (start0: number, end0: number, strand: "+" | "-") => ({
    start_0based: start0, end_0based_inclusive: end0, strand,
  });

  it("marks the bases of the hits inside the line, by strand", () => {
    const marks = markLine([hit(2, 4, "+"), hit(3, 5, "-")], 0, 10, 100);
    expect(marks.plus.map(Number)).toEqual([0, 0, 1, 1, 1, 0, 0, 0, 0, 0]);
    expect(marks.minus.map(Number)).toEqual([0, 0, 0, 1, 1, 1, 0, 0, 0, 0]);
  });

  it("cuts hits at the line borders", () => {
    const next = markLine([hit(58, 62, "+")], 60, 60, 200);
    expect(next.plus.slice(0, 4).map(Number)).toEqual([1, 1, 1, 0]);
    const before = markLine([hit(58, 62, "+")], 0, 60, 200);
    expect(before.plus.slice(56).map(Number)).toEqual([0, 0, 1, 1]);
  });

  it("marks both ends of a hit across the origin", () => {
    const wrap = hit(97, 1, "+");
    const first = markLine([wrap], 0, 10, 100);
    expect(first.plus.map(Number)).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
    const last = markLine([wrap], 90, 10, 100);
    expect(last.plus.map(Number)).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 1, 1]);
  });
});

describe("hitCovers", () => {
  it("tests a position against a plain hit and one across the origin", () => {
    const plain = { start_0based: 10, end_0based_inclusive: 15, strand: "+" };
    expect([9, 10, 15, 16].map((p) => hitCovers(plain, p, 100))).toEqual([false, true, true, false]);
    const wrap = { start_0based: 97, end_0based_inclusive: 1, strand: "-" };
    expect([0, 1, 2, 96, 97, 99].map((p) => hitCovers(wrap, p, 100))).toEqual([true, true, false, false, true, true]);
  });
});

describe("LruCache", () => {
  it("drops the least recently used entry beyond its capacity", () => {
    const cache = new LruCache<number, string>(2);
    cache.set(1, "a");
    cache.set(2, "b");
    expect(cache.get(1)).toBe("a"); // 1 is now the newest
    cache.set(3, "c");
    expect(cache.has(2)).toBe(false);
    expect(cache.has(1)).toBe(true);
    expect(cache.has(3)).toBe(true);
    expect(cache.size).toBe(2);
  });

  it("holds 50 windows by default", () => {
    const cache = new LruCache<number, number>();
    for (let i = 0; i < 60; i++) cache.set(i, i);
    expect(cache.size).toBe(50);
    expect(cache.has(9)).toBe(false);
    expect(cache.has(10)).toBe(true);
  });
});
