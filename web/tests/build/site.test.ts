// SPDX-License-Identifier: AGPL-3.0-or-later
// `npm run test:build`: the whole public site, built once for production and checked page by page.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSiteOnce, cleanupSite, type BuiltSite } from "./buildSite";
import { NOT_VALIDATED, BROWSER_MEASUREMENT, GENOME_SCALE, VALIDATION } from "../../src/site/content/validation";
import { INSTALL_COMMANDS, INSTALL_REQUIREMENT, INSTALL_START, WEB_APP_SENTENCE } from "../../src/site/content/install";
import { SCREENS, caption } from "../../src/site/content/screens";
import { TERMINAL_ONLY, TOOLS } from "../../src/site/content/tools";
import { OWNER_INPUT_PATTERN, PAGE_STUB } from "../../src/site/owner-input";
import { loadCitation } from "../../src/site/content/citation";
import { HERO_FILM } from "../../src/site/content/heroFilm";
import {
  attr, bannedWordProblems, britishSpellingProblems, copyRuleProblems, crisprProblems, externalCssLoads, externalLoads, jpegSize, linkProblems, localBlastProblems,
  manifestProblems, normalizeSpace, pageText, plannerProblems, screenImageProblems, stylesheetPaths, tags, type ScreenEntry, type ScreensEnv,
} from "./siteChecks";

let site: BuiltSite;
beforeAll(async () => {
  site = await buildSiteOnce();
}, 300_000);
afterAll(() => cleanupSite());

/** The pages of the site proper: every .html file outside the app (and the 404 page, which has no address of its own). */
function contentPages(): [string, string][] {
  return [...site.pages].filter(([path]) => !path.startsWith("app/"));
}

/** "features/index.html" -> "/features/", "index.html" -> "/". */
function urlOf(path: string): string {
  return "/" + path.replace(/(^|\/)index\.html$/, "$1");
}


