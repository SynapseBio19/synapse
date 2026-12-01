// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import {
  ampliconText, conditionsConfig, parseTarget, regionText, siteLine, specificityLabel, targetText, tmText,
} from "../../src/app/modules/primer/primerFormat";
import fixture from "./primer-engine-fixture.json";

describe("parseTarget", () => {
  it("reads the 1-based inclusive start-end in the forms people type", () => {
    expect(parseTarget("396–447")).toEqual({ start: 396, end: 447 });
    expect(parseTarget("396-447")).toEqual({ start: 396, end: 447 });
    expect(parseTarget(" 396 to 447 ")).toEqual({ start: 396, end: 447 });
    expect(parseTarget("1,200 – 2,000")).toEqual({ start: 1200, end: 2000 });
  });
  it("an empty field is the complete sequence; an open end or start is the engine's default", () => {
    expect(parseTarget("")).toEqual({ start: null, end: null });
    expect(parseTarget("  ")).toEqual({ start: null, end: null });
    expect(parseTarget("396–")).toEqual({ start: 396, end: null });
    expect(parseTarget("–447")).toEqual({ start: null, end: 447 });
  });
  it("anything else is refused with the format", () => {
    for (const text of ["396", "abc", "3.5–7", "1–2–3", "396–four"]) {
      expect(parseTarget(text), text).toEqual({ error: "Enter the target as start–end, for example 396–447 (1-based, inclusive)." });
    }
  });
});

describe("display conversions", () => {
  it("the viewer's 0-based range is typed as 1-based start–end", () => {
    expect(targetText(395, 446)).toBe("396–447");
  });
  it("positions are shown from the engine's 0-based start and exclusive end", () => {
    expect(regionText([95, 395])).toBe("96–395");
    expect(ampliconText({ amplicon_start: 379, amplicon_end: 466 })).toBe("380–466");
  });
  it("a site is listed as the terminal lists it", () => {
    const site = fixture.sites.sites[0];
    expect(siteLine(site)).toBe(`Position ${site.site_start + 1}–${site.site_end} ${site.site_sequence} (cut after ${site.top_cut})`);
  });
  it("Tm has two decimals, as the terminal prints it", () => {
    expect(tmText(60.3517)).toBe("60.35");
    expect(tmText(63.4304)).toBe("63.43");
  });
  it("the specificity label is the terminal's three states", () => {
    expect(specificityLabel({ specificity_screened: false }, { specificity_hits: [] })).toBe("NOT SCREENED");
    expect(specificityLabel({ specificity_screened: true }, { specificity_hits: [{}, {}] })).toBe("2 HIT(S)");
    expect(specificityLabel({ specificity_screened: true }, { specificity_hits: [] })).toBe("SCREENED — NO SIGNIFICANT HITS");
  });
});

describe("conditionsConfig", () => {
  const form = { sodium: "50", magnesium: "1.5", dntp: "0.2", primerNM: "250" };
  it("sends the numbers typed, and the Tm model for a design", () => {
    expect(conditionsConfig(form, "wallace")).toEqual({
      config: { tm_method: "wallace", thermodynamics: { sodium_mM: 50, magnesium_mM: 1.5, dntp_mM: 0.2, primer_nM: 250 } },
    });
  });
  it("a single primer takes the conditions only", () => {
    expect(conditionsConfig(form, null)).toEqual({ config: { sodium_mM: 50, magnesium_mM: 1.5, dntp_mM: 0.2, primer_nM: 250 } });
  });
  it("an empty field keeps the engine's default (it is left out)", () => {
    expect(conditionsConfig({ ...form, magnesium: " " }, null)).toEqual({ config: { sodium_mM: 50, dntp_mM: 0.2, primer_nM: 250 } });
  });
  it("a value that is not a number is named", () => {
    expect(conditionsConfig({ ...form, dntp: "abc" }, null)).toEqual({ error: "dNTPs must be a number." });
    expect(conditionsConfig({ ...form, sodium: "Infinity" }, null)).toEqual({ error: "Na+ / salt must be a number." });
  });
});
