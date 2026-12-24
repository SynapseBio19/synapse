// SPDX-License-Identifier: AGPL-3.0-or-later
// The legal pages' content against the code it describes (guide.test.ts pins the same facts for the guide).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_STORES, BLAST_FOLLOW_UP, BLAST_HOST, BLAST_JOB_FIELDS, CLEAR_LABEL, RECENT_LIMIT, RECENT_LIMIT_WORD, SESSION_FIELDS, SETTINGS_MODULES, IMPRESSUM, LEGAL_LINKS, LEGAL_VERSION_DATE, LITERATURE_PROVIDER_NAMES, LOOKUP_LIMIT, LOOKUP_LIMIT_WORD, NO_COOKIES_SENTENCE,
  OWNER, legalPages, PRIVACY, RELAY_NEVER_STORED, RELAY_STORED, type Block, type LegalPage, type Owner, type Para,
} from "../../src/site/content/legal";
import { PROVIDERS } from "../../src/app/modules/literature/literatureFormat";
import { OWNER_INPUT_PATTERN } from "../../src/site/owner-input";
import { INVENTED_OWNER, MARKER_OWNER } from "../owners";

const file = (path: string): string => readFileSync(path, "utf-8");
const flat = (text: string): string => text.replace(/\s+/g, " ");

const paraText = (para: Para): string => para.map((part) => (typeof part === "string" ? part : LEGAL_LINKS[part.link].label)).join("");
function blockText(block: Block): string {
  if (block.kind === "p") return paraText(block.text);
  if (block.kind === "ul") return block.items.map(paraText).join("\n");
  if (block.kind === "quote") return block.text;
  return block.items.map((item) => `${item.term}\n${paraText(item.def)}\n${item.note ?? ""}`).join("\n");
}
const pageText = (page: LegalPage): string =>
  [page.title, page.subtitle ?? "", paraText(page.intro), ...page.sections.flatMap((s) => [s.heading, ...s.blocks.map(blockText)])].join("\n");

const gate = file("relay/src/gate.ts");
const constant = (name: string): number => Number(new RegExp(`${name} = ([\\d_]+)`).exec(gate)![1]!.replace(/_/g, ""));

// The same assertions with what legal.ts holds today, with the open markers and with filled-in values: filling in the
// real data must not turn any of them red.
describe.each<[string, Owner]>([["as written in legal.ts", OWNER], ["open markers", MARKER_OWNER], ["filled-in values", INVENTED_OWNER]])("owner data: %s", (_name, owner) => {
  const pages = legalPages(owner);
  const values = [owner.name, owner.address, owner.email];
  const both = pageText(pages.IMPRESSUM) + "\n" + pageText(pages.PRIVACY);

  it("shows all three values on both pages, so the owner answers each only once", () => {
    expect(new Set(values).size).toBe(3);
    for (const page of [pages.IMPRESSUM, pages.PRIVACY]) for (const value of values) expect(pageText(page), value).toContain(value);
  });

  it("has no open marker other than the values that are still markers", () => {
    const found = new Set([...both.matchAll(new RegExp(OWNER_INPUT_PATTERN.source, "g"))].map((m) => m[0]));
    expect([...found].sort()).toEqual(values.filter((value) => OWNER_INPUT_PATTERN.test(value)).sort());
  });

  it("names no e-mail address but the contact address", () => {
    const addresses = new Set(both.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []);
    expect([...addresses]).toEqual(OWNER_INPUT_PATTERN.test(owner.email) ? [] : [owner.email]);
  });
});

