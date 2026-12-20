// SPDX-License-Identifier: AGPL-3.0-or-later
// The legal pages' content against the code it describes (guide.test.ts pins the same facts for the guide).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BLAST_HOST, CLEAR_LABEL, IMPRESSUM, LEGAL_LINKS, LEGAL_VERSION_DATE, LITERATURE_PROVIDER_NAMES, LOOKUP_LIMIT, LOOKUP_LIMIT_WORD, NO_COOKIES_SENTENCE,
  OWNER, OWNER_MARKERS, PRIVACY, RELAY_NEVER_STORED, RELAY_STORED, type Block, type LegalPage, type Para,
} from "../../src/site/content/legal";
import { PROVIDERS } from "../../src/app/modules/literature/literatureFormat";
import { OWNER_INPUT_PATTERN } from "../../src/site/owner-input";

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

describe("owner markers", () => {
  it("are exactly the three documented ones, found in the pages' text and nowhere else", () => {
    expect(OWNER_MARKERS).toEqual([OWNER.name, OWNER.address, OWNER.email]);
    expect(new Set(OWNER_MARKERS).size).toBe(3);
    const found = new Set([...(pageText(IMPRESSUM) + "\n" + pageText(PRIVACY)).matchAll(new RegExp(OWNER_INPUT_PATTERN.source, "g"))].map((m) => m[0]));
    expect([...found].sort()).toEqual([...OWNER_MARKERS].sort());
  });

  it("are used by both pages, so the owner answers each only once", () => {
    for (const page of [IMPRESSUM, PRIVACY]) for (const marker of OWNER_MARKERS) expect(pageText(page), marker).toContain(marker);
  });

  it("name no private e-mail address", () => {
    expect(pageText(IMPRESSUM) + pageText(PRIVACY)).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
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
    for (const name of ["Europe PMC", "PubMed", "Crossref"]) expect(flat(text), name).toContain(`at Europe PMC, PubMed and Crossref, even if you did not tick them`);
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
    expect(readme).toContain("pseudonymised, not anonymous");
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

  it("is right about the relay's log line, its outgoing headers and the platform logs", () => {
    expect(file("relay/src/handler.ts")).toContain("log(`${request.method} ${new URL(request.url).pathname} ${response.status}`)");
    expect(file("relay/src/handler.ts")).toContain('request.headers.get("CF-Connecting-IP")');
    expect(file("relay/src/handler.ts")).toContain('headers: { "Content-Type": "application/x-www-form-urlencoded" }'); // nothing of the visitor is passed on
    const wrangler = file("relay/wrangler.toml");
    expect(wrangler).toMatch(/\[observability\]\s+enabled = false/);
    expect(wrangler).toContain("invocation_logs = false");
    expect(wrangler).toContain("[[durable_objects.bindings]]");
    expect(pageText(PRIVACY)).toContain("POST /Blast.cgi 200");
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

  it("is true that neither the app nor the content pages use cookies or other browser storage", () => {
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|svelte|astro|mjs)$/.test(name) && !path.endsWith("legal.ts") && /\b(localStorage|sessionStorage|document\.cookie|navigator\.sendBeacon)\b/.test(file(path))) hits.push(path);
      }
    };
    walk("src");
    expect(hits).toEqual([]);
  });

  it("says no cookies in the landing page's own words, and keeps the dialogs' facts the guide states", () => {
    expect(file("src/pages/index.astro")).toContain(NO_COOKIES_SENTENCE);
    const text = flat(pageText(PRIVACY));
    for (const part of [
      "the query sequence;", "the query's name, sent as the FASTA header of the query", "such as ORF-001, and does not contain the record's name",
      "Resuming a search later sends only its request ID", "If no relay is configured, the BLAST module says so and sends nothing",
      "No relay is involved", "the number of results per source, the date range and the open-access choice", "even if you did not tick them",
      "Every provider that is contacted sees your IP address",
    ]) expect(text, part).toContain(part);
    const guide = flat(file("../docs/USER_GUIDE.md"));
    expect(guide).toContain("sent as the FASTA header of the query");
    expect(guide).toContain("For a selected ORF it is the name of the ORF, such as ORF-001");
    expect(guide).toContain("Resuming a search asks");
    expect(guide).toContain("no relay is configured");
  });

  it("states what GDPR Art. 13 asks, in short: controller, purposes, legal basis, recipients, transfers, storage, rights, complaint", () => {
    const text = flat(pageText(PRIVACY));
    for (const part of ["Who is responsible", "Purpose:", "Legal basis:", "Recipient", "outside the EU/EEA", "How long", "access, rectification, erasure and restriction", "object", "Datenschutzbehörde"]) {
      expect(text, part).toContain(part);
    }
    expect(text).not.toMatch(/adequacy|data protection officer|certif|standard contractual/i);
  });

  it("carries the date of the version once, and no 'not legal advice' or 'draft' text on either page", () => {
    expect(LEGAL_VERSION_DATE).toBe("2026-12-20");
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
  });
});
