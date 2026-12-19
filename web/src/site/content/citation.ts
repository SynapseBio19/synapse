// SPDX-License-Identifier: AGPL-3.0-or-later
// CITATION.cff as the About page needs it. The file is read when the site is built; only the fields the page uses are
// parsed (no YAML dependency), and a missing field fails the build instead of printing a gap.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface Citation {
  title: string;
  authors: { given: string; family: string }[];
  version: string;
  license: string;
  url: string;
  repository: string;
  abstract: string;
  /** "YYYY-MM-DD" once the project has a release date. */
  dateReleased?: string;
}

const unquote = (value: string): string => {
  const v = value.trim();
  return (v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")) ? v.slice(1, -1) : v;
};

/** The fields of a CITATION.cff text that the About page uses. */
export function readCitation(text: string): Citation {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const scalars = new Map<string, string>();
  const authors: Citation["authors"] = [];
  let author: Partial<Citation["authors"][number]> | undefined;
  const closeAuthor = (): void => {
    if (author?.given && author.family) authors.push({ given: author.given, family: author.family });
    author = undefined;
  };
  let section = "";
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (/^\s*(#|$)/.test(line)) continue;
    const top = /^([\w-]+):(?:\s+(.*))?$/.exec(line);
    if (top) {
      closeAuthor();
      section = top[1]!;
      const value = (top[2] ?? "").trim();
      if (/^[>|][+-]?$/.test(value)) {
        // A folded block: the following lines that are indented, joined by single spaces.
        const parts: string[] = [];
        while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]!)) parts.push(lines[(i += 1)]!.trim());
        scalars.set(section, parts.join(" "));
      } else if (value !== "") scalars.set(section, unquote(value));
      continue;
    }
    if (section === "authors") {
      const item = /^\s*(-\s+)?(given-names|family-names):\s*(.*)$/.exec(line);
      if (!item) continue;
      if (item[1]) closeAuthor();
      author ??= {};
      if (item[2] === "given-names") author.given = unquote(item[3]!);
      else author.family = unquote(item[3]!);
    }
  }
  closeAuthor();

  const need = (key: string): string => {
    const value = scalars.get(key);
    if (!value) throw new Error(`CITATION.cff has no "${key}"`);
    return value;
  };
  if (authors.length === 0) throw new Error('CITATION.cff has no author with "given-names" and "family-names"');
  const citation: Citation = {
    title: need("title"),
    authors,
    version: need("version"),
    license: need("license"),
    url: need("url"),
    repository: need("repository-code"),
    abstract: need("abstract"),
  };
  const released = scalars.get("date-released");
  if (released) citation.dateReleased = released;
  return citation;
}

/** The citation of this checkout's CITATION.cff (the build runs with web/ as the working directory). */
export function loadCitation(): Citation {
  const path = ["../CITATION.cff", "CITATION.cff"].map((p) => resolve(process.cwd(), p)).find((p) => existsSync(p));
  if (!path) throw new Error("CITATION.cff not found; run the build from web/");
  return readCitation(readFileSync(path, "utf-8"));
}

const year = (c: Citation): string | undefined => c.dateReleased?.slice(0, 4);

/** `@software{synapse, ...}`; `year` only when the file has a release date. */
export function bibtex(c: Citation): string {
  const fields = [
    `title = {${c.title}}`,
    `author = {${c.authors.map((a) => `${a.family}, ${a.given}`).join(" and ")}}`,
    `version = {${c.version}}`,
    `url = {${c.url}}`,
  ];
  const y = year(c);
  if (y) fields.push(`year = {${y}}`);
  return `@software{synapse,\n${fields.map((f) => `  ${f}`).join(",\n")}\n}`;
}

/** One plain line to copy: author, title, version (with the year when there is one), URL. */
export function citationText(c: Citation): string {
  const y = year(c);
  const who = c.authors.map((a) => `${a.family}, ${a.given}`).join("; ");
  return `${who}. ${c.title}. Version ${c.version}${y ? `, ${y}` : ""}. ${c.url}`;
}
