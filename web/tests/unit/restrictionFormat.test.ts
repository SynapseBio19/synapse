// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  checkEnzymes, cutNotation, fragmentEnds, gelRows, interpretation, parseEnzymeList, siteAngle, type EnzymeDatabase,
} from "../../src/app/modules/restriction/restrictionFormat";
import {
  boxesIntersect, CIRCLE, circularLayout, labelWidth, linearLayout, linearX, type Box, type Placed,
} from "../../src/app/modules/restriction/mapLayout";
import engine from "./restriction-engine-fixture.json";

// The engine's own enzyme database (bridge enzymes(), written by gen_restriction_fixture.py).
const DB = engine.enzymes as unknown as EnzymeDatabase;
const TYPE_II = DB.type_ii.map((e) => e.name);

describe("parseEnzymeList", () => {
  it("splits at commas, trims, drops empty items and repeats, as the terminal does", () => {
    expect(parseEnzymeList("EcoRI, HindIII ,,EcoRI")).toEqual(["EcoRI", "HindIII"]);
    expect(parseEnzymeList("  ")).toEqual([]);
  });
});

describe("checkEnzymes", () => {
  it("accepts a typed list of Type II names", () => {
    expect(checkEnzymes("EcoRI,HindIII", DB, { typeIIS: false, all: true })).toEqual({ names: ["EcoRI", "HindIII"], error: null });
  });
  it("ALL (any case) is every Type II enzyme of the database where the terminal allows it", () => {
    expect(checkEnzymes("all", DB, { typeIIS: false, all: true }).names).toEqual(TYPE_II);
    expect(checkEnzymes("ALL", DB, { typeIIS: true, all: false }).error).toBe("Unknown enzyme(s): ALL");
  });
  it("names the unknown enzymes with the terminal's words; a Type IIS name is unknown unless it is allowed", () => {
    expect(checkEnzymes("EcoRI,Foo,Bar", DB, { typeIIS: false, all: true }).error).toBe("Unknown enzyme(s): Foo, Bar");
    expect(checkEnzymes("BsaI", DB, { typeIIS: false, all: true }).error).toBe("Unknown enzyme(s): BsaI");
    expect(checkEnzymes("BsaI,EcoRI", DB, { typeIIS: true, all: false })).toEqual({ names: ["BsaI", "EcoRI"], error: null });
  });
  it("needs at least one enzyme", () => {
    expect(checkEnzymes("", DB, { typeIIS: true, all: false }).error).toBe("Please select at least 1 enzyme(s).");
  });
});

describe("cutNotation", () => {
  it("is the engine's cut offsets as the terminal prints them: (top/bottom)", () => {
    const bsai = DB.type_iis.find((e) => e.name === "BsaI")!;
    expect(cutNotation(bsai.cut_offsets!)).toBe(`(${bsai.cut_offsets![0]}/${bsai.cut_offsets![1]})`);
  });
});

describe("interpretation", () => {
  it("is chosen from the engine's cut count and topology, in the terminal's words", () => {
    expect(interpretation(0, "circular")).toBe("No selected restriction enzyme cuts the sequence.");
    expect(interpretation(2, "circular")).toBe("Circular DNA: the number of fragments equals the number of distinct physical cut boundaries.");
    expect(interpretation(2, "linear")).toBe("Linear DNA: n distinct internal cut boundaries produce n + 1 fragments.");
  });
});

describe("siteAngle", () => {
  it("puts base 1 at the top and runs clockwise", () => {
    expect(siteAngle(1, 100)).toBeCloseTo(0);
    expect(siteAngle(26, 100)).toBeCloseTo(Math.PI / 2);
  });
});

describe("gelRows", () => {
  it("draws larger fragments nearer the well and keeps the order of the engine's bands", () => {
    const rows = gelRows([{ size: 2635 }, { size: 51 }], 20, 200);
    expect(rows[0]).toBeLessThan(rows[1]);
    expect(rows[0]).toBe(20);
    expect(rows[1]).toBe(220);
  });
  it("puts a single band in the middle of the lane", () => {
    expect(gelRows([{ size: 500 }], 20, 200)).toEqual([120]);
  });
  it("places equal sizes on one row", () => {
    expect(gelRows([{ size: 100 }, { size: 100 }], 0, 100)).toEqual([50, 50]);
  });
});

const ANALYSIS = engine.analysis.data as any;
const MCS = engine.mcs_sites as { enzyme: string; site_position: number }[];
const LENGTH = 2686;
const text = (s: { enzyme: string; site_position: number }) => `${s.enzyme} ${s.site_position.toLocaleString("en-US")}`;

function noOverlaps(placed: (Placed | null)[]) {
  const boxes = placed.filter((p): p is Placed => p !== null).map((p) => p.box);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(boxesIntersect(boxes[i], boxes[j])).toBe(false);
  return boxes;
}

