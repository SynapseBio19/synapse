// SPDX-License-Identifier: AGPL-3.0-or-later
// CITATION.cff as the About page reads it: only the fields the page uses, and the BibTeX entry made from them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bibtex, citationText, readCitation } from "../../src/site/content/citation";

const repoFile = (path: string): string => readFileSync(`../${path}`, "utf-8");
const REAL = readCitation(repoFile("CITATION.cff"));

describe("readCitation of the real CITATION.cff", () => {
  it("gives the title, the author, the version, the licence and the URLs of the file", () => {
    expect(REAL.title).toBe("Synapse: a transparent, sequence-centric DNA analysis workbench");
    expect(REAL.authors).toEqual([{ given: "Ali Onur", family: "Bayraktar" }]);
    expect(REAL.version).toBe(/^version = "(.+)"$/m.exec(repoFile("pyproject.toml"))![1]);
    expect(REAL.license).toBe("AGPL-3.0-or-later");
    expect(REAL.url).toBe("https://synapse-gen.com");
    expect(REAL.repository).toBe("https://github.com/SynapseBio19/synapse");
  });

  it("folds the abstract into one line that ends with the not-validated sentence", () => {
    expect(REAL.abstract).toMatch(/^Synapse is a terminal and Python workbench for DNA, RNA and protein sequence analysis: /);
    expect(REAL.abstract).not.toContain("\n");
    expect(REAL.abstract.endsWith("Synapse is research and teaching software and is not experimentally or clinically validated.")).toBe(true);
  });

  it("has no release date yet", () => {
    expect(REAL.dateReleased).toBeUndefined();
  });

  it("holds no e-mail address", () => {
    expect(JSON.stringify(REAL)).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });
});

describe("readCitation of other text", () => {
  const SAMPLE = [
    "cff-version: 1.2.0",
    'title: "A: title"',
    "abstract: >-",
    "  First line",
    "  second line.",
    "authors:",
    "  - given-names: Ada",
    "    family-names: Lovelace",
    "  - family-names: Turing",
    "    given-names: Alan",
    "version: 1.0.0",
    "license: MIT",
    'url: "https://example.org"',
    'repository-code: "https://example.org/code"',
    "date-released: 2027-01-15",
    "keywords:",
    "  - a",
  ].join("\n");

  it("reads folded text, several authors in either order, and a release date", () => {
    const c = readCitation(SAMPLE);
    expect(c.title).toBe("A: title");
    expect(c.abstract).toBe("First line second line.");
    expect(c.authors).toEqual([{ given: "Ada", family: "Lovelace" }, { given: "Alan", family: "Turing" }]);
    expect(c.dateReleased).toBe("2027-01-15");
    expect(c.version).toBe("1.0.0");
  });

  it("accepts CRLF line endings", () => {
    expect(readCitation(SAMPLE.replace(/\n/g, "\r\n")).abstract).toBe("First line second line.");
  });

  it("fails loudly when a field the page needs is missing", () => {
    expect(() => readCitation(SAMPLE.replace("version: 1.0.0\n", ""))).toThrow(/version/);
  });
});

describe("bibtex", () => {
  it("writes the entry of the real file without a year", () => {
    expect(bibtex(REAL)).toBe(
      [
        "@software{synapse,",
        "  title = {Synapse: a transparent, sequence-centric DNA analysis workbench},",
        "  author = {Bayraktar, Ali Onur},",
        `  version = {${REAL.version}},`,
        "  url = {https://synapse-gen.com}",
        "}",
      ].join("\n"),
    );
  });

  it("adds the year of date-released, and joins several authors with 'and'", () => {
    const entry = bibtex({ ...REAL, dateReleased: "2027-01-15", authors: [...REAL.authors, { given: "Ada", family: "Lovelace" }] });
    expect(entry).toContain("  author = {Bayraktar, Ali Onur and Lovelace, Ada},");
    expect(entry).toContain("  url = {https://synapse-gen.com},\n  year = {2027}\n}");
  });
});

describe("citationText", () => {
  it("names the author, the title, the version and the URL, and the year only when there is one", () => {
    expect(citationText(REAL)).toBe(`Bayraktar, Ali Onur. Synapse: a transparent, sequence-centric DNA analysis workbench. Version ${REAL.version}. https://synapse-gen.com`);
    expect(citationText({ ...REAL, dateReleased: "2027-01-15" })).toBe(
      `Bayraktar, Ali Onur. Synapse: a transparent, sequence-centric DNA analysis workbench. Version ${REAL.version}, 2027. https://synapse-gen.com`,
    );
  });
});
