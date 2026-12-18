// SPDX-License-Identifier: AGPL-3.0-or-later
// `npm run test:build`: the whole public site, built once for production and checked page by page.
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildSiteOnce, type BuiltSite } from "./buildSite";

let site: BuiltSite;
beforeAll(async () => {
  site = await buildSiteOnce();
}, 300_000);

/** The pages of the site proper: every .html file outside the app (and the 404 page, which has no address of its own). */
function contentPages(): [string, string][] {
  return [...site.pages].filter(([path]) => !path.startsWith("app/"));
}

/** "features/index.html" -> "/features/", "index.html" -> "/". */
function urlOf(path: string): string {
  return "/" + path.replace(/(^|\/)index\.html$/, "$1");
}

const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, "i").exec(tag)?.[1];
const tags = (html: string, name: string): string[] => html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];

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

  it("resolves every internal link and source to a file of the build", () => {
    for (const [path, html] of site.pages) {
      if (path.startsWith("app/")) continue;
      const refs = [...tags(html, "a"), ...tags(html, "link"), ...tags(html, "script"), ...tags(html, "img")]
        .flatMap((tag) => [attr(tag, "href"), attr(tag, "src")])
        .filter((ref): ref is string => ref !== undefined);
      for (const ref of refs) {
        if (!ref.startsWith("/") || ref.startsWith("//")) continue;
        const target = decodeURIComponent(ref.split("#")[0]!.split("?")[0]!);
        const candidates = [join(site.dir, target)];
        if (target.endsWith("/") || !/\.[a-z0-9]+$/i.test(target)) candidates.push(join(site.dir, target, "index.html"));
        const found = candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
        expect(found, `${path}: ${ref} does not resolve`).toBeDefined();
      }
    }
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

  it("loads nothing from another origin and carries no inline script", () => {
    for (const [path, html] of contentPages()) {
      for (const tag of [...tags(html, "script"), ...tags(html, "link"), ...tags(html, "img"), ...tags(html, "iframe"), ...tags(html, "source"), ...tags(html, "video")]) {
        if (attr(tag, "rel") === "canonical") continue;
        const ref = attr(tag, "src") ?? attr(tag, "href");
        if (ref) expect(ref, `${path}: ${tag}`).not.toMatch(/^(https?:)?\/\//);
      }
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

import { readFileSync } from "node:fs";
function readFile(name: string): string {
  return readFileSync(join(site.dir, name), "utf-8");
}
