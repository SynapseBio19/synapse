// SPDX-License-Identifier: AGPL-3.0-or-later
// `npm run test:build`: the whole public site, built once for production and checked page by page.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSiteOnce, cleanupSite, type BuiltSite } from "./buildSite";
import { attr, externalCssLoads, externalLoads, linkProblems, stylesheetPaths, tags } from "./siteChecks";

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