describe("links", () => {
  it("are the eight checked ones, all https, all in one list", () => {
    expect(Object.values(LEGAL_LINKS).map((l) => l.url).sort()).toEqual([
      "https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages",
      "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement",
      "https://dsb.gv.at/",
      "https://europepmc.org/PrivacyNotice",
      "https://openalex.org/privacy",
      "https://www.cloudflare.com/privacypolicy/",
      "https://www.crossref.org/operations-and-sustainability/privacy/",
      "https://www.nlm.nih.gov/web_policies.html",
    ]);
  });

  it("are all used by the privacy policy, and no link outside the list is written into a text", () => {
    const used = new Set(PRIVACY.sections.flatMap((s) => s.blocks).flatMap((b) => (b.kind === "p" ? b.text : b.kind === "ul" ? b.items.flat() : []))
      .flatMap((part) => (typeof part === "string" ? [] : [part.link])));
    expect([...used].sort()).toEqual(Object.keys(LEGAL_LINKS).sort());
    expect(pageText(IMPRESSUM) + pageText(PRIVACY)).not.toMatch(/https?:\/\//);
  });
});

describe("the privacy policy against the code", () => {
  it("names the literature providers of the app's own list, and the lookups' services", () => {
    expect([...LITERATURE_PROVIDER_NAMES]).toEqual(PROVIDERS.map((p) => p.label));
    const text = pageText(PRIVACY);
    for (const name of PROVIDERS.map((p) => p.label)) expect(text, name).toContain(name);
    expect(flat(text)).toContain("at Europe PMC, PubMed and Crossref, even if you did not tick them");
    expect(file("../analyses/_literature/enrichment.py")).toContain("https://api.crossref.org/works/{doi}");
  });

  it("states the twelve-article lookup as the code has it", () => {
    expect(LOOKUP_LIMIT).toBe(12);
    expect(LOOKUP_LIMIT_WORD).toBe("twelve");
    expect(file("../analyses/_literature/enrichment.py")).toContain(`limit: int = ${LOOKUP_LIMIT}`);
    expect(file("src/app/modules/literature/literatureFormat.ts")).toContain(`up to ${LOOKUP_LIMIT} of the found articles by PMID or DOI at Europe PMC, PubMed and Crossref, even if you did not select them`);
    expect(pageText(PRIVACY)).toContain(`up to ${LOOKUP_LIMIT_WORD} of the found articles`);
  });

  it("names the BLAST host of the relay's NCBI_URL, and the relay forwards nothing else", () => {
    const url = /NCBI_URL = "([^"]+)"/.exec(file("relay/wrangler.toml"))![1]!;
    expect(new URL(url).host).toBe(BLAST_HOST);
    expect(pageText(PRIVACY)).toContain(BLAST_HOST);
    expect(file("src/app/engine/endpoints.ts")).toContain(`https://${BLAST_HOST}/Blast.cgi`);
  });

  it("quotes a sentence of the relay README's section, and the README has every key", () => {
    const readme = flat(file("relay/README.md"));
    expect(readme).toContain("## What the relay stores and logs");
    expect(readme).toContain(RELAY_NEVER_STORED);
    expect(readme).toContain("pseudonymised, not anonymous"); // the README's own spelling; the page says "pseudonymized"
    for (const row of RELAY_STORED) expect(readme, row.key).toContain(`\`${row.key}\``);
    expect(pageText(PRIVACY)).toContain(RELAY_NEVER_STORED);
  });

  it("lists exactly the keys that gate.ts puts into its store, with its lifetimes", () => {
    const puts = new Set([...gate.matchAll(/store\.put\(([^,]+),/g)].map((m) => m[1]!));
    const asRow: Record<string, string> = { '"submission"': "submission", '"pruned"': "pruned", "`done:${rid}`": "done:<RID>", "`result:${rid}`": "result:<RID>", "`status:${rid}`": "status:<RID>", key: "ip:<tag>" };
    expect([...puts].map((p) => asRow[p]!).sort()).toEqual(RELAY_STORED.map((r) => r.key).sort());
    expect(gate).toContain("const key = `ip:${await tag(ip)}`");
    const seconds = Object.fromEntries(RELAY_STORED.map((r) => [r.key, r.seconds]));
    expect(seconds["ip:<tag>"]).toBe(constant("CLIENT_WINDOW_MS") / 1000);
    expect(seconds["status:<RID>"]).toBe(constant("STATUS_GAP_MS") / 1000);
    expect(seconds["result:<RID>"]).toBe(constant("TERMINAL_TTL_MS") / 1000);
    expect(seconds["done:<RID>"]).toBe(constant("TERMINAL_TTL_MS") / 1000);
    expect(seconds["submission"]).toBeNull();
    expect(seconds["pruned"]).toBeNull();
    for (const row of RELAY_STORED) {
      if (row.seconds === 60) expect(row.kept, row.key).toMatch(/minute/);
      if (row.seconds === 3600) expect(row.kept, row.key).toMatch(/hour/);
    }
  });

  it("states the limits and the hash the relay applies", () => {
    const text = flat(pageText(PRIVACY));
    expect(text).toContain(`${constant("SUBMISSION_GAP_MS") / 1000} seconds`);
    expect(text).toContain(`${constant("CLIENT_LIMIT")} requests per minute`);
    expect(text).toContain(`up to ${["zero", "one", "two", "three"][constant("RESULT_FETCHES_PER_HOUR")]} result downloads`);
    expect(gate).toContain('crypto.subtle.digest("SHA-256"');
    expect(gate).toContain("slice(0, 8)");
    expect(text).toContain("first 8 bytes of its SHA-256 value");
    expect(gate).toContain("TERMINAL_STATUSES = [\"READY\", \"FAILED\", \"UNKNOWN\"]");
    expect(gate).toContain("if (last !== undefined && now - last < 60_000) return;"); // the clean-up runs at most once a minute
  });

  it("is right about the relay's outgoing headers and the platform logs", () => {
    expect(file("relay/src/handler.ts")).toContain("log(`${request.method} ${new URL(request.url).pathname} ${response.status}`)");
    expect(file("relay/src/handler.ts")).toContain('request.headers.get("CF-Connecting-IP")');
    expect(file("relay/src/handler.ts")).toContain('headers: { "Content-Type": "application/x-www-form-urlencoded" }'); // nothing of the visitor is passed on
    const wrangler = file("relay/wrangler.toml");
    expect(wrangler).toMatch(/\[observability\]\s+enabled = false/);
    expect(wrangler).toContain("invocation_logs = false");
    expect(wrangler).toContain("[[durable_objects.bindings]]");
  });

  it("says that a confirmed BLAST search is followed up without a new dialog, as blast.svelte.ts does it", () => {
    expect(flat(pageText(PRIVACY))).toContain(BLAST_FOLLOW_UP);
    const store = file("src/app/state/blast.svelte.ts");
    expect(store).toContain("session.restoredHooks.push((origin) => void blast.resumeAll(origin));");
    // The browser's own saved session is restored on opening the app, and only that: a project file's searches are stopped.
    expect(file("src/app/App.svelte")).toContain("void restoreSaved();");
    expect(store).toContain('if (origin === "project") {');
    expect(flat(pageText(PRIVACY))).toContain("A search in a project file that you open is stopped instead: nothing is sent until you press “Wait again”.");
    expect(file("../analyses/_blast/config.py")).toContain("NCBI_MIN_POLL_INTERVAL_SECONDS = 60.0");
    for (const label of ["Wait again", "Collect again"]) expect(file("src/app/modules/blast/JobStatus.svelte")).toContain(`>${label}</button>`);
  });

  it("says what the deployed relay logs: nothing, because the Worker passes no log function", () => {
    expect(file("relay/src/worker.ts")).toContain("return handle(request, env, gate, () => Date.now(), fetch);");
    expect(file("relay/src/handler.ts")).toContain("log: Log = () => {},");
    const text = flat(pageText(PRIVACY));
    expect(text).toContain("The relay writes no log of its own. It is configured to switch off Cloudflare's persisted logs and invocation logs.");
    expect(text).not.toContain("receives one line");
  });

  it("uses the app's own label for deleting the saved session, and the app stores only in IndexedDB", () => {
    expect(CLEAR_LABEL).toBe("Clear all data");
    expect(file("src/app/components/StartPage.svelte")).toContain(`>${CLEAR_LABEL}</button>`);
    expect(pageText(PRIVACY)).toContain(`“${CLEAR_LABEL}”`);
    expect(file("src/app/persistence/db.ts")).toContain("indexedDB");
    const project = file("src/app/persistence/projectFile.ts");
    expect(project).toContain("variant_set?: { log: VariantStep[]");
    expect(project).toContain("blast_jobs?: BlastJob[]");
  });

  it("is true that neither the app nor the content pages use cookies, caches, a service worker or any browser storage other than the one IndexedDB file", () => {
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|svelte|astro|mjs)$/.test(name) && !path.endsWith("legal.ts") && !path.replaceAll("\\", "/").endsWith("src/app/persistence/db.ts") && /\b(localStorage|sessionStorage|document\.cookie|sendBeacon|serviceWorker|caches\.(?:open|match|keys)|openDatabase)\b|indexedDB/.test(file(path))) hits.push(path);
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });

  it("says no cookies in the landing page's own words, and states the BLAST and literature facts as the code has them", () => {
    expect(file("src/pages/index.astro")).toContain(NO_COOKIES_SENTENCE);
    const text = flat(pageText(PRIVACY));
    for (const part of [
      "the query sequence;", "the query's name, sent as the FASTA header of the query", "such as ORF-001, and does not contain the record's name",
      "If no relay is configured, the BLAST module says so and sends nothing",
      "No relay is involved", "the number of results per source, the date range and the open-access choice",
      "Every provider that is contacted sees your IP address",
    ]) expect(text, part).toContain(part);
    // The query's name, as in the code.
    expect(file("../analyses/_blast/ncbi.py")).toContain('"QUERY": f">{query.name}\\r\\n{query.sequence}"');
    expect(file("engine/synapse_bridge/modules_blast.py")).toContain("name=record.description or record.identifier");
    expect(file("../analyses/_blast/query.py")).toContain("name=region.name,");
    expect(file("../core/orf_context.py")).toContain('return f"ORF-{int(rank):03d}"');
    // Resuming sends the request ID only, and without a relay nothing is sent: the engine's own texts.
    expect(file("../analyses/_blast/info.py")).toContain('RESUME_QUESTION = "Contact NCBI for request {rid}?"');
    expect(file("engine/synapse_bridge/modules_blast.py")).toContain('NO_RELAY = "NCBI BLAST is not available in this web app yet: no relay is configured."');
    // No relay in the literature path.
    for (const path of ["engine/synapse_bridge/modules_literature.py", "src/app/state/literature.svelte.ts", ...readdirSync("src/app/modules/literature").map((n) => `src/app/modules/literature/${n}`)]) {
      expect(file(path), path).not.toMatch(/relay/i);
    }
    // Only the visitor's data is meant by "send nothing": the page and the app load their own files from this site.
    expect(text).toContain("Your sequences stay in your browser unless you send one to BLAST. Loading, saving and the analyses send none of your data to any server.");
    expect(text).toContain("each only after you confirm a search in a dialog or ask the app to continue one");
    expect(text).toContain("load their own files, including the analysis engine, from this website");
  });

  it("names everything the browser stores, and a new store or saved field makes this fail", () => {
    const db = file("src/app/persistence/db.ts");
    const stores = [...db.matchAll(/createObjectStore\((\w+)/g)].map((m) => m[1]!);
    const names = stores.map((id) => new RegExp(`const ${id} = "([^"]+)"`).exec(db)![1]!);
    expect(names.sort()).toEqual([...APP_STORES].sort());
    expect(db).toContain(`const RECENT_LIMIT = ${RECENT_LIMIT};`);
    expect(RECENT_LIMIT_WORD).toBe("five");
    expect(db).toContain("store.put({ name, openedAt: Date.now() })"); // the project's name and the time it was opened
    const keys = (source: string, header: string, indent: number): string[] => {
      const start = source.indexOf(header);
      expect(start, header).toBeGreaterThanOrEqual(0);
      const end = source.indexOf("\n" + " ".repeat(indent - 2) + "}", start);
      return [...source.slice(start, end).matchAll(new RegExp(`^ {${indent}}(\\w+)\\??:`, "gm"))].map((m) => m[1]!);
    };
    const project = file("src/app/persistence/projectFile.ts");
    expect(keys(project, "export interface SessionState {", 2)).toEqual([...SESSION_FIELDS]);
    expect(keys(project, "  session: {", 4)).toEqual(SESSION_FIELDS.filter((f) => f !== "records"));
    const blastJob = keys(project, "export interface BlastJob {", 2);
    expect(blastJob).toEqual([...BLAST_JOB_FIELDS]); // every field of a saved search is named on the page
    const flatText = flat(pageText(PRIVACY));
    for (const part of ["request ID, program, database, settings and query name", "a SHA-256 fingerprint of the query", "the time it was submitted", "NCBI's estimated waiting time", "the time of the next status check", "the state of the search with its last message", "which record or ORF it came from"]) expect(flatText, part).toContain(part);
    // The settings kept in `params` are those four modules and no other.
    const written = readdirSync("engine/synapse_bridge").filter((n) => n.endsWith(".py"))
      .flatMap((n) => [...file(`engine/synapse_bridge/${n}`).matchAll(/session\.params\["(\w+)"\] =/g)].map((m) => m[1]!));
    expect(new Set(written)).toEqual(new Set(SETTINGS_MODULES));
    expect(project).toContain("input_sha256: string;");
    expect(file("src/app/components/StartPage.svelte")).toContain("This deletes the session saved in this browser: your sequences, the selection and the recent projects.");
    const text = flat(pageText(PRIVACY));
    expect(text).toContain(`the names of the last ${RECENT_LIMIT_WORD} projects you opened and when you opened them`);
    expect(text).toContain(`“${CLEAR_LABEL}” on the loading page, which deletes the session and the recent projects`);
  });

  it("is true that the literature search is not saved: not in the session, the settings or the project file", () => {
    expect(SESSION_FIELDS.join()).not.toMatch(/literature/i);
    expect(SETTINGS_MODULES.join()).not.toMatch(/literature/i);
    // Only an analysis run adds to the results whose metadata a project file lists; literature has its own state in the page.
    expect(file("src/app/state/session.svelte.ts").match(/this\.results = \{ \.\.\.this\.results, \[module\]: view \}/g)?.length).toBe(1);
    for (const path of ["src/app/state/literature.svelte.ts", ...readdirSync("src/app/modules/literature").map((n) => `src/app/modules/literature/${n}`)]) {
      expect(file(path), path).not.toMatch(/persistence|indexedDB|saveSession|buildProjectFile/);
    }
    expect(flat(pageText(PRIVACY))).toContain("The text of a literature search, its date range and its results are kept only in the open page; they are not part of the saved session or the project file.");
  });

  it("states what GDPR Art. 13 asks, in short: controller, purposes, legal basis, recipients, transfers, storage, rights, complaint", () => {
    const text = flat(pageText(PRIVACY));
    for (const part of ["Who is responsible", "Purpose:", "Legal basis:", "Recipient", "outside the EU/EEA", "How long", "access, rectification, erasure and restriction", "object", "Datenschutzbehörde"]) {
      expect(text, part).toContain(part);
    }
    expect(text).not.toMatch(/adequacy|data protection officer|certif|standard contractual/i);
  });

  it("carries the date of the version once, and no 'not legal advice' or 'draft' text on either page", () => {
    expect(LEGAL_VERSION_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(`${LEGAL_VERSION_DATE}T00:00:00Z`).toISOString().slice(0, 10)).toBe(LEGAL_VERSION_DATE); // a real day
    expect(LEGAL_VERSION_DATE <= new Date().toISOString().slice(0, 10), "not in the future").toBe(true);
    expect(pageText(PRIVACY)).toContain(LEGAL_VERSION_DATE);
    for (const page of [IMPRESSUM, PRIVACY]) expect(pageText(page)).not.toMatch(/legal advice|\bdraft\b|rechtsberatung/i);
  });
});

