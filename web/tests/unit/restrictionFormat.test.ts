// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  checkEnzymes, cutNotation, gelRows, interpretation, layoutLabels, parseEnzymeList, siteAngle, type EnzymeDatabase,
} from "../../src/app/modules/restriction/restrictionFormat";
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

describe("layoutLabels", () => {
  it("labels a site in the first lane that is free and omits the label when every lane is taken", () => {
    const lanes = layoutLabels([100, 110, 120, 130, 1000], 2000, 0.02, 3);
    expect(lanes).toEqual([0, 1, 2, null, 0]);
  });
  it("is not confused by the order of the input", () => {
    expect(layoutLabels([1000, 100], 2000, 0.02, 2)).toEqual([0, 0]);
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
