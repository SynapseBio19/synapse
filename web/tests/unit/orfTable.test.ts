// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { CSV_HEADER, filterOrfs, incompleteCsvMessage, orfsToCsv, sortOrfs, type Orf } from "../../src/app/modules/orf/orfTable";

function orf(over: Partial<Orf>): Orf {
  return {
    key: "", rank: 1, strand: "+", frame: 1, start: 0, stop: 74, length: 75, protein_length: 24,
    start_codon: "ATG", stop_codon: "TAA", status: "Complete", genetic_code: 11, ...over,
  };
}

// The first ranks of pUC19 with genetic code 11 (engine data, 0-based), plus two partial ORFs.
const ORFS: Orf[] = [
  orf({ key: "--3:1625-2485", rank: 1, strand: "-", frame: -3, start: 1625, stop: 2485, length: 861, protein_length: 286 }),
  orf({ key: "+3:185-541", rank: 2, strand: "+", frame: 3, start: 185, stop: 541, length: 357, protein_length: 118 }),
  orf({ key: "--1:145-468", rank: 3, strand: "-", frame: -1, start: 145, stop: 468, length: 324, protein_length: 107, stop_codon: "TAG" }),
  orf({ key: "+1:2640-2720", rank: 16, strand: "+", frame: 1, start: 2640, stop: 2720, length: 81, protein_length: 26, stop_codon: "TGA" }),
  orf({ key: "+2:10-99", rank: 18, strand: "+", frame: 2, start: 10, stop: 99, length: 90, protein_length: 30, status: "Partial - Missing Stop", stop_codon: "" }),
  orf({ key: "--2:5-94", rank: 19, strand: "-", frame: -2, start: 5, stop: 94, length: 90, protein_length: 30, status: "Partial - Missing Start" }),
];

describe("orfsToCsv", () => {
  it("writes the exact header and 1-based coordinates", () => {
    const lines = orfsToCsv(ORFS, 2686).split("\n");
    expect(lines[0]).toBe(
      "rank,strand,frame,start,end,crosses_origin,length_bp,length_aa,start_codon,stop_codon,genetic_code,status",
    );
    expect(CSV_HEADER).toBe(lines[0]);
    expect(lines[1]).toBe("1,-,-3,1626,2486,false,861,286,ATG,TAA,11,Complete");
    expect(lines[4]).toBe("16,+,1,2641,35,true,81,26,ATG,TGA,11,Complete");
  });
  it("writes plain integers without grouping and ends with a newline", () => {
    const csv = orfsToCsv([ORFS[0]], 2686);
    expect(csv).not.toContain("1,626");
    expect(csv.endsWith("\n")).toBe(true);
    expect(csv.split("\n")).toHaveLength(3);
  });
  it("quotes fields that contain a comma or a quote", () => {
    const odd = orf({ rank: 5, status: 'Partial, "odd"' });
    expect(orfsToCsv([odd], 100).split("\n")[1]).toMatch(/,"Partial, ""odd"""$/);
  });
});

describe("filterOrfs", () => {
  it("keeps every partial status when filtering by Partial (prefix of the engine's status)", () => {
    const kept = filterOrfs(ORFS, { status: "Partial" });
    expect(kept.map((o) => o.status)).toEqual(["Partial - Missing Stop", "Partial - Missing Start"]);
    expect(filterOrfs(ORFS, { status: "Complete" })).toHaveLength(4);
  });
  it("filters by strand, frame and minimum length", () => {
    expect(filterOrfs(ORFS, { strand: "-" }).map((o) => o.rank)).toEqual([1, 3, 19]);
    expect(filterOrfs(ORFS, { frame: -3 }).map((o) => o.rank)).toEqual([1]);
    expect(filterOrfs(ORFS, { minLength: 324 }).map((o) => o.rank)).toEqual([1, 2, 3]);
    expect(filterOrfs(ORFS, { strand: "+", minLength: 90 }).map((o) => o.rank)).toEqual([2, 18]);
  });
  it("matches text against the displayed values, case-insensitively", () => {
    expect(filterOrfs(ORFS, { text: "tag" }).map((o) => o.rank)).toEqual([3]);
    expect(filterOrfs(ORFS, { text: "1,626" }, 2686).map((o) => o.rank)).toEqual([1]);
    expect(filterOrfs(ORFS, { text: "1626" }, 2686).map((o) => o.rank)).toEqual([1]);
    expect(filterOrfs(ORFS, { text: "missing stop" }).map((o) => o.rank)).toEqual([18]);
    expect(filterOrfs(ORFS, { text: "  " })).toHaveLength(ORFS.length);
  });
  it("does not change its input", () => {
    const copy = [...ORFS];
    filterOrfs(ORFS, { strand: "+" });
    expect(ORFS).toEqual(copy);
  });
});

describe("sortOrfs", () => {
  it("sorts by rank, length and start in both directions", () => {
    expect(sortOrfs(ORFS, "rank", "desc").map((o) => o.rank)).toEqual([19, 18, 16, 3, 2, 1]);
    expect(sortOrfs(ORFS, "length", "asc").map((o) => o.rank)).toEqual([16, 18, 19, 3, 2, 1]);
    expect(sortOrfs(ORFS, "start", "asc").map((o) => o.rank)).toEqual([19, 18, 3, 2, 1, 16]);
  });
  it("sorts frames in lane order +1 +2 +3 −1 −2 −3, ties by rank", () => {
    expect(sortOrfs(ORFS, "frame", "asc").map((o) => o.frame)).toEqual([1, 2, 3, -1, -2, -3]);
    expect(sortOrfs(ORFS, "frame", "desc").map((o) => o.frame)).toEqual([-3, -2, -1, 3, 2, 1]);
  });
  it("returns a new array", () => {
    const sorted = sortOrfs(ORFS, "rank", "asc");
    expect(sorted).not.toBe(ORFS);
    expect(sorted.map((o) => o.rank)).toEqual([1, 2, 3, 16, 18, 19]);
  });
});

describe("incompleteCsvMessage", () => {
  it("refuses a CSV that would hold fewer ORFs than the search found", () => {
    expect(incompleteCsvMessage(500, 781)).toBe(
      "The CSV was not written: only 500 of 781 ORFs could be loaded from the engine. Run the search again and export again.",
    );
    expect(incompleteCsvMessage(17, 17)).toBeNull();
  });
});