describe("the Impressum", () => {
  it("has the heading, the English subtitle and the three sections, without disclaimer text or paragraph numbers", () => {
    expect(IMPRESSUM.title).toBe("Impressum");
    expect(IMPRESSUM.subtitle).toBe("Legal notice");
    expect(IMPRESSUM.sections.map((s) => s.id)).toEqual(["operator", "purpose", "content"]);
    const text = pageText(IMPRESSUM);
    expect(text).toContain("Information about the open-source software Synapse and a browser version of it.");
    expect(text).not.toMatch(/liabilit|§|\bECG\b|MedienG|\bTMG\b/i);
    expect(text).toContain("The operator is responsible for the content of this website.");
    expect(text).not.toMatch(/written by the operator/);
    expect(text).toContain("The Validation page names, next to each result, the document in the software's source repository that it comes from.");
  });
});

describe("wording", () => {
  it("is American in our own sentences (the README's quoted sentence stays as it is) and states the relay's log settings as configuration", () => {
    const text = flat(pageText(PRIVACY)).replace(RELAY_NEVER_STORED, "");
    expect(text).not.toMatch(/pseudonymis|cancell|organis|licence|behaviour/i);
    expect(text).toContain("pseudonymized, not anonymous");
    expect(text).toContain("canceling the dialog");
    expect(text).toContain("What you send by e-mail is used to answer it.");
  });
});
