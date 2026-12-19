// SPDX-License-Identifier: AGPL-3.0-or-later
// The site's content files against their sources: every claim's quote is in its source document, and its numbers are in the quote.
import { readFileSync } from "node:fs";
import GithubSlugger from "github-slugger";
import { describe, expect, it } from "vitest";
import { CRISPR_LIMITS, TOOLS } from "../../src/site/content/tools";
import { NOT_VALIDATED, VALIDATION, type Claim } from "../../src/site/content/validation";
import { claimProblems, normalizeSpace } from "../build/siteChecks";

const repoFile = (path: string): string => readFileSync(`../${path}`, "utf-8");

describe("VALIDATION claims", () => {
  it("has at least the claims the validation page needs", () => {
    const values = VALIDATION.map((claim) => claim.value);
    for (const expected of ["69/69", "4,250 of 4,250", "29 of 29", "11 of 11", "1,489 of 1,500", "1,186 of 1,186", "399 of 400", "27/27"]) {
      expect(values, expected).toContain(expected);
    }
    expect(VALIDATION.some((claim) => claim.value.includes("2,916") && claim.value.includes("0.0032"))).toBe(true);
    expect(VALIDATION.some((claim) => claim.value === "11" && claim.label.includes("equivalent"))).toBe(true);
  });

  for (const claim of VALIDATION) {
    it(`finds the quote of "${claim.label}" (${claim.value}) in ${claim.source}, with its numbers`, () => {
      expect(claimProblems(claim, repoFile(claim.source))).toEqual([]);
    });
  }

  it("has no duplicate labels", () => {
    const labels = VALIDATION.map((claim) => claim.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("the claim check can fail", () => {
  const source = "Compared with: NCBI ORFfinder (69/69 ORFs), the RefSeq\n annotation (4,250 of 4,250).";
  const good: Claim = { label: "x", value: "69/69", source: "docs/METHODS.md", quote: "NCBI ORFfinder (69/69 ORFs)" };
  it("accepts a quote that is in the source (whitespace runs count as one space) and holds the numbers", () => {
    expect(claimProblems(good, source)).toEqual([]);
    expect(claimProblems({ ...good, value: "4,250 of 4,250", quote: "the RefSeq annotation (4,250 of 4,250)" }, source)).toEqual([]);
  });
  it("fails on a quote that is not in the source", () => {
    expect(claimProblems({ ...good, quote: "NCBI ORFfinder (70/70 ORFs)", value: "70/70" }, source)).not.toEqual([]);
  });
  it("fails on a value whose numbers are not in the quote", () => {
    expect(claimProblems({ ...good, value: "68/69" }, source)).not.toEqual([]);
    expect(claimProblems({ ...good, value: "4,250 of 4,250" }, source)).not.toEqual([]);
    // "4" must not match inside "4,250", and "250" must not either.
    expect(claimProblems({ ...good, value: "250", quote: "the RefSeq annotation (4,250 of 4,250)" }, source)).not.toEqual([]);
  });
  it("fails on an empty value, an empty quote, a value without a number and a too short quote", () => {
    expect(claimProblems({ ...good, value: "" }, source)).not.toEqual([]);
    expect(claimProblems({ ...good, value: "all of them" }, source)).not.toEqual([]);
    expect(claimProblems({ ...good, quote: "" }, source)).not.toEqual([]);
    expect(claimProblems({ ...good, quote: "69/69" }, source)).not.toEqual([]);
    expect(claimProblems({ ...good, quote: "   " }, "  anything ")).not.toEqual([]);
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

  it("points every guideAnchor at a real heading of the user guide (the rule of the app's help module)", () => {
    // Astro renders docs/USER_GUIDE.md with github-slugger (rehype-slug): the same ids as in the app's help view.
    const slugger = new GithubSlugger();
    const ids = new Set<string>();
    let inCode = false;
    for (const line of repoFile("docs/USER_GUIDE.md").split(/\r?\n/)) {
      if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
      const heading = !inCode && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
      if (heading) ids.add(slugger.slug(heading[1]!.replace(/[*_`]/g, "")));
    }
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