describe("the whole site", () => {
  it("has the expected pages", () => {
    const paths = contentPages().map(([path]) => path).sort();
    expect(paths).toEqual([
      "404.html", "about/index.html", "docs/index.html", "download/index.html", "features/index.html",
      "impressum/index.html", "index.html", "privacy/index.html", "validation/index.html",
    ]);
    expect(site.pages.has("app/index.html")).toBe(true);
  });

  it("is not an empty page without JavaScript: the app says so, links the website, and has the site's icon and a description", () => {
    const app = site.pages.get("app/index.html")!;
    const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(app)?.[1] ?? "";
    expect(pageText(noscript).replace(/\s+/g, " ").trim()).toBe("The Synapse app needs JavaScript; without it you can still read about Synapse on the website .");
    expect(tags(noscript, "a").map((a) => attr(a, "href"))).toEqual(["/"]);
    expect(tags(app, "link").filter((l) => attr(l, "rel") === "icon").map((l) => attr(l, "href"))).toEqual(["/brand/favicon.svg", "/brand/favicon-32.png"]);
    expect(attr(tags(app, "meta").find((m) => attr(m, "name") === "description") ?? "", "content")).toContain("Synapse");
  });

  it("gives every page lang, one h1, a title, a description, a canonical URL and the footer links", () => {
    for (const [path, html] of contentPages()) {
      expect(html, path).toMatch(/<html lang="en"/);
      expect(html.match(/<h1[\s>]/g)?.length, `${path}: h1 count`).toBe(1);
      expect(/<title>([^<]+)<\/title>/.exec(html)?.[1]?.trim().length, `${path}: title`).toBeGreaterThan(0);
      expect(attr(tags(html, "meta").find((m) => attr(m, "name") === "description") ?? "", "content")?.length, `${path}: description`).toBeGreaterThan(0);
      const canonical = attr(tags(html, "link").find((l) => attr(l, "rel") === "canonical") ?? "", "href");
      expect(canonical, `${path}: canonical`).toMatch(/^https:\/\/synapse-gen\.com\//);
      expect(html, `${path}: source link`).toContain('href="https://github.com/SynapseBio19/synapse"');
      expect(html, `${path}: licence link`).toContain('href="https://github.com/SynapseBio19/synapse/blob/main/LICENSE"');
      expect(html, `${path}: licence name`).toContain("GNU AGPL-3.0-or-later");
    }
  });

  it("titles the pages: '<title> · Synapse', and the landing page 'Synapse — <slogan>'", () => {
    const title = (html: string) => /<title>([^<]+)<\/title>/.exec(html)![1];
    expect(title(site.pages.get("index.html")!)).toMatch(/^Synapse — /);
    expect(title(site.pages.get("features/index.html")!)).toBe("Features · Synapse");
  });

  it("makes the canonical URL of each page its own address", () => {
    for (const [path, html] of contentPages()) {
      if (path === "404.html") continue;
      const canonical = attr(tags(html, "link").find((l) => attr(l, "rel") === "canonical") ?? "", "href");
      expect(canonical, path).toBe(`https://synapse-gen.com${urlOf(path)}`);
    }
  });

  it("resolves every internal link and source, has no relative href, and every fragment is an id on its target page", () => {
    const exists = (rel: string) => existsSync(join(site.dir, rel)) && statSync(join(site.dir, rel)).isFile();
    expect(linkProblems({ pages: site.pages, exists })).toEqual([]);
  });

  it("has a 404 page that works from any depth (absolute links only)", () => {
    const html = site.pages.get("404.html")!;
    expect(html).toContain("Page not found");
    for (const tag of [...tags(html, "a"), ...tags(html, "link")]) {
      const ref = attr(tag, "href");
      if (ref && attr(tag, "rel") !== "canonical") expect(ref, ref).toMatch(/^(\/|https:\/\/|#)/);
    }
  });

  it("lists every content page, and not the 404 page or the app, in the sitemap", () => {
    expect(existsSync(join(site.dir, "sitemap.xml"))).toBe(true);
    const xml = readFile("sitemap.xml");
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const expected = contentPages().filter(([path]) => path !== "404.html").map(([path]) => `https://synapse-gen.com${urlOf(path)}`);
    expect(locs.sort()).toEqual(expected.sort());
    expect(xml).not.toContain("404");
    expect(xml).not.toContain("/app");
  });

  it("names the sitemap in robots.txt", () => {
    expect(readFile("robots.txt")).toContain("Sitemap: https://synapse-gen.com/sitemap.xml");
  });

  it("loads nothing from another origin (pages and the CSS they use)", () => {
    const stylesheets = new Set<string>();
    for (const [path, html] of contentPages()) {
      expect(externalLoads(html), path).toEqual([]);
      for (const href of stylesheetPaths(html)) stylesheets.add(href);
    }
    // Astro inlines small stylesheets as <style> (covered by externalLoads) and links larger ones; the site's CSS must be one of the two.
    expect(contentPages().every(([, html]) => /<style\b/.test(html) || stylesheetPaths(html).length > 0)).toBe(true);
    for (const href of stylesheets) expect(externalCssLoads(readFile(href.replace(/^\//, ""))), href).toEqual([]);
  });

  it("carries no known analytics or tracking marker on any content page", () => {
    // Scripts and other origins are already refused by the two checks around this one; this names what a tracker would look like.
    const markers = /googletagmanager|google-analytics|gtag\(|\bga\(|plausible|matomo|\b_paq\b|hotjar|fbq\(|segment\.com|mixpanel|clarity\.ms|posthog|umami/i;
    for (const [path, html] of contentPages()) expect(html.match(markers)?.[0], path).toBeUndefined();
  });

  it("carries no inline script and no inline event handler", () => {
    for (const [path, html] of contentPages()) {
      // Any <script> element with a body (or without src) is an inline script; the hero module (Task 8) will be the one exception.
      for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        expect(attr(`<script ${match[1]}>`, "src"), `${path}: inline script`).toBeDefined();
        expect(match[2]!.trim(), `${path}: script body`).toBe("");
      }
      expect(html, `${path}: inline handler`).not.toMatch(/\son[a-z]+\s*=\s*"/i);
    }
  });

  it("references the Python engine on no page outside the app", () => {
    for (const [path, html] of contentPages()) expect(html, path).not.toContain("/app/engine/");
  });
});

function readFile(name: string): string {
  return readFileSync(join(site.dir, name), "utf-8");
}

describe("the copy rules", () => {
  // The rendered user guide (/docs/) is a document of its own that says what is not validated; Task 4 decides how the rules apply there.
  const rulePages = (): [string, string][] => contentPages().filter(([path]) => path !== "docs/index.html");

  it("holds on every content page (the user guide aside)", () => {
    expect(rulePages().length).toBeGreaterThan(0);
    for (const [path, html] of rulePages()) expect(copyRuleProblems(html, NOT_VALIDATED), path).toEqual([]);
  });
});

describe("the documentation page", () => {
  const docs = (): string => site.pages.get("docs/index.html")!;
  const ids = (html: string, levels: string): string[] => [...html.matchAll(new RegExp(`<h([${levels}])\\b[^>]*\\sid="([^"]+)"`, "g"))].map((m) => m[2]!);

  it("holds the guide's new section about the browser, under one h1 and with no script", () => {
    expect(docs()).toContain('id="using-synapse-in-the-browser"');
    expect(docs().match(/<h1[\s>]/g)?.length).toBe(1);
    expect(docs()).toMatch(/<h1[^>]*>\s*Documentation\s*<\/h1>/);
    expect(docs()).not.toMatch(/<script\b/i);
  });

  it("has a table of contents that links every h2 and h3 of the guide but not the guide's own Contents list", () => {
    const toc = /<nav[^>]*aria-label="Contents of the user guide"[\s\S]*?<\/nav>/.exec(docs())?.[0] ?? "";
    expect(toc).not.toBe("");
    const linked = [...toc.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    const guideIds = ids(docs().slice(docs().indexOf('<div class="guide"')), "23");
    expect(linked).toEqual(guideIds.filter((id) => id !== "contents"));
    expect(linked).toContain("using-synapse-in-the-browser");
    expect(linked).not.toContain("contents");
  });

  it("gives the headings the same ids as the app's Help page", () => {
    const app = site.pages.get("app/index.html")!;
    const template = /<template id="user-guide">([\s\S]*?)<\/template>/.exec(app)?.[1] ?? "";
    expect(template).not.toBe("");
    const fromGuide = ids(docs().slice(docs().indexOf('<div class="guide"')), "123456");
    // The page's own title replaces the guide's h1.
    // The page also leaves out the guide's own Contents section, which the app's Help keeps in the text.
    expect(ids(template, "123456").filter((id) => id !== "synapse-user-guide" && id !== "contents")).toEqual(fromGuide);
    expect(ids(template, "123456")).toContain("contents");
    expect(fromGuide).not.toContain("contents");
    expect(docs()).not.toMatch(/<h2[^>]*>\s*(<a[^>]*>)?\s*Contents\s*(<\/a>)?\s*<\/h2>/);
  });

  it("gives every https link rel=noopener, and puts every table in its own labelled scroll box", () => {
    const guide = docs().slice(docs().indexOf('<div class="guide"'), docs().indexOf("</main>"));
    const links = [...guide.matchAll(/<a\b[^>]*\shref="https:[^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(links.length).toBeGreaterThan(1);
    for (const link of links) expect(link, link).toMatch(/\srel="[^"]*noopener[^"]*"/);
    const tables = docs().match(/<table\b/g) ?? [];
    const boxes = [...docs().matchAll(/<div class="table-scroll" role="group" aria-label="(Table: [^"]+)" tabindex="0"><table\b/g)].map((m) => m[1]);
    expect(tables.length).toBeGreaterThan(2);
    expect(boxes.length).toBe(tables.length);
    expect(new Set(boxes).size).toBe(boxes.length);
  });

  it("lists the contents twice, as a details element for phones and a plain list for wide screens, with no tab stop of their own", () => {
    const navs = docs().match(/<nav[^>]*aria-label="Contents of the user guide"[^>]*>/g) ?? [];
    expect(navs.length).toBe(2);
    for (const nav of navs) expect(nav).not.toMatch(/tabindex/);
    const hrefs = (html: string) => [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    const [narrow, wide] = [...docs().matchAll(/<nav[^>]*aria-label="Contents of the user guide"[\s\S]*?<\/nav>/g)].map((m) => m[0]);
    expect(narrow).toContain("<details");
    expect(wide).not.toContain("<details");
    expect(hrefs(wide!)).toEqual(hrefs(narrow!));
  });

  it("points the 'Web app' notes at the app, and the repository links at GitHub", () => {
    expect(docs()).toMatch(/href="\/app"/);
    expect(docs()).toContain('href="https://github.com/SynapseBio19/synapse/blob/main/docs/BENCHMARKS.md"');
  });
});

describe("the shell's own details", () => {
  it("prints the version of pyproject.toml in every footer", () => {
    const version = /^version = "(.+)"$/m.exec(readFileSync("../pyproject.toml", "utf-8"))![1];
    for (const [path, html] of contentPages()) {
      expect(/<footer[\s\S]*<\/footer>/.exec(html)?.[0], path).toContain(`<p>Synapse ${version}</p>`);
    }
  });

  it("marks only the 404 page noindex", () => {
    for (const [path, html] of contentPages()) {
      const noindex = tags(html, "meta").some((m) => attr(m, "name") === "robots" && attr(m, "content") === "noindex");
      expect(noindex, path).toBe(path === "404.html");
    }
  });
});

describe("the brand images", () => {
  const SIZES: [string, number, number][] = [
    ["favicon-32.png", 32, 32], ["apple-touch-icon.png", 180, 180], ["icon-192.png", 192, 192], ["icon-512.png", 512, 512], ["og-image.png", 1200, 630],
  ];
  it("has every PNG at exactly its size (read from the IHDR header)", () => {
    for (const [name, width, height] of SIZES) {
      const file = join(site.dir, "brand", name);
      expect(existsSync(file), name).toBe(true);
      const bytes = readFileSync(file);
      expect(bytes.subarray(1, 4).toString("latin1"), `${name}: PNG signature`).toBe("PNG");
      expect(bytes.subarray(12, 16).toString("latin1"), `${name}: IHDR`).toBe("IHDR");
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], name).toEqual([width, height]);
    }
  });

  it("draws the logo and the favicon as small vector files without an embedded raster", () => {
    for (const name of ["logo-mark.svg", "favicon.svg"]) {
      const file = join(site.dir, "brand", name);
      expect(existsSync(file), name).toBe(true);
      const text = readFileSync(file, "utf-8");
      expect(statSync(file).size, `${name}: size`).toBeLessThan(3000);
      expect(text, `${name}: root`).toMatch(/^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      expect(text, `${name}: closed`).toMatch(/<\/svg>\s*$/);
      expect(text, `${name}: no raster`).not.toMatch(/<image\b|data:image|base64/i);
      expect(text, `${name}: viewBox`).toContain('viewBox="0 0 64 64"');
      // Well-formed enough: every opened tag is closed or self-closed.
      const stack: string[] = [];
      for (const m of text.matchAll(/<(\/?)([a-zA-Z][\w:-]*)\b[^>]*?(\/?)>/g)) {
        if (m[3]) continue;
        if (m[1]) expect(stack.pop(), name).toBe(m[2]);
        else stack.push(m[2]!);
      }
      expect(stack, `${name}: unclosed`).toEqual([]);
    }
    const mark = readFileSync(join(site.dir, "brand", "logo-mark.svg"), "utf-8");
    expect(mark).toContain('role="img"');
    expect(mark).toContain("<title>Synapse</title>");
    // The owner approved the original's colors (cyan strokes above, blue below, cyan dots), not the site's color tokens.
    for (const color of ["#06f4f4", "#3278de", "#01f5fb", "#01dafb"]) expect(mark, color).toContain(color);
    expect(mark).not.toContain("#22d3ee");
    expect(readFileSync(join(site.dir, "brand", "favicon.svg"), "utf-8")).toContain("#060b14");
  });

  it("links the icons and the Open Graph image in the head of every page", () => {
    for (const [path, html] of contentPages()) {
      const links = tags(html, "link");
      const hrefOf = (rel: string, extra?: (l: string) => boolean) => attr(links.find((l) => attr(l, "rel") === rel && (!extra || extra(l))) ?? "", "href");
      expect(hrefOf("icon", (l) => attr(l, "type") === "image/svg+xml"), `${path}: favicon.svg`).toBe("/brand/favicon.svg");
      expect(hrefOf("icon", (l) => attr(l, "type") === "image/png"), `${path}: favicon-32.png`).toBe("/brand/favicon-32.png");
      expect(hrefOf("apple-touch-icon"), `${path}: apple-touch-icon`).toBe("/brand/apple-touch-icon.png");
      const meta = (property: string) => attr(tags(html, "meta").find((m) => attr(m, "property") === property) ?? "", "content");
      expect(meta("og:image"), `${path}: og:image`).toBe("https://synapse-gen.com/brand/og-image.png");
      expect(meta("og:image:width"), `${path}: og:image:width`).toBe("1200");
      expect(meta("og:image:height"), `${path}: og:image:height`).toBe("630");
      const twitter = attr(tags(html, "meta").find((m) => attr(m, "name") === "twitter:image") ?? "", "content");
      expect(twitter, `${path}: twitter:image`).toBe("https://synapse-gen.com/brand/og-image.png");
    }
  });

  it("shows the mark in the header as a decorative image (the link already has its name)", () => {
    for (const [path, html] of contentPages()) {
      const header = /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? "";
      const img = tags(header, "img").find((i) => attr(i, "src") === "/brand/logo-mark.svg");
      expect(img, `${path}: header mark`).toBeDefined();
      expect(attr(img!, "alt"), `${path}: alt`).toBe("");
      // The mark is cropped to its own extent by a wrapper (the file's 64-unit square has wide empty sides).
      expect(header, `${path}: crop wrapper`).toMatch(/<span class="brand-mark-crop"[^>]*>\s*<img\b[^>]*logo-mark\.svg/);
    }
  });
});

describe("the checks can fail (small inputs of their own)", () => {
  const external = (html: string) => externalLoads(`<html><head>${html}</head><body></body></html>`);
  it("finds every kind of load from another origin", () => {
    expect(external('<script src="https://x.test/a.js"></script>')).toHaveLength(1);
    expect(external('<link rel="stylesheet" href="//x.test/a.css">')).toHaveLength(1);
    expect(external('<img src="http://x.test/a.png">')).toHaveLength(1);
    expect(external('<img src="/a.png" srcset="/a.png 1x, https://x.test/b.png 2x">')).toHaveLength(1);
    expect(external('<video poster="https://x.test/p.jpg"></video>')).toHaveLength(1);
    expect(external('<embed src="https://x.test/e">')).toHaveLength(1);
    expect(external('<object data="https://x.test/o"></object>')).toHaveLength(1);
    expect(external('<iframe src="https://x.test/"></iframe>')).toHaveLength(1);
    expect(external('<form action="https://x.test/post"></form>')).toHaveLength(1);
    expect(external('<meta http-equiv="refresh" content="0; url=https://x.test/">')).toHaveLength(1);
    expect(external("<style>@import 'https://x.test/a.css'; a{background:url(https://x.test/b.png)}</style>")).toHaveLength(2);
    expect(external('<p style="background: url(\'//x.test/b.png\')"></p>')).toHaveLength(1);
  });
  it("allows links to other sites, canonical, og:url and local loads", () => {
    expect(external('<link rel="canonical" href="https://synapse-gen.com/">')).toEqual([]);
    expect(external('<meta property="og:url" content="https://synapse-gen.com/">')).toEqual([]);
    expect(externalLoads('<a href="https://github.com/x">x</a><img src="/a.png" srcset="/a.png 1x"><form action="/x"></form>')).toEqual([]);
    expect(externalCssLoads("a{background:url(/a.png)} b{background:url(data:image/png;base64,AAAA)}")).toEqual([]);
  });
  it("finds url() and @import to another origin in CSS", () => {
    expect(externalCssLoads('@import "https://x.test/a.css"; a{background:url("https://x.test/b.png")}')).toHaveLength(2);
  });

  const page = (html: string) => `<html><body>${html}</body></html>`;
  const env = (pages: Record<string, string>) => {
    const map = new Map(Object.entries(pages));
    return { pages: map, exists: (rel: string) => map.has(rel) };
  };
  it("fails on a relative href, a missing target and a missing fragment", () => {
    expect(linkProblems(env({ "index.html": page('<a href="x/">x</a>') }))).toHaveLength(1);
    expect(linkProblems(env({ "index.html": page('<a href="/gone/">x</a>') }))).toHaveLength(1);
    expect(linkProblems(env({ "index.html": page('<a href="/a/#nope">x</a>'), "a/index.html": page('<h2 id="yes">y</h2>') }))).toHaveLength(1);
    expect(linkProblems(env({ "index.html": page('<a href="#nope">x</a>') }))).toHaveLength(1);
  });
  it("accepts a good link, a present fragment, other sites and the app's own links", () => {
    expect(linkProblems(env({
      "index.html": page('<a href="/a/#yes">x</a><a href="#top" id="top">t</a><a href="https://github.com/x">g</a><a href="mailto:a@b.c">m</a>'),
      "a/index.html": page('<h2 id="yes">y</h2>'),
    }))).toEqual([]);
    expect(linkProblems(env({ "index.html": page('<a href="/app#module">x</a>'), "app/index.html": page("") }))).toEqual([]);
  });
});

describe("the copy-rule checks can fail (small inputs of their own)", () => {
  const body = (html: string) => `<html><head><title>T</title></head><body>${html}</body></html>`;

  it("finds the banned words in text, in attributes, split by tags, in any case, and lets the NOT_VALIDATED sentence pass", () => {
    expect(bannedWordProblems(body("<p>An AI-powered tool</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>An AI powered tool</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>AI-<b>powered</b></p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>AI&#8209;powered</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>An INTELLIGENT assistant</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>Experimentally   validated results</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>Searches global databases</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(`<html><head><meta name="description" content="intelligent"></head><body></body></html>`, NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body('<img src="/a.png" alt="AI-powered">'), NOT_VALIDATED)).toHaveLength(1);
    // The sentence is allowed, but not an extra "experimentally validated" next to it.
    expect(bannedWordProblems(body(`<p>${NOT_VALIDATED}</p>`), NOT_VALIDATED)).toEqual([]);
    expect(bannedWordProblems(body(`<p>${NOT_VALIDATED.replace("'", "&#39;")} It is experimentally validated.</p>`), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>Synapse is   research and teaching software and is not\n experimentally or clinically validated.</p>"), NOT_VALIDATED)).toEqual([]);
    expect(bannedWordProblems(body("<p>Searches NCBI and four literature providers. Validated against Primer3.</p>"), NOT_VALIDATED)).toEqual([]);
  });

  it("fails on a Planner without 'Coming soon' in its card, accepts it with (any case), and fails on a link to the app", () => {
    const card = (inner: string) => body(`<ul><li><h3>AI Experiment Planner</h3>${inner}</li><li><h3>Other</h3><span>Coming soon</span></li></ul>`);
    expect(plannerProblems(card("<p>Plans experiments.</p>"))).toHaveLength(1); // another card's "Coming soon" does not count
    expect(plannerProblems(card('<span class="badge">Coming soon</span>'))).toEqual([]);
    expect(plannerProblems(card("<span>COMING SOON</span>"))).toEqual([]);
    expect(plannerProblems(card("<span>coming soon</span>"))).toEqual([]);
    expect(plannerProblems(card('<span>Coming soon</span><a href="/app">Open</a>'))).toHaveLength(1);
    expect(plannerProblems(body('<article><a href="/app#planner"><h3>AI Experiment Planner</h3></a><span>Coming soon</span></article>'))).not.toEqual([]);
    expect(plannerProblems(body('<article><a href="/features/">AI Experiment Planner</a><span>Coming soon</span></article>'))).toEqual([]);
    expect(plannerProblems(body("<p>The AI   Experiment Planner is planned.</p>"))).toHaveLength(1);
    expect(plannerProblems(body("<p>The AI Experiment Planner is coming soon.</p>"))).toEqual([]);
    expect(plannerProblems(`<html><head><meta name="description" content="The AI Experiment Planner"></head><body><p>Coming soon</p></body></html>`)).toHaveLength(1);
    expect(plannerProblems(body("<p>No planner here.</p>"))).toEqual([]);
  });

  it("fails on CRISPR without 'Limited' or without the two limits in its card, and accepts a complete card", () => {
    const limits = "No CFD score and no genome-wide off-target search.";
    const card = (inner: string) => body(`<article><h3>CRISPR</h3>${inner}</article><article><h3>Other</h3><span>Limited</span><p>${limits}</p></article>`);
    expect(crisprProblems(card(`<span>Limited</span><p>${limits}</p>`))).toEqual([]);
    expect(crisprProblems(card(`<p>${limits}</p>`))).toHaveLength(1);
    expect(crisprProblems(card("<span>Limited</span>"))).toHaveLength(2);
    expect(crisprProblems(card("<span>Limited</span><p>No CFD score.</p>"))).toHaveLength(1);
    expect(crisprProblems(card("<span>Limited</span><p>No genome-wide off-target search.</p>"))).toHaveLength(1);
    expect(crisprProblems(card("<span>limited</span><p>no cfd score, no genome-wide off-target search</p>"))).toHaveLength(1); // "Limited" is the label
    expect(crisprProblems(card("<span>Limited</span>"), { limits: false })).toEqual([]);
    expect(crisprProblems(card(`<p>${limits}</p>`), { limits: false })).toHaveLength(1);
    expect(crisprProblems(body(`<p>CRISPR guide design is Limited: ${limits}</p>`))).toEqual([]);
    expect(crisprProblems(body("<p>CRISPR guides.</p>"))).toHaveLength(3);
    expect(crisprProblems(body("<p>No gene editing here.</p>"))).toEqual([]);
  });

  it("fails on local BLAST databases named without the terminal or desktop version", () => {
    expect(localBlastProblems(body("<p>Searches local BLAST databases.</p>"))).toHaveLength(1);
    expect(localBlastProblems(body("<p>Local BLAST+ needs a database.</p>"))).toHaveLength(1);
    expect(localBlastProblems(body("<p>The terminal version searches local BLAST databases.</p>"))).toEqual([]);
    expect(localBlastProblems(body("<li>BLAST: local databases in the desktop version</li>"))).toEqual([]);
    expect(localBlastProblems(body("<p>BLAST on NCBI's servers.</p>"))).toEqual([]);
  });

  it("fails on the British spelling licence in any form and accepts license", () => {
    expect(britishSpellingProblems(body("<p>The licence is AGPL.</p>"))).toHaveLength(1);
    expect(britishSpellingProblems(body("<dl><dt>Licence</dt></dl>"))).toHaveLength(1);
    expect(britishSpellingProblems(body("<p>Both licences apply.</p>"))).toHaveLength(1);
    expect(britishSpellingProblems(body('<a title="Licence">x</a>'))).toHaveLength(1);
    expect(britishSpellingProblems(body("<p>The license is AGPL; a licensee may copy it.</p>"))).toEqual([]);
    expect(copyRuleProblems(body("<p>The licence</p>"), NOT_VALIDATED)).toHaveLength(1);
  });

  it("judges a mention by the card, the card class or the section around it, never by text elsewhere on the page", () => {
    const elsewhere = "<p>Coming soon. Limited. No CFD score and no genome-wide off-target search.</p>";
    // A class containing "card" makes a div a card.
    expect(plannerProblems(body(`<div class="tool-card"><h3>AI Experiment Planner</h3></div><div class="tool-card"><span>Coming soon</span></div>`))).toHaveLength(1);
    expect(plannerProblems(body(`<div class="tool-card"><h3>AI Experiment Planner</h3><span>Coming soon</span></div>`))).toEqual([]);
    expect(crisprProblems(body(`<div class="card"><h3>CRISPR</h3></div>${elsewhere}`))).toHaveLength(3);
    expect(plannerProblems(body(`<div class="card"><h3>AI Experiment Planner</h3><a href="/app">Try</a><span>Coming soon</span></div>`))).toHaveLength(1);
    // A section without a nearer card is its own unit.
    expect(plannerProblems(body(`<section><div>AI Experiment Planner</div></section>${elsewhere}`))).toHaveLength(1);
    expect(plannerProblems(body(`<section><div>AI Experiment Planner</div><div>Coming soon</div></section>`))).toEqual([]);
    expect(plannerProblems(body(`<section><div>AI Experiment Planner</div></section><section><div>Coming soon</div></section>`))).toHaveLength(1);
    expect(crisprProblems(body(`<section><div>CRISPR</div></section>${elsewhere}`))).toHaveLength(3);
    // A card nested in a section is judged by the card.
    expect(plannerProblems(body(`<section><span>Coming soon</span><article><h3>AI Experiment Planner</h3></article></section>`))).toHaveLength(1);
    expect(localBlastProblems(body(`<section><div>Local BLAST databases</div></section><p>desktop</p>`))).toHaveLength(1);
  });

  it("finds 'experimentally-validated' with a hyphen and words split by inline tags", () => {
    expect(bannedWordProblems(body("<p>Results are experimentally-validated.</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>Results are experimentally&#8209;validated.</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>An intel<b>ligent</b> tool</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>An intel<span class=\"x\">li</span><em>gent</em> tool</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>An intel&shy;ligent tool</p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>experimental<i>ly</i> valid<b>ated</b></p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>AI<span>-</span>pow<b>ered</b></p>"), NOT_VALIDATED)).toHaveLength(1);
    expect(bannedWordProblems(body("<p>glo<b>bal</b> databases</p>"), NOT_VALIDATED)).toHaveLength(1);
    // Block tags still separate words: "intel" and "ligent" in two paragraphs are two words.
    expect(bannedWordProblems(body("<p>intel</p><p>ligent</p>"), NOT_VALIDATED)).toEqual([]);
    expect(bannedWordProblems(body("<p>experimentally</p><p>validated</p>"), NOT_VALIDATED)).toHaveLength(1); // separated only by a block boundary, the two words still read as the phrase
    expect(bannedWordProblems(body(`<p>${NOT_VALIDATED.split(" ").join("<b> </b>")}</p>`), NOT_VALIDATED)).toEqual([]);
  });

  it("finds a Planner whose name is split by inline tags", () => {
    expect(plannerProblems(body("<article><h3>AI Experiment <em>Planner</em></h3></article>"))).toHaveLength(1);
    expect(plannerProblems(body("<article><h3>AI <b>Experiment</b> Planner</h3><span>Coming soon</span></article>"))).toEqual([]);
  });

  it("combines every rule", () => {
    expect(copyRuleProblems(body("<p>intelligent</p><p>CRISPR</p><p>AI Experiment Planner</p><p>local databases</p>"), NOT_VALIDATED).length).toBeGreaterThanOrEqual(6);
    expect(copyRuleProblems(body("<p>Plain text.</p>"), NOT_VALIDATED)).toEqual([]);
  });
});

// ---- The real screenshots of the app --------------------------------------------------------------------------------

const SCREENS_DIR = fileURLToPath(new URL("../../public/screens/", import.meta.url));
const realScreens = (): ScreensEnv => ({
  manifest: JSON.parse(readFileSync(join(SCREENS_DIR, "manifest.json"), "utf-8")) as ScreenEntry[],
  read: (name) => (existsSync(join(SCREENS_DIR, name)) ? readFileSync(join(SCREENS_DIR, name)) : undefined),
});

describe("the screenshots of the app (public/screens)", () => {
  it("lists the five expected files, each a JPEG of 1440x900 up to 350 kB, with title, alt, module, commit, date and version", () => {
    expect(manifestProblems(realScreens())).toEqual([]);
  });

  it("is referenced on every built page only with a file of the manifest, its alt text and its real size", () => {
    const env = realScreens();
    for (const [path, html] of site.pages) expect(screenImageProblems(html, env), path).toEqual([]);
  });
});

describe("the screenshot checks can fail (small inputs of their own)", () => {
  const jpeg = (width: number, height: number, extra = 0): Uint8Array => {
    const bytes = new Uint8Array(30 + extra);
    bytes.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255], 0);
    return bytes;
  };
  const entry = (over: Partial<Record<string, unknown>> = {}): ScreenEntry => ({
    file: "a.jpg", title: "T", alt: "Alt text", module: "M", input: "data/examples/pUC19.fasta", synapseVersion: "0.2.0", commit: "abc1234",
    date: "2026-12-19", viewport: "1440x900", ...over,
  });
  const env = (entries: ScreenEntry[], files: Record<string, Uint8Array>): ScreensEnv => ({ manifest: entries, read: (n) => files[n] });
  const img = (attrs: string) => `<p><img ${attrs}></p>`;
  const good = `src="/screens/a.jpg" alt="Alt text" width="1440" height="900"`;
  const base = env([entry()], { "a.jpg": jpeg(1440, 900) });

  it("reads the size of a JPEG and refuses other bytes", () => {
    expect(jpegSize(jpeg(1440, 900))).toEqual({ width: 1440, height: 900 });
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeUndefined();
  });

  it("accepts a good image and fails on a missing file, an unlisted file, an empty or different alt", () => {
    expect(screenImageProblems(img(good), base)).toEqual([]);
    expect(screenImageProblems(img(good.replace("a.jpg", "gone.jpg")), env([entry({ file: "gone.jpg" })], {}))).toEqual([expect.stringContaining("does not exist")]);
    expect(screenImageProblems(img(good.replace("a.jpg", "gone.jpg")), base)).toEqual(expect.arrayContaining([expect.stringContaining("does not exist"), expect.stringContaining("not in the manifest")]));
    expect(screenImageProblems(img(good.replace("a.jpg", "b.jpg")), env([entry()], { "a.jpg": jpeg(1440, 900), "b.jpg": jpeg(1440, 900) }))).toEqual([expect.stringContaining("not in the manifest")]);
    expect(screenImageProblems(img(good.replace('alt="Alt text"', 'alt=""')), base)).toEqual([expect.stringContaining("missing or empty")]);
    expect(screenImageProblems(img(good.replace(' alt="Alt text"', "")), base)).toEqual([expect.stringContaining("missing or empty")]);
    expect(screenImageProblems(img(good.replace("Alt text", "Another")), base)).toEqual([expect.stringContaining("differs")]);
  });

  it("fails on missing or wrong width and height and on a file over 350 kB", () => {
    expect(screenImageProblems(img(good.replace(' width="1440"', "")), base)).toEqual([expect.stringContaining("width attribute is missing")]);
    expect(screenImageProblems(img(good.replace(' height="900"', "")), base)).toEqual([expect.stringContaining("height attribute is missing")]);
    expect(screenImageProblems(img(good.replace('width="1440"', 'width="720"')), base)).toEqual([expect.stringContaining('width="720"')]);
    expect(screenImageProblems(img(good.replace('height="900"', 'height="450"')), base)).toEqual([expect.stringContaining('height="450"')]);
    expect(screenImageProblems(img(good), env([entry()], { "a.jpg": jpeg(1440, 900, 360 * 1024) }))).toEqual([expect.stringContaining("over 350 kB")]);
  });

  it("compares the alt text as the reader sees it, with the entities of the HTML decoded", () => {
    const withAmp = env([entry({ alt: "Method & limits" })], { "a.jpg": jpeg(1440, 900) });
    expect(screenImageProblems(img(good.replace("Alt text", "Method &#38; limits")), withAmp)).toEqual([]);
    expect(screenImageProblems(img(good.replace("Alt text", "Method &amp; limits")), withAmp)).toEqual([]);
    expect(screenImageProblems(img(good.replace("Alt text", "Method &amp; limit")), withAmp)).toEqual([expect.stringContaining("differs")]);
  });

  it("ignores other images", () => {
    expect(screenImageProblems(img(`src="/brand/logo-mark.svg" alt=""`), base)).toEqual([]);
  });

  it("fails the manifest for missing entries, files, wrong size, no JPEG, empty fields and a big file", () => {
    const five = ["sequence-overview", "orf-map", "restriction-map", "primer-design", "reports-export"].map((n) => `${n}.jpg`);
    const entries = five.map((file) => entry({ file }));
    const files = Object.fromEntries(five.map((f) => [f, jpeg(1440, 900)]));
    expect(manifestProblems(env(entries, files))).toEqual([]);
    expect(manifestProblems(env(entries.slice(1), files))).toEqual([expect.stringContaining("no entry for sequence-overview.jpg")]);
    expect(manifestProblems(env(entries, { ...files, "orf-map.jpg": undefined as never }))).toEqual([expect.stringContaining("does not exist")]);
    expect(manifestProblems(env(entries, { ...files, "orf-map.jpg": jpeg(1440, 800) }))).toEqual([expect.stringContaining("1440x800")]);
    expect(manifestProblems(env(entries, { ...files, "orf-map.jpg": new Uint8Array([0x89, 0x50, 0x4e, 0x47]) }))).toEqual([expect.stringContaining("not a JPEG")]);
    expect(manifestProblems(env(entries, { ...files, "orf-map.jpg": jpeg(1440, 900, 360 * 1024) }))).toEqual([expect.stringContaining("over 350 kB")]);
    for (const key of ["title", "alt", "module", "commit", "date", "synapseVersion"]) {
      const broken = entries.map((e, i) => (i === 0 ? { ...e, [key]: "" } : e));
      expect(manifestProblems(env(broken, files)), key).toEqual([expect.stringContaining(`${key} is missing`)]);
    }
  });
});

// ---- Features, Validation, Download, About ----------------------------------------------------------------------------

describe("Features, Validation, Download and About/Cite", () => {
  const page = (path: string): string => site.pages.get(path)!;
  const text = (path: string): string => pageText(page(path));
  const h1 = (path: string): string => pageText(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(page(path))![1]!);
  const pyprojectVersion = /^version = "(.+)"$/m.exec(readFileSync("../pyproject.toml", "utf-8"))![1]!;
  const FOUR = ["features/index.html", "validation/index.html", "download/index.html", "about/index.html"];

  it("gives each page its h1, a real description and no stub text", () => {
    expect([h1("features/index.html"), h1("validation/index.html"), h1("download/index.html"), h1("about/index.html")]).toEqual(["Features", "Validation", "Download", "About"]);
    for (const path of FOUR) {
      const description = attr(tags(page(path), "meta").find((m) => attr(m, "name") === "description") ?? "", "content")!;
      expect(description, path).toMatch(/^[A-Z].{60,}\.$/);
      expect(description, path).not.toMatch(/^\w+ of Synapse\b/);
      expect(page(path), path).not.toContain("This page is being written.");
      expect(text(path), path).not.toMatch(/OWNER INPUT/);
    }
  });

  describe("Features", () => {
    const html = (): string => page("features/index.html");
    const cardOf = (name: string): string => {
      const items = [...html().matchAll(/<li\b[^>]*class="[^"]*\btool\b[^"]*"[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
      return items.find((item) => pageText(item).startsWith(name))!;
    };

    it("has a card for every tool with its name, summary and a link to its guide section", () => {
      for (const tool of TOOLS) {
        const card = cardOf(tool.name);
        expect(card, tool.name).toBeDefined();
        expect(pageText(card), tool.name).toContain(tool.summary);
        expect(card, tool.name).toContain(`href="/docs/#${tool.guideAnchor}"`);
        // The marks of the tool: where it runs.
        expect(pageText(card).includes("In the web app"), `${tool.name}: web app mark`).toBe(tool.webApp);
        expect(/Terminal version/.test(pageText(card)), `${tool.name}: terminal mark`).toBe(tool.terminal);
      }
    });

    it("labels CRISPR and the Planner in their own cards, and the Planner has no link into the app", () => {
      const crispr = pageText(cardOf("CRISPR"));
      expect(crispr).toContain("Limited");
      expect(crispr).toContain("No CFD score and no genome-wide off-target search.");
      const planner = cardOf("AI Experiment Planner");
      expect(pageText(planner)).toContain("Coming soon");
      expect(planner).not.toMatch(/href="[^"]*\/app/);
    });

    it("says that local BLAST+ and its database manager are in the terminal version only", () => {
      for (const item of TERMINAL_ONLY) {
        const li = [...html().matchAll(/<li\b[^>]*class="[^"]*\bterminal-only\b[^"]*"[^>]*>[\s\S]*?<\/li>/g)].map((m) => pageText(m[0])).find((t) => t.startsWith(item.name));
        expect(li, item.name).toBeDefined();
        expect(li, item.name).toContain(item.text);
        expect(li, item.name).toContain("Terminal version");
      }
    });

    it("shows the five real screenshots with the caption and lazy loading", () => {
      for (const s of SCREENS) {
        const img = tags(html(), "img").find((t) => attr(t, "src") === `/screens/${s.file}`);
        expect(img, s.file).toBeDefined();
        expect(attr(img!, "loading"), s.file).toBe("lazy");
        expect(text("features/index.html"), s.file).toContain(caption(s));
      }
      expect(screenImageProblems(html(), { manifest: JSON.parse(readFileSync(join(SCREENS_DIR, "manifest.json"), "utf-8")) as ScreenEntry[], read: (n) => (existsSync(join(site.dir, "screens", n)) ? readFileSync(join(site.dir, "screens", n)) : undefined) })).toEqual([]);
    });
  });

  describe("Validation", () => {
    const body = (): string => text("validation/index.html");
    it("shows every claim's label, value and caveat text on the page, in the table", () => {
      for (const claim of [...VALIDATION, ...GENOME_SCALE, ...BROWSER_MEASUREMENT]) {
        expect(body(), `label of ${claim.value}`).toContain(normalizeSpace(claim.label));
        expect(body(), `value of ${claim.label}`).toContain(normalizeSpace(claim.value));
        expect(body(), `caveat of ${claim.label}`).toContain(normalizeSpace(claim.caveat.text));
        // The caveat is in the same row as the number, not behind a toggle.
        const rows = [...page("validation/index.html").matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)].map((m) => m[0]);
        const row = rows.find((r) => pageText(r).includes(normalizeSpace(claim.label)))!;
        expect(row, claim.label).toBeDefined();
        expect(pageText(row), claim.label).toContain(normalizeSpace(claim.value));
        expect(pageText(row), claim.label).toContain(normalizeSpace(claim.caveat.text));
        expect(row, claim.label).not.toMatch(/<details|aria-expanded|hidden/);
        expect(row, claim.label).toContain(`href="https://github.com/SynapseBio19/synapse/blob/main/${claim.source}"`);
      }
    });

    it("says the run times are from the terminal version with CPython 3.14.6 on the named machine and not browser times, and carries the not-validated sentence", () => {
      expect(pageText(page("validation/index.html"), { joinInline: true })).toContain("run with CPython 3.14.6 on the machine named in docs/BENCHMARKS.md. They are not browser times.");
      expect(body()).not.toContain("native CPython");
      expect(body()).not.toMatch(/browser version are slower|slower in the browser/i);
      expect(body()).toContain(NOT_VALIDATED);
    });

    it("does not call a part of the genome a whole-genome run", () => {
      expect(body()).toContain("Run times on a bacterial genome and parts of it");
      expect(body()).not.toMatch(/in one go|whole-genome/i);
    });

    it("has three tables, each with a caption for screen readers", () => {
      expect(page("validation/index.html").match(/<table\b/g)?.length).toBe(3);
      expect(page("validation/index.html").match(/<caption\b/g)?.length).toBe(3);
    });
  });

  describe("Download", () => {
    const html = (): string => page("download/index.html");
    it("quotes the install commands of the guide and the requirement, and says it is installed from the source code", () => {
      const guide = normalizeSpace(readFileSync("../docs/USER_GUIDE.md", "utf-8"));
      expect(html()).toContain(INSTALL_COMMANDS.text);
      for (const line of INSTALL_COMMANDS.text.split("\n")) expect(guide, line).toContain(normalizeSpace(line));
      expect(text("download/index.html")).toContain(normalizeSpace(INSTALL_REQUIREMENT.text));
      expect(pageText(html(), { joinInline: true })).toContain(normalizeSpace(INSTALL_START.text.replace(/`/g, "")));
      expect(text("download/index.html")).toMatch(/installed from the source code/i);
    });
    it("links the repository and the releases, and promises nothing", () => {
      expect(html()).toContain('href="https://github.com/SynapseBio19/synapse"');
      expect(html()).toContain('href="https://github.com/SynapseBio19/synapse/releases"');
      expect(text("download/index.html")).not.toMatch(/may come later|coming soon|will be (released|available)|installer/i);
    });
  });

  describe("About/Cite", () => {
    const html = (): string => page("about/index.html");
    it("shows the version of pyproject.toml, the author of CITATION.cff, the licence and the repository", () => {
      const c = loadCitation();
      expect(c.version).toBe(pyprojectVersion);
      expect(text("about/index.html")).toContain(`Version ${pyprojectVersion}`);
      expect(text("about/index.html")).toContain("Ali Onur Bayraktar");
      expect(text("about/index.html")).toContain(normalizeSpace(c.abstract));
      expect(html()).toContain('href="https://github.com/SynapseBio19/synapse/blob/main/LICENSE"');
    });
    it("says beside the abstract that Synapse also runs as a web app, and spells License the American way", () => {
      expect(text("about/index.html")).toContain(WEB_APP_SENTENCE.text);
      expect(text("about/index.html")).toContain("License GNU AGPL-3.0-or-later");
      expect(text("download/index.html")).toContain("License: GNU AGPL-3.0-or-later");
    });
    it("keeps id=cite around the citation, with the citation text and a BibTeX block", () => {
      const cite = /<section[^>]*\sid="cite"[\s\S]*?<\/section>/.exec(html())?.[0] ?? "";
      expect(cite).not.toBe("");
      expect(pageText(cite)).toContain("Cite Synapse");
      expect(cite).toContain("@software{synapse,");
      expect(cite).toMatch(/<pre\b[^>]*tabindex="0"/);
      expect(pageText(cite)).toContain("author = {Bayraktar, Ali Onur}");
    });
    it("holds no e-mail address", () => {
      for (const path of FOUR) expect(page(path).replace(/@software\b/g, ""), path).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    });
  });
});

describe("Landing page", () => {
  const html = (): string => site.pages.get("index.html")!;
  const text = (): string => pageText(html());
  const flat = (): string => pageText(html(), { joinInline: true });
  const block = (open: RegExp, close: string): string => {
    const start = html().search(open);
    return start < 0 ? "" : html().slice(start, html().indexOf(close, start));
  };
  const cardOf = (name: string): string => {
    const items = [...html().matchAll(/<li\b[^>]*class="[^"]*\btool-card\b[^"]*"[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
    return items.find((item) => pageText(item).startsWith(name))!;
  };

  it("has one h1 'SYNAPSE' and the eight section headings in the order of the design", () => {
    expect([...html().matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => pageText(m[1]!))).toEqual(["SYNAPSE"]);
    expect([...html().matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => pageText(m[1]!))).toEqual([
      "From sequence to insight", "Tools in one environment", "See Synapse in action", "Validated & transparent", "Privacy as a feature",
      "Reproducible reports", "Open source", "Built for research, education and biotechnology",
    ]);
  });

  it("titles the page with the slogan and has a real description that names no stub", () => {
    expect(/<title>([^<]*)<\/title>/.exec(html())![1]).toBe("Synapse — Analyze. Trace. Go further.");
    const description = attr(tags(html(), "meta").find((m) => attr(m, "name") === "description") ?? "", "content")!;
    expect(description).toMatch(/^[A-Z].{60,}\.$/);
    expect(description).toMatch(/sequence analysis.*cloning.*primers.*variants.*BLAST.*literature search.*reports/);
    expect(html()).not.toContain("This page is being written.");
    expect(text()).not.toMatch(/OWNER INPUT/);
  });

  it("reads the slogan as normal words although A, T and G are set apart, and shows the sentence below it", () => {
    const hero = block(/<section\b[^>]*\bclass="[^"]*\bhero\b/, "</section>");
    expect(hero).not.toBe("");
    expect(pageText(hero, { joinInline: true })).toContain("Analyze. Trace. Go further.");
    expect(pageText(hero)).toContain("Analyze. Trace. Go further.");
    // The initials are colored by CSS (::first-letter of each word), so no tag splits a word for a reader or an extractor.
    expect([...hero.matchAll(/<span class="word"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1])).toEqual(["Analyze.", "Trace.", "Go further."]);
    expect(pageText(hero)).toContain("Most coding sequences start with ATG. See where yours leads.");
    expect(pageText(hero).indexOf("Analyze.")).toBeLessThan(pageText(hero).indexOf("Most coding sequences"));
  });

  it("states about the modules only what the user guide says", () => {
    expect(text()).not.toContain("Every module works on the sequence you loaded");
    expect(text()).toContain("Load a sequence once and use it across the modules; the ORF you select is the one the RNA and protein modules analyze.");
  });

  it("brings none of the dropped phrases back", () => {
    for (const phrase of ["So does Synapse.", "Your research starts here.", "Most proteins start with", "Analyze DNA, RNA and protein sequences in one transparent workflow"]) {
      expect(text(), phrase).not.toContain(phrase);
    }
  });

  it("puts the buttons right after the sentence, with the phone note after them, and leads to /validation/ from the hero", () => {
    const hero = block(/<section\b[^>]*\bclass="[^"]*\bhero\b/, "</section>");
    const open = /<a\b[^>]*class="[^"]*\bcomputer-only\b[^"]*"[^>]*href="\/app"[^>]*>Open the app<\/a>|<a\b[^>]*href="\/app"[^>]*class="[^"]*\bcomputer-only\b[^"]*"[^>]*>Open the app<\/a>/;
    expect(hero).toMatch(open);
    const order = ["Most coding sequences start with ATG.", "Open the app", "Explore features", "The app runs in a browser on a computer."].map((s) => pageText(hero).indexOf(s));
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(hero).toMatch(/<a\b[^>]*href="\/features\/"[^>]*>Explore features<\/a>/);
    expect(hero).toMatch(/<a\b[^>]*href="\/validation\/"[^>]*>Validated methods<\/a>/);
    for (const badge of ["Integrated workflow", "Online in the browser, local in the terminal version", "Built for research and teaching"]) expect(pageText(hero)).toContain(badge);
    expect(pageText(hero)).not.toMatch(/desktop version/i);
    // The header keeps its button (as on every page) but its phone note stays off this page, because the hero has it.
    expect(html().match(/>Open the app</g)?.length).toBe(2);
    expect(html().match(/The app runs in a browser on a computer\./g)?.length).toBe(1);
  });

  it("keeps the hero media box as its own element with the logo mark and no film yet", () => {
    const box = /<div\b[^>]*\bdata-hero-media\b[^>]*>[\s\S]*?<\/div>/.exec(html())?.[0] ?? "";
    expect(box).toContain('src="/brand/logo-mark.svg"');
    expect(box).not.toMatch(/<video\b/);
  });

  it("has no script, no stub and no owner marker", () => {
    expect(html()).not.toMatch(/<script\b/i);
    expect(html()).not.toContain(PAGE_STUB);
    expect(html()).not.toMatch(OWNER_INPUT_PATTERN);
  });

  it("draws the icons as inline line art: one grid, one stroke width, hidden from screen readers, none in the slogan, none from a library", () => {
    const icons = html().match(/<svg\b[^>]*class="icon"[^>]*>/g) ?? [];
    expect(icons.length).toBe(6 + TOOLS.length + 3);
    for (const icon of icons) {
      expect(icon).toContain('viewBox="0 0 24 24"');
      expect(icon).toContain('stroke="currentColor"');
      expect(icon).toContain('stroke-width="1.75"');
      expect(icon).toContain('aria-hidden="true"');
      expect(icon).toContain('focusable="false"');
    }
    expect(block(/<p class="slogan"/, "</p>")).not.toContain("<svg");
    expect(html()).not.toMatch(/<img\b[^>]*\.(png|gif)\b[^>]*>/i);
    const chain = /<ol\b[^>]*class="[^"]*\bchain\b[^"]*"[^>]*>[\s\S]*?<\/ol>/.exec(html())?.[0] ?? "";
    expect(chain.match(/<svg\b/g)?.length).toBe(6);
    expect(cardOf("AI Experiment Planner")).toContain("<svg");
  });

  it("keeps the heading words whole with a cyan accent as markup only, and the three audience columns each have an icon", () => {
    const accented = [...html().matchAll(/<span class="accent"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(accented).toEqual(["insight", "one environment", "research, education", "biotechnology"]);
    expect(html().match(/<h2\b[^>]*>[\s\S]*?<\/h2>/g)!.map((h) => pageText(h, { joinInline: true }))).toContain("Built for research, education and biotechnology");
  });

  it("does not repeat the reports sentence, and takes the Education text from the user guide", () => {
    const sentence = "Every result states its method, its parameters and its limitations.";
    expect(text().split(sentence).length - 1).toBe(1);
    expect(text()).toContain("the user guide explains the concepts behind each analysis and walks through every menu with a real example");
  });

  it("shows the chain of steps as an ordered list", () => {
    const chain = /<ol\b[^>]*class="[^"]*\bchain\b[^"]*"[^>]*>[\s\S]*?<\/ol>/.exec(html())?.[0] ?? "";
    expect([...chain.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => pageText(m[1]!))).toEqual(["DNA", "ORF", "RNA", "Protein", "BLAST", "Further analysis"]);
  });

  it("has a card for every tool; each links to its own guide section with a distinct link text, and only the Planner has no link", () => {
    const names: string[] = [];
    for (const tool of TOOLS) {
      const card = cardOf(tool.name);
      expect(card, tool.name).toBeDefined();
      expect(pageText(card), tool.name).toContain(tool.summary);
      if (tool.status === "coming-soon") {
        expect(card, tool.name).not.toContain("<a");
        expect(pageText(card), tool.name).toContain("Coming soon");
      } else {
        expect(card, tool.name).toContain(`href="/docs/#${tool.guideAnchor}"`);
        names.push(pageText(/<a\b[^>]*>[\s\S]*?<\/a>/.exec(card)![0]));
      }
    }
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBe(TOOLS.length - 1);
  });

  it("labels CRISPR 'Limited' with both limits inside its own card", () => {
    const crispr = pageText(cardOf("CRISPR"));
    expect(crispr).toContain("Limited");
    expect(crispr).toContain("No CFD score and no genome-wide off-target search.");
  });

  it("shows the five real screenshots with their caption, lazy, from the manifest", () => {
    for (const s of SCREENS) {
      const img = tags(html(), "img").find((t) => attr(t, "src") === `/screens/${s.file}`);
      expect(img, s.file).toBeDefined();
      expect(attr(img!, "loading"), s.file).toBe("lazy");
      expect(text(), s.file).toContain(caption(s));
    }
    expect(screenImageProblems(html(), { manifest: JSON.parse(readFileSync(join(SCREENS_DIR, "manifest.json"), "utf-8")) as ScreenEntry[], read: (n) => (existsSync(join(site.dir, "screens", n)) ? readFileSync(join(site.dir, "screens", n)) : undefined) })).toEqual([]);
  });

  it("shows every validation value with its caveat as visible text, and the sentence that Synapse is not validated", () => {
    for (const claim of VALIDATION) {
      expect(text(), claim.label).toContain(normalizeSpace(claim.value));
      expect(text(), claim.label).toContain(normalizeSpace(claim.caveat.text));
    }
    expect(text()).toContain(NOT_VALIDATED);
    const section = block(/<h2\b[^>]*>Validated &amp; transparent/, "<h2 id=\"privacy\"");
    expect(section).not.toMatch(/<details\b|<dialog\b|\stitle="/);
    expect(section).toContain('href="/validation/"');
    expect(section).toContain('href="https://github.com/SynapseBio19/synapse/blob/main/docs/BENCHMARKS.md"');
    expect(section).toContain('href="https://github.com/SynapseBio19/synapse/blob/main/docs/METHODS.md"');
  });

  it("states the privacy facts as the app has them, not as 'only the providers you choose', and links the policy", () => {
    const section = pageText(block(/<h2\b[^>]*>Privacy as a feature/, "<h2 id=\"reports\""));
    expect(section).toContain("Your sequences stay in your browser unless you send one to BLAST. Loading, saving and the analyses send none of your data to any server.");
    expect(section).not.toContain("send nothing to any server");
    expect(section).toContain("each only after you confirm a search in a dialog or ask the app to continue one");
    expect(section).toContain("through Synapse's relay");
    expect(section).toContain("up to twelve");
    expect(section).toContain("Europe PMC, PubMed and Crossref");
    expect(section).toContain("This website sets no cookies and uses no analytics.");
    expect(section).not.toContain("No tracking");
    expect(block(/<h2\b[^>]*>Privacy as a feature/, "<h2 id=\"reports\"")).toContain('href="/privacy/"');
  });

  it("opens the Open source section with the owner's sentence and links GitHub, the licence and the citation", () => {
    const section = block(/<h2\b[^>]*>Open source/, "<h2 id=\"audience\"");
    expect(pageText(section)).toMatch(/Open source\s+Open science you can follow, step by step\./);
    expect(section).toContain('href="https://github.com/SynapseBio19/synapse"');
    expect(section).toContain('href="https://github.com/SynapseBio19/synapse/blob/main/LICENSE"');
    expect(section).toContain('href="/about/#cite"');
    expect(pageText(section)).toContain("AGPL-3.0-or-later");
  });

  it("holds the copy rules, with no database claim in the last section", () => {
    expect(copyRuleProblems(html(), NOT_VALIDATED)).toEqual([]);
    expect(pageText(block(/<h2\b[^>]*>Built for research/, "</section>"))).not.toMatch(/database/i);
    expect(flat()).not.toMatch(/AI-powered|intelligent/i);
  });
});

describe("Features: the links to the user guide", () => {
  it("have ten different names and the intro names the real range, not just 'DNA, RNA and protein'", () => {
    const html = site.pages.get("features/index.html")!;
    const links = [...html.matchAll(/<a\b[^>]*href="\/docs\/#[^"]*"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => pageText(m[1]!));
    expect(links.length).toBe(TOOLS.length);
    expect(new Set(links).size).toBe(links.length);
    const lead = pageText(/<p class="lead"[^>]*>([\s\S]*?)<\/p>/.exec(html)![1]!);
    expect(lead).toMatch(/sequence analysis.*cloning.*primers.*variants.*BLAST.*literature search.*reports/);
    expect(lead).not.toMatch(/CRISPR/);
  });
});

describe("Landing page: the hero film slot in the production build", () => {
  const html = () => site.pages.get("index.html")!;
  const media = () => /<div\b[^>]*\bdata-hero-media\b[^>]*>([\s\S]*?)<\/div>/.exec(html())![1]!;

  it("has no film yet: HERO_FILM is null", () => {
    expect(HERO_FILM).toBeNull();
  });

  it("shows only the logo still in the media box: no video, no template, no buttons", () => {
    expect(html()).not.toMatch(/<video\b|<template\b|data-hero-controls|data-hero-toggle|data-hero-sound|data-hero-state/);
    expect(media().trim()).toMatch(/^<img src="\/brand\/logo-mark\.svg" alt="" width="64" height="64"[^>]*\/?>$/);
  });

  it("carries no script on the landing page and no reference to a media file, and publishes no media folder or test film", () => {
    expect(html()).not.toMatch(/<script\b/i);
    expect(html()).not.toMatch(/\/media\/|hero-?film|hero\.webm|hero\.mp4|test-film/i);
    for (const [path, page] of site.pages) expect(page, `${path}: hero film script`).not.toMatch(/HeroFilm|hero-film/);
    expect(existsSync(join(site.dir, "media"))).toBe(false);
    expect(existsSync(join(site.dir, "test-film.webm"))).toBe(false);
  });

  it("leaves exactly one script unused in _astro, the HeroFilm module, and that one carries no test marker, media path or fixture name", () => {
    const dir = join(site.dir, "_astro");
    const scripts = readdirSync(dir).filter((name) => /\.m?js$/.test(name));
    const text = new Map(scripts.map((name) => [name, readFileSync(join(dir, name), "utf-8")]));
    // Reachable = named by an HTML page (the app page included) or, transitively, by a reachable script (imports, workers).
    const pagesText = [...site.pages.values()].join("\n");
    const reached = new Set(scripts.filter((name) => pagesText.includes(name)));
    for (const name of reached) for (const other of scripts) if (!reached.has(other) && text.get(name)!.includes(other)) reached.add(other);
    const unused = scripts.filter((name) => !reached.has(name));
    expect(unused.map((name) => name.replace(/\.[\w-]+\.js$/, ""))).toEqual(["HeroFilm.astro_astro_type_script_index_0_lang"]);
    const module = text.get(unused[0]!)!;
    expect(module).not.toMatch(/PUBLIC_SYNAPSE_TEST|\/media\/|test-film|hero\.webm|hero\.mp4/);
  });

  it("keeps the film's size budget when a film is set: both files at most 8 MB, the poster at most 300 kB", () => {
    if (HERO_FILM === null) return;
    const size = (url: string) => statSync(join(site.dir, url)).size;
    expect(size(HERO_FILM.webm)).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(size(HERO_FILM.mp4)).toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(size(HERO_FILM.poster)).toBeLessThanOrEqual(300 * 1024);
  });
});
