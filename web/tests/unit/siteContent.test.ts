// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
// jsdom: the markdown processor of the site build resolves its browser variant under this test setup, which needs a DOM.
// The site's content files against their sources: every claim's quote is in its source document, and its numbers are in the quote.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CRISPR_LIMITS, TOOLS } from "../../src/site/content/tools";
import { NOT_VALIDATED, VALIDATION, type Claim } from "../../src/site/content/validation";
import { renderGuide } from "../../src/site/guide";
import { claimProblems, normalizeSpace } from "../build/siteChecks";

const repoFile = (path: string): string => readFileSync(`../${path}`, "utf-8");

describe("VALIDATION claims", () => {
  it("has the claims the validation page needs", () => {
    const values = VALIDATION.map((claim) => claim.value);
    for (const expected of ["69/69", "4,250 of 4,250", "29 of 29", "11 of 11", "1,489 identical and 11 equivalent of 1,500", "1,186 of 1,186", "399 of 400", "27/27"]) {
      expect(values, expected).toContain(expected);
    }
    expect(VALIDATION.some((claim) => claim.value.includes("2,916") && claim.value.includes("0.0032"))).toBe(true);
  });

  for (const claim of VALIDATION) {
    it(`finds the quote and the caveat of "${claim.label}" (${claim.value}) in their sources, with their numbers`, () => {
      expect(claimProblems(claim, repoFile)).toEqual([]);
    });
  }

  it("has no duplicate labels, names the reference in every label and puts every caveat in a plain sentence or two", () => {
    const labels = VALIDATION.map((claim) => claim.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const claim of VALIDATION) expect(claim.caveat.text, claim.label).toMatch(/^[A-Z0-9].*[.)]$/s);
  });

  it("says of the ExPASy check that Synapse's probes inferred the weights, and of the E. coli check which CDS were counted and that only sensitivity is measured", () => {
    const label = (part: string) => VALIDATION.find((claim) => claim.label.includes(part))!;
    const expasy = label("ExPASy").caveat.text;
    expect(expasy).toContain("inferred from queries with 420 synthetic probes");
    expect(expasy).not.toMatch(/derived/i);
    const coli = label("E. coli").caveat.text;
    expect(coli).toContain("single-segment");
    expect(coli).toMatch(/not pseudogenes|non-pseudo/);
    expect(coli).toMatch(/only sensitivity|sensitivity only/i);
  });

  it("says in the labels what was compared with what", () => {
    const label = (part: string) => VALIDATION.find((claim) => claim.label.includes(part))!;
    expect(label("E. coli").label).toContain("stop codon");
    expect(label("Mutalyzer").quote).toContain("Mutalyzer");
    expect(label("Mutalyzer").label).toContain("synthetic");
    expect(label("bcftools").label).toContain("test output");
    expect(label("gc.prt").caveat.text).toContain("gc.prt");
    expect(label("ExPASy").caveat.text).toContain("KQ");
    expect(label("Primer3").caveat.text).toContain("not that the model predicts");
  });
});

describe("the claim check can fail", () => {
  const files: Record<string, string> = {
    "docs/METHODS.md": "Compared with: NCBI ORFfinder (69/69 ORFs), the RefSeq\n annotation (4,250 of 4,250). Only one plasmid\nwas used, so this says little about genomes.",
    "docs/BENCHMARKS.md": "Primer3 agrees, which shows that the model is implemented.",
  };
  const read = (name: string) => files[name] ?? "";
  const good: Claim = {
    label: "x", value: "69/69", source: "docs/METHODS.md", quote: "NCBI ORFfinder (69/69 ORFs)",
    caveat: { text: "One plasmid was used, so the result says little about whole genomes (69 ORFs).", source: "docs/METHODS.md", quote: "Only one plasmid was used, so this says little about genomes." },
  };
  const withCaveat = (patch: Partial<Claim["caveat"]>): Claim => ({ ...good, caveat: { ...good.caveat, ...patch } });

  it("accepts a quote that is in the source (whitespace runs count as one space) and holds the numbers", () => {
    expect(claimProblems(good, read)).toEqual([]);
    expect(claimProblems({ ...good, value: "4,250 of 4,250", quote: "the RefSeq annotation (4,250 of 4,250)", caveat: { ...good.caveat, text: "One plasmid was used, so the result says little about whole genomes." } }, read)).toEqual([]);
    expect(claimProblems(withCaveat({ text: "The tool agrees, and the check shows the model is implemented, nothing more.", source: "docs/BENCHMARKS.md", quote: "which shows that the model is implemented." }), read)).toEqual([]);
  });
  it("fails on a quote that is not in the source", () => {
    expect(claimProblems({ ...good, quote: "NCBI ORFfinder (70/70 ORFs)", value: "70/70" }, read)).not.toEqual([]);
  });
  it("fails on a value whose numbers are not in the quote", () => {
    expect(claimProblems({ ...good, value: "68/69" }, read)).not.toEqual([]);
    expect(claimProblems({ ...good, value: "4,250 of 4,250" }, read)).not.toEqual([]);
    // "250" must not match inside "4,250".
    expect(claimProblems({ ...good, value: "250", quote: "the RefSeq annotation (4,250 of 4,250)" }, read)).not.toEqual([]);
  });
  it("fails on an empty value, an empty quote, a value without a number and a too short quote", () => {
    expect(claimProblems({ ...good, value: "" }, read)).not.toEqual([]);
    expect(claimProblems({ ...good, value: "all of them" }, read)).not.toEqual([]);
    expect(claimProblems({ ...good, quote: "" }, read)).not.toEqual([]);
    expect(claimProblems({ ...good, quote: "69/69" }, read)).not.toEqual([]);
    expect(claimProblems({ ...good, quote: "   " }, () => "  anything ")).not.toEqual([]);
  });
  it("fails on a missing caveat, an empty or short caveat text, and an empty, short or unfound caveat quote", () => {
    expect(claimProblems({ ...good, caveat: undefined }, read)).toContain("caveat is missing");
    expect(claimProblems(withCaveat({ text: "" }), read)).not.toEqual([]);
    expect(claimProblems(withCaveat({ text: "Too short." }), read)).not.toEqual([]);
    expect(claimProblems(withCaveat({ quote: "" }), read)).not.toEqual([]);
    expect(claimProblems(withCaveat({ quote: "Only one" }), read)).not.toEqual([]);
    expect(claimProblems(withCaveat({ quote: "Only two plasmids were used, so this says little about genomes." }), read)).not.toEqual([]);
    expect(claimProblems(withCaveat({ source: "docs/BENCHMARKS.md" }), read)).not.toEqual([]); // the quote is in another file
    expect(claimProblems(withCaveat({ text: "One plasmid was used, so the result says little about whole genomes. ".repeat(8) }), read)).not.toEqual([]);
  });
  it("fails on a number in the caveat text that is in neither quote, and accepts one from either quote", () => {
    expect(claimProblems(withCaveat({ text: "One plasmid was used, so the result says little about 70 genomes." }), read)).not.toEqual([]);
    expect(claimProblems(withCaveat({ text: "One plasmid was used, so the result says little (69 ORFs, claim quote)." }), read)).toEqual([]);
    expect(claimProblems(withCaveat({ text: "One plasmid was used, so the result says little about 4,250 genomes." }), read)).not.toEqual([]);
  });
});

