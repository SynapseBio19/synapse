// SPDX-License-Identifier: AGPL-3.0-or-later
// The Impressum and the privacy policy as built: structure, links, footer, markers.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSiteOnce, cleanupSite, type BuiltSite } from "./buildSite";
import { BROWSER_MEASUREMENT, GENOME_SCALE, VALIDATION, sourceUrl } from "../../src/site/content/validation";
import { LEGAL_LINKS, OWNER } from "../../src/site/content/legal";
import { checkReleaseReady } from "../../scripts/deploy/check-release-ready.mjs";
import { INVENTED_OWNER, MARKER_OWNER } from "../owners";
import { OWNER_INPUT_PATTERN, PAGE_STUB } from "../../src/site/owner-input";
import { pageText, tags, attr } from "./siteChecks";

let site: BuiltSite;
beforeAll(async () => {
  site = await buildSiteOnce();
}, 300_000);
afterAll(() => cleanupSite());

const page = (path: string): string => site.pages.get(path)!;

describe("the legal pages", () => {
  it("are no stubs and have no script", () => {
    for (const path of ["impressum/index.html", "privacy/index.html"]) {
      const html = page(path);
      expect(html, path).not.toContain(PAGE_STUB);
      expect(html, path).not.toMatch(/<script\b/i);
    }
  });

  it("has the Impressum heading and its English subtitle", () => {
    const html = page("impressum/index.html");
    expect(/<h1[^>]*>\s*Impressum\s*<\/h1>/.test(html)).toBe(true);
    expect(pageText(html)).toContain("Legal notice");
  });

  it("links to the eight policy addresses and no other address that leaves the site, each with rel=noopener", () => {
    const html = page("privacy/index.html");
    const own = new Set(Object.values(LEGAL_LINKS).map((l) => l.url));
    const body = html.replace(/<footer[\s\S]*<\/footer>/, "").replace(/<header[\s\S]*<\/header>/, "");
    const bodyLinks = tags(body, "a").map((a) => attr(a, "href") ?? "").filter((h) => /^https?:/.test(h));
    expect(new Set(bodyLinks)).toEqual(own);
    for (const a of tags(body, "a").filter((tag) => /^https?:/.test(attr(tag, "href") ?? ""))) expect(a, a).toMatch(/\srel="[^"]*noopener[^"]*"/);
  });

  it("show the relay's stored data as a definition list with a lifetime for each entry", () => {
    const html = page("privacy/index.html");
    expect(html).toMatch(/<dl\b[^>]*class="[^"]*\bstored\b/);
    expect(html.match(/class="kept"/g)?.length).toBe(6);
  });

  it("are linked from every page's footer, and the privacy page's own sections have anchors", () => {
    for (const [path, html] of site.pages) {
      if (path.startsWith("app/")) continue;
      const footer = /<footer[\s\S]*<\/footer>/.exec(html)?.[0] ?? "";
      expect(footer, path).toContain('href="/impressum/"');
      expect(footer, path).toContain('href="/privacy/"');
    }
    const html = page("privacy/index.html");
    for (const id of ["summary", "controller", "website", "app", "blast", "relay", "literature", "transfers", "rights", "version"]) expect(html, id).toContain(`id="${id}"`);
  });

  it("make no promise the code does not keep: no 'currently', no 'we never'", () => {
    for (const path of ["impressum/index.html", "privacy/index.html"]) {
      const text = pageText(page(path));
      expect(text, path).not.toMatch(/\bcurrently\b|\bat the moment\b|\bnot yet deployed\b|\bwe never\b/i);
    }
    expect(pageText(page("privacy/index.html"))).toContain("pseudonymized, not anonymous");
  });

  it("can say that the Validation page names the source of each result: every row has a source link into the repository", () => {
    const html = page("validation/index.html");
    const claims = [...VALIDATION, ...GENOME_SCALE, ...BROWSER_MEASUREMENT];
    const cells = [...html.matchAll(/<td[^>]*class="claim-source"[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]!);
    expect(cells.length).toBe(claims.length);
    for (const [i, claim] of claims.entries()) expect(cells[i], claim.label).toContain(`href="${sourceUrl(claim.source)}"`);
    expect(pageText(page("impressum/index.html"))).toContain("The Validation page names, next to each result, the document in the software's source repository that it comes from.");
  });
});

describe.each([["as written in legal.ts", undefined, OWNER], ["open markers", MARKER_OWNER, MARKER_OWNER], ["filled-in values", INVENTED_OWNER, INVENTED_OWNER]] as const)(
  "the built pages with owner data: %s",
  (_name, injected, owner) => {
    const values = [owner.name, owner.address, owner.email];
    const open = values.filter((value) => OWNER_INPUT_PATTERN.test(value));
    let built: BuiltSite;
    beforeAll(async () => {
      built = await buildSiteOnce(injected);
    }, 300_000);

    it("shows the three values on both pages, no other marker and no other e-mail address", () => {
      for (const path of ["impressum/index.html", "privacy/index.html"]) {
        const text = pageText(built.pages.get(path)!);
        for (const value of values) expect(text, `${path}: ${value}`).toContain(value);
        const markers = new Set([...text.matchAll(new RegExp(OWNER_INPUT_PATTERN.source, "g"))].map((m) => m[0]));
        expect([...markers].sort(), path).toEqual([...open].sort());
        const addresses = new Set(text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []);
        expect([...addresses], path).toEqual(OWNER_INPUT_PATTERN.test(owner.email) ? [] : [owner.email]);
      }
    });

    it("is accepted by the release-ready check exactly when no marker is open", () => {
      const problems: string[] = checkReleaseReady(built.dir);
      if (open.length === 0) expect(problems).toEqual([]);
      else {
        expect(problems.filter((problem) => !problem.includes("open owner marker"))).toEqual([]);
        for (const value of open) expect(problems.some((problem) => problem.includes(value)), value).toBe(true);
      }
    });
  },
);
