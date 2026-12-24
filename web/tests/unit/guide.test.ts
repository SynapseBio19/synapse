// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
// jsdom: the markdown processor of the site build resolves its browser variant under this test setup, which needs a DOM.
// docs/USER_GUIDE.md as the website renders it (src/site/guide.ts), and what the guide itself must say.
import { BLAST_FOLLOW_UP } from "../../src/site/content/legal";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { renderGuide } from "../../src/site/guide";
import { TOOLS } from "../../src/site/content/tools";

type Rendered = Awaited<ReturnType<typeof renderGuide>>;

const repoFile = (path: string): string => readFileSync(`../${path}`, "utf-8");
const GUIDE = repoFile("docs/USER_GUIDE.md");
const plain = (text: string): string => text.replace(/[*_`]/g, "").trim();

/** The headings of the guide's markdown outside code fences: [depth, text]. */
function markdownHeadings(markdown: string): [number, string][] {
  const found: [number, string][] = [];
  let inCode = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) inCode = !inCode;
    const heading = !inCode && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) found.push([heading[1]!.length, plain(heading[2]!)]);
  }
  return found;
}

/** The text of one section: from its heading to the next heading of the same or a higher level. */
function section(markdown: string, heading: string): string {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => /^#{1,6}\s/.test(line) && plain(line.replace(/^#+\s+/, "")).startsWith(heading));
  expect(start, `heading "${heading}"`).toBeGreaterThanOrEqual(0);
  const depth = /^#+/.exec(lines[start]!)![0].length;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    const next = /^(#{1,6})\s/.exec(lines[i]!);
    if (next && next[1]!.length <= depth) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

let guide: Rendered;
beforeAll(async () => {
  guide = await renderGuide();
}, 60_000);

describe("renderGuide", () => {
  it("lists every ## and ### heading of the file, in order, with unique slugs", () => {
    const expected = markdownHeadings(GUIDE).filter(([depth]) => depth === 2 || depth === 3);
    const got = guide.headings.filter((h) => h.depth === 2 || h.depth === 3).map((h) => [h.depth, h.text]);
    expect(got).toEqual(expected);
    const slugs = guide.headings.map((h) => h.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(guide.html, slug).toContain(`id="${slug}"`);
  });

  it("leaves the guide's own title to the page: no h1 in the html", () => {
    expect(guide.html).not.toMatch(/<h1[\s>]/);
    expect(guide.headings.some((h) => h.depth === 1)).toBe(false);
  });

  it("makes every href an anchor to a heading, or an https link; relative file links become repository links", () => {
    const slugs = new Set(guide.headings.map((h) => h.slug));
    const hrefs = [...guide.html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)].map((m) => m[1]!);
    expect(hrefs.length).toBeGreaterThan(20);
    for (const href of hrefs) {
      if (href.startsWith("#")) expect(slugs.has(href.slice(1)), href).toBe(true);
      else expect(href, href).toMatch(/^https:\/\//);
    }
    expect(hrefs).toContain("https://github.com/SynapseBio19/synapse/blob/main/docs/BENCHMARKS.md");
    expect(hrefs).toContain("https://github.com/SynapseBio19/synapse/blob/main/docs/METHODS.md");
  });

  it("gives every link that leaves the page rel=noopener", () => {
    const links = [...guide.html.matchAll(/<a\b[^>]*\shref="https:[^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link, link).toMatch(/\srel="[^"]*noopener[^"]*"/);
  });

  it("makes every h2 and h3 a link to itself", () => {
    const headings = [...guide.html.matchAll(/<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g)];
    expect(headings.length).toBe(guide.headings.filter((h) => h.depth === 2 || h.depth === 3).length);
    for (const [, , id, inner] of headings) expect(inner, id).toMatch(new RegExp(`^<a class="heading-link" href="#${id}">[\\s\\S]*</a>$`));
  });

  it("puts a long code line or table in a box that scrolls and can be reached with the keyboard", () => {
    const pre = guide.html.match(/<pre\b[^>]*>/g) ?? [];
    expect(pre.length).toBeGreaterThan(3);
    for (const tag of pre) expect(tag, tag).toContain('tabindex="0"');
    const tables = guide.html.match(/<table\b/g) ?? [];
    expect(tables.length).toBeGreaterThan(2);
    const wrapped = [...guide.html.matchAll(/<div class="table-scroll" role="group" aria-label="(Table: [^"]+)" tabindex="0"><table\b/g)].map((m) => m[1]!);
    expect(wrapped.length).toBe(tables.length);
    // Each box is named after the heading it stands under, and the names tell the boxes apart.
    expect(new Set(wrapped).size).toBe(wrapped.length);
    expect(wrapped).toContain("Table: Optional components");
  });

  it("gives every guideAnchor of the tool cards a heading, and the browser section its own", () => {
    const slugs = new Set(guide.headings.map((h) => h.slug));
    for (const tool of TOOLS) expect(slugs.has(tool.guideAnchor), `${tool.id}: #${tool.guideAnchor}`).toBe(true);
    expect(slugs.has("using-synapse-in-the-browser")).toBe(true);
  });
});

