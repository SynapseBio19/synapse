// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { HELP_LEAD_IN } from "../../src/app/modules/help/leadIn";
import { prepareGuide, repositoryUrl } from "../../src/app/modules/help/guideLinks";

const BASE = "https://github.com/SynapseBio19/synapse/blob/main/";

describe("repositoryUrl", () => {
  it("resolves a link relative to docs/", () => {
    expect(repositoryUrl("METHODS.md")).toBe(`${BASE}docs/METHODS.md`);
    expect(repositoryUrl("../README.md")).toBe(`${BASE}README.md`);
    expect(repositoryUrl("../data/examples/pUC19.fasta")).toBe(`${BASE}data/examples/pUC19.fasta`);
  });
  it("leaves anchors and absolute links alone", () => {
    expect(repositoryUrl("#step-7-report")).toBeNull();
    expect(repositoryUrl("https://example.org/x")).toBeNull();
    expect(repositoryUrl("mailto:a@b.c")).toBeNull();
  });
  it("keeps a fragment on a repository file", () => {
    expect(repositoryUrl("METHODS.md#orfs")).toBe(`${BASE}docs/METHODS.md#orfs`);
  });
});

describe("prepareGuide", () => {
  it("rewrites file links, opens them in a new tab and keeps in-page anchors", () => {
    const root = document.createElement("div");
    root.innerHTML = '<a href="METHODS.md">m</a><a href="../README.md">r</a><a href="#step-7-report">s</a>';
    prepareGuide(root);
    const [m, r, s] = Array.from(root.querySelectorAll("a"));
    expect(m.getAttribute("href")).toBe(`${BASE}docs/METHODS.md`);
    expect(m.target).toBe("_blank");
    expect(m.rel).toBe("noopener");
    expect(r.getAttribute("href")).toBe(`${BASE}README.md`);
    expect(s.getAttribute("href")).toBe("#step-7-report");
    expect(s.target).toBe("");
  });
});

describe("lead-in", () => {
  it("is the fixed copy", () => {
    expect(HELP_LEAD_IN).toBe(
      "This guide was written for the terminal version. In the web app the modules are in the sidebar. The web app does not offer local BLAST, energy-based RNA folding (ViennaRNA) or the AI Experiment Planner, and CRISPR is marked Limited. BLAST searches on NCBI's servers need a relay that the project owner deploys; until it is set up, the BLAST module says so.",
    );
  });
});