describe("TOOLS", () => {
  it("has the ten cards of the design, in order", () => {
    expect(TOOLS.map((tool) => tool.name)).toEqual([
      "Sequence & ORF", "RNA", "Protein", "Restriction & cloning", "Primer design", "Mutation & variants", "BLAST (NCBI)", "Literature", "CRISPR", "AI Experiment Planner",
    ]);
    expect(TOOLS.map((tool) => tool.id)).toEqual([
      "sequence-orf", "rna", "protein", "restriction-cloning", "primer-design", "mutation-variants", "blast", "literature", "crispr", "planner",
    ]);
  });

  it("marks CRISPR as limited with its exact limits, and nothing else as limited", () => {
    const crispr = TOOLS.find((tool) => tool.id === "crispr")!;
    expect(crispr.status).toBe("limited");
    expect(crispr.limits).toBe("No CFD score and no genome-wide off-target search.");
    expect(CRISPR_LIMITS).toBe(crispr.limits);
    for (const tool of TOOLS) if (tool.id !== "crispr") expect(tool.limits, tool.id).toBeUndefined();
    expect(TOOLS.filter((tool) => tool.status === "limited")).toHaveLength(1);
  });

  it("marks the Planner as coming soon, in neither the web app nor the terminal version", () => {
    const planner = TOOLS.find((tool) => tool.id === "planner")!;
    expect(planner.status).toBe("coming-soon");
    expect([planner.webApp, planner.terminal]).toEqual([false, false]);
    expect(TOOLS.filter((tool) => tool.status === "coming-soon")).toHaveLength(1);
  });

  it("gives every other tool the web app and the terminal version, and every tool one plain sentence", () => {
    for (const tool of TOOLS) {
      if (tool.id !== "planner") expect([tool.webApp, tool.terminal], tool.id).toEqual([true, true]);
      expect(tool.summary, tool.id).toMatch(/^[A-Z][^]*\.$/);
      expect(tool.summary.match(/\.(\s|$)/g)?.length, `${tool.id}: one sentence`).toBe(1);
      expect(tool.summary, tool.id).not.toMatch(/\b(powerful|seamless|cutting-edge|state-of-the-art|revolutionary|best|AI-powered|intelligent|blazing|effortless|robust)\b/i);
    }
  });

  it("points every guideAnchor at a real heading of the user guide (the rule of the app's help module)", async () => {
    // The ids are the ones of the rendered guide, which is what /docs/ and the app's Help page show.
    const ids = new Set((await renderGuide()).headings.map((heading) => heading.slug));
    expect(ids.has("sequence-overview-1")).toBe(true);
    for (const tool of TOOLS) expect(ids.has(tool.guideAnchor), `${tool.id}: #${tool.guideAnchor}`).toBe(true);
    expect(new Set(TOOLS.map((tool) => tool.guideAnchor)).size).toBe(TOOLS.length);
  });
});

describe("NOT_VALIDATED", () => {
  it("is the sentence of CITATION.cff's abstract", () => {
    expect(NOT_VALIDATED).toBe("Synapse is research and teaching software and is not experimentally or clinically validated.");
    expect(normalizeSpace(repoFile("CITATION.cff"))).toContain(NOT_VALIDATED);
  });
});