describe("boxesIntersect", () => {
  it("is true only for boxes that share area", () => {
    const a: Box = { x0: 0, y0: 0, x1: 10, y1: 10 };
    expect(boxesIntersect(a, { x0: 5, y0: 5, x1: 15, y1: 15 })).toBe(true);
    expect(boxesIntersect(a, { x0: 10, y0: 0, x1: 20, y1: 10 })).toBe(false);
    expect(boxesIntersect(a, { x0: 20, y0: 20, x1: 30, y1: 30 })).toBe(false);
  });
});

describe("circularLayout", () => {
  const items = (sites: typeof MCS) => sites.map((s) => ({ text: text(s), angle: siteAngle(s.site_position, LENGTH) }));
  it("pUC19 EcoRI + HindIII: both labels are placed and their boxes do not intersect", () => {
    const placed = circularLayout(items(MCS.filter((s) => ["EcoRI", "HindIII"].includes(s.enzyme) && s.site_position !== 448)));
    expect(placed).toHaveLength(2);
    expect(placed.every((p) => p !== null)).toBe(true);
    noOverlaps(placed);
  });
  it("the dense cloning-site set of the engine (every Type II site between 396 and 454): all labels placed, no two boxes intersect", () => {
    expect(MCS.length).toBeGreaterThan(10);
    const placed = circularLayout(items(MCS));
    expect(placed.every((p) => p !== null)).toBe(true);
    const boxes = noOverlaps(placed);
    for (const b of boxes) expect(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= CIRCLE.size && b.y1 <= CIRCLE.size).toBe(true);
    // The box is as wide as the text estimate says.
    expect(placed[0]!.box.x1 - placed[0]!.box.x0).toBeCloseTo(labelWidth(text(MCS[0])));
  });
  it("the input order is kept", () => {
    const placed = circularLayout(items([MCS[3], MCS[0]]));
    expect(placed[0]!.text).toBe(text(MCS[3]));
    expect(placed[1]!.text).toBe(text(MCS[0]));
  });
});

describe("linearLayout", () => {
  const items = (sites: typeof MCS) => sites.map((s) => ({ text: text(s), x: linearX(s.site_position, LENGTH) }));
  it("the dense set stacks without intersecting boxes; a lone site sits in the first lane", () => {
    const placed = linearLayout(items(MCS));
    noOverlaps(placed);
    expect(placed.filter((p) => p !== null).length).toBeGreaterThan(5);
    const lone = linearLayout(items([MCS[0]]));
    expect(lone[0]!.lane).toBe(0);
  });
});

describe("fragmentEnds", () => {
  const sites = ANALYSIS.restriction_map.first as any[];
  const cuts = ANALYSIS.digest.cuts.first as any[];
  const lookup = { length: LENGTH, database: DB, sites, cuts };
  const fragments = ANALYSIS.digest.fragments.first as any[];
  const overhang = (name: string) => sites.find((s) => s.enzyme === name).overhang_sequence;

  it("the 51-bp fragment of EcoRI + HindIII has the engine's cut enzymes and overhangs at its ends", () => {
    expect(fragments[0].length).toBe(51);
    expect(fragmentEnds(fragments[0], lookup)).toEqual({
      left: `EcoRI, 5′ overhang ${overhang("EcoRI")}`, right: `HindIII, 5′ overhang ${overhang("HindIII")}`,
    });
  });
  it("the fragment across the origin starts at the HindIII cut and ends at the EcoRI cut", () => {
    expect(fragmentEnds(fragments[1], lookup)).toEqual({
      left: `HindIII, 5′ overhang ${overhang("HindIII")}`, right: `EcoRI, 5′ overhang ${overhang("EcoRI")}`,
    });
  });
  it("without map data the overhang sequence is not reported (never derived)", () => {
    expect(fragmentEnds(fragments[0], { ...lookup, sites: [] }).left).toBe("EcoRI, 5′ overhang (sequence not reported)");
  });
  it("a Type IIS end carries the overhang of the engine's cut record", () => {
    const run = engine.type_iis.data as any;
    const ends = fragmentEnds(run.fragments.first[0], { length: LENGTH, database: DB, sites: [], cuts: run.type_iis_cuts.first });
    expect(ends.right).toBe(`BsaI, 5′ overhang ${run.type_iis_cuts.first[0].cut_info.overhang}`);
  });
  it("the ends of a linear molecule are its own ends; anything else the engine does not name is 'not reported'", () => {
    const linear = engine.linear.data as any;
    expect(fragmentEnds(linear.fragments.first[0], { length: LENGTH, database: DB, sites: [], cuts: linear.cuts.first }).left).toBe("Sequence start");
    expect(fragmentEnds({ start_0based: 5, end_0based_exclusive: 9, cut_events: [] }, lookup)).toEqual({ left: "not reported", right: "not reported" });
  });
});