describe("docs/USER_GUIDE.md", () => {
  it("says that the AI Experiment Planner is planned and not available", () => {
    const text = plain(section(GUIDE, "AI Experiment Planner")).replace(/\s+/g, " ");
    expect(text).toMatch(/Coming Soon/);
    expect(text).toMatch(/Planned, not available/);
  });

  it("names both limits of CRISPR in its section", () => {
    const text = plain(section(GUIDE, "CRISPR Guide Design")).replace(/\s+/g, " ");
    expect(text).toContain("no CFD score");
    expect(text).toContain("no genome-wide off-target search");
  });

  it("has the browser section in section 3, with an entry in the Contents list", () => {
    const headings = markdownHeadings(GUIDE);
    const names = headings.map(([, text]) => text);
    const browser = names.indexOf("Using Synapse in the browser");
    expect(browser).toBeGreaterThan(names.indexOf("3. Starting a session and loading a sequence"));
    expect(browser).toBeLessThan(names.indexOf("4. How to read the screens"));
    expect(headings[browser]![0]).toBe(3);
    const contents = section(GUIDE, "Contents");
    expect(contents).toContain("[Using Synapse in the browser](#using-synapse-in-the-browser)");
  });

  it("states exactly what leaves the browser and what the relay keeps (pinned to the code)", () => {
    const flat = section(GUIDE, "Using Synapse in the browser").replace(/\s+/g, " ");
    // BLAST sends the query's name as the FASTA header, and says so in the dialog.
    expect(flat).toContain("the query's name go to NCBI's BLAST service");
    expect(flat).toContain("sent as the FASTA header of the query");
    expect(flat).toContain("Headers of records can hold project or sample names");
    expect(readFileSync("../analyses/_blast/ncbi.py", "utf-8")).toContain('"QUERY": f">{query.name}\\r\\n{query.sequence}"');
    expect(readFileSync("engine/synapse_bridge/modules_blast.py", "utf-8")).toContain("name=record.description or record.identifier");
    // What the query is named: a record by its description or identifier, an ORF by its own name (no record name in it).
    expect(flat).toContain("For a whole record it is the record's description, or its identifier when it has none");
    expect(flat).toContain("For a selected ORF it is the name of the ORF, such as ORF-001 (ORF and rank), and does not contain the record's name");
    const query = readFileSync("../analyses/_blast/query.py", "utf-8");
    expect(query).toContain("name=region.name,");
    expect(query).toContain("sequence_name: str = \"Selected Sequence\"");
    expect(query.match(/\bsequence_name\b/g)!.length).toBe(1); // the parameter is never used, so the record's name is not in the ORF's header
    const orfContext = readFileSync("../core/orf_context.py", "utf-8");
    expect(orfContext).toContain('return f"ORF-{int(rank):03d}"');
    expect(orfContext).toContain("name = orf_display_name(orf)");
    // The relay keeps rate-limit data: every key of its gate, with its lifetime.
    expect(flat).toContain("the time of the last submission (until the next one)");
    expect(flat).toContain("for each request ID, the time of the last status request for a minute and the final status and the times of up to three result downloads for an hour");
    expect(flat).toContain("for each client a one-way hash of the address with its request times for a minute");
    expect(flat).toContain("The deployed relay writes no log of its own");
    const gate = readFileSync("relay/src/gate.ts", "utf-8");
    // Every put of the gate is one of the six keys listed (the client key is built as `ip:${tag}` and put as `key`).
    const puts = [...gate.matchAll(/store\.put\(([^,]+),/g)].map((m) => m[1]!).sort();
    expect(puts).toEqual(["\"pruned\"", "\"submission\"", "`done:${rid}`", "`result:${rid}`", "`status:${rid}`", "key", "key"].sort());
    expect(gate).toContain("const key = `ip:${await tag(ip)}`");
    expect(gate).toContain("CLIENT_WINDOW_MS = 60_000");
    expect(gate).toContain("STATUS_GAP_MS = 60_000");
    expect(gate).toContain("TERMINAL_TTL_MS = 3_600_000");
    expect(gate).toContain("RESULT_FETCHES_PER_HOUR = 3");
    expect(gate).toContain("crypto.subtle.digest(\"SHA-256\"");
    expect(readFileSync("relay/src/handler.ts", "utf-8")).toContain("log(`${request.method} ${new URL(request.url).pathname} ${response.status}`)");
    const readme = readFileSync("relay/README.md", "utf-8");
    for (const key of ["`submission`", "`ip:<tag>`", "`status:<RID>`", "`result:<RID>`", "`done:<RID>`"]) expect(readme, key).toContain(key);
    // The saved session and the project file hold the BLAST searches and the variant workspace's log.
    expect(flat).toContain("also the BLAST searches with their request IDs and the log of the variant workspace");
    expect(flat).toContain("including the BLAST searches with their request IDs and the variant workspace's log");
    const project = readFileSync("src/app/persistence/projectFile.ts", "utf-8");
    expect(project).toContain("variant_set?: { log: VariantStep[]");
    expect(project).toContain("blast_jobs?: BlastJob[]");
    // The literature lookups: which service by which identifier, for which fields, for how many articles, and the dialog.
    expect(flat).toContain("up to twelve of the found articles at Europe PMC, PubMed and Crossref, even if you did not tick them, and the dialog says so");
    expect(flat).toContain("Europe PMC is asked by the PMID (by the DOI when there is no PMID) for the journal, date, abstract, keywords, authors, PMC ID and open-access flag");
    expect(flat).toContain("PubMed by the PMID for the journal title and the publication types");
    expect(flat).toContain("Crossref by the DOI for the journal, date, abstract and authors");
    const enrichment = readFileSync("../analyses/_literature/enrichment.py", "utf-8");
    expect(enrichment).toContain("limit: int = 12");
    expect(enrichment).toContain('query_terms.append(f"EXT_ID:{article.pmid}")');
    expect(enrichment).toContain('f\'DOI:"{article.normalized_doi()}"\'');
    expect(enrichment).toContain("https://api.crossref.org/works/{doi}");
    expect(enrichment).toContain('"id": article.pmid');
    expect(readFileSync("src/app/modules/literature/literatureFormat.ts", "utf-8")).toContain("up to 12 of the found articles by PMID or DOI at Europe PMC, PubMed and Crossref, even if you did not select them");
  });

  it("describes the browser version with the app's own words, and nothing it does not have", () => {
    const text = section(GUIDE, "Using Synapse in the browser");
    const flat = text.replace(/\s+/g, " ");
    for (const part of ["Saved in this browser", "Save project", "Open project", "Clear all data", ".synapse.json", "Load sequence", "Back to", "NCBI", "Limited", "Coming soon"]) {
      expect(flat, part).toContain(part);
    }
    expect(flat).toMatch(/Literature, BLAST \(NCBI\), Mutation & variants, Primer design and Help/);
    // American spelling.
    expect(flat).not.toMatch(/\b(behaviour|colour|centre|organis\w+|analys(?:e|ed|ing)|licence|favourite|recognis\w+)\b/i);
    // Every text in double quotes is a label or message of the app: it is in the app's source (or in the BLAST texts of the engine).
    const sources = appSourceText();
    const quoted = [...flat.matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => m[1]!.replace(/\s*[….]+$/, "").replace(/<[^>]*>/g, "").trim());
    expect(quoted.length).toBeGreaterThan(8);
    for (const label of quoted) expect(sources, `“${label}”`).toContain(label);
  });
});

/** Every file the browser app's labels and messages come from, as one text. */
function appSourceText(): string {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(svelte|ts)$/.test(name)) files.push(path);
    }
  };
  walk("src/app");
  files.push("../analyses/_blast/info.py", "engine/synapse_bridge/modules_blast.py");
  return files.map((file) => readFileSync(file, "utf-8")).join("\n").replace(/\s+/g, " ");
}

describe("what is sent, in the guide, the README and on the app's start page", () => {
  const flatFile = (path: string): string => readFileSync(path, "utf-8").replace(/\s+/g, " ");

  it("says that sequences stay unless sent to BLAST, never that nothing is sent at all", () => {
    for (const path of ["../docs/USER_GUIDE.md", "../README.md"]) {
      const text = flatFile(path);
      expect(text, path).toMatch(/your sequences stay in your browser unless you send one to BLAST/i);
      expect(text, path).toContain("send none of your data to any server");
      expect(text, path).not.toMatch(/send (nothing|no data) to (a|any) server/);
    }
    expect(flatFile("src/app/components/StartPage.svelte")).toContain("Your sequences stay in this browser unless you send one to BLAST. Loading, saving and the analyses send none of your data to any server; a literature search sends your search text.");
  });

  it("describes the BLAST follow-up requests in the policy's words", () => {
    expect(flatFile("../docs/USER_GUIDE.md")).toContain(BLAST_FOLLOW_UP);
    expect(flatFile("../README.md")).toContain("a confirmed BLAST search is then followed until its result is there, also after a reload, and “Wait again” and “Collect again” contact NCBI too");
  });
});
