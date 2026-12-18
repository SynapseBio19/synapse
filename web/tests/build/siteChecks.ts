// SPDX-License-Identifier: AGPL-3.0-or-later
// Pure checks used by site.test.ts (and by later tasks' checks). They take text, so small inputs can prove they can fail.

export const attr = (tag: string, name: string): string | undefined => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, "i").exec(tag)?.[1];
export const tags = (html: string, name: string): string[] => html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];

const EXTERNAL = /^\s*(https?:)?\/\//i;
const isExternal = (ref: string): boolean => EXTERNAL.test(ref);

/** External targets of `url(...)` and `@import` in CSS text (a stylesheet, a <style> body or a style attribute). */
export function externalCssLoads(css: string): string[] {
  const found: string[] = [];
  for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) if (isExternal(m[2]!)) found.push(`url(${m[2]})`);
  for (const m of css.matchAll(/@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]*)\1/gi)) if (isExternal(m[2]!)) found.push(`@import ${m[2]}`);
  return found;
}

const RESOURCE_TAGS = ["script", "link", "img", "iframe", "source", "video", "audio", "track", "embed", "object", "input", "frame", "image", "use"];

/**
 * Every way a page can load something from another origin: src, srcset, poster, object data, form action, meta refresh,
 * and url()/@import in <style> and style attributes. Plain `<a href>` links, `<link rel=canonical>` and og:url are allowed.
 */
export function externalLoads(html: string): string[] {
  const found: string[] = [];
  for (const name of RESOURCE_TAGS) {
    for (const tag of tags(html, name)) {
      const rel = attr(tag, "rel")?.toLowerCase();
      for (const key of ["src", "poster", "data", "href", "xlink:href"]) {
        const ref = attr(tag, key);
        if (ref === undefined || (name === "link" && key === "href" && rel === "canonical")) continue;
        if (name === "link" && key === "href" && rel === "alternate" && !attr(tag, "type")?.match(/css|javascript/i)) {
          // An alternate link is a navigation hint, not a load.
          continue;
        }
        if (isExternal(ref)) found.push(`<${name} ${key}="${ref}">`);
      }
      for (const key of ["srcset", "imagesrcset"]) {
        for (const candidate of (attr(tag, key) ?? "").split(",")) {
          const ref = candidate.trim().split(/\s+/)[0];
          if (ref && isExternal(ref)) found.push(`<${name} ${key}="${ref}">`);
        }
      }
    }
  }
  for (const tag of tags(html, "form")) {
    const action = attr(tag, "action");
    if (action !== undefined && isExternal(action)) found.push(`<form action="${action}">`);
  }
  for (const tag of tags(html, "meta")) {
    if (attr(tag, "http-equiv")?.toLowerCase() === "refresh") {
      const url = /url\s*=\s*['"]?([^'";]+)/i.exec(attr(tag, "content") ?? "")?.[1];
      if (url && isExternal(url)) found.push(`<meta refresh ${url}>`);
    }
  }
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) found.push(...externalCssLoads(m[1]!));
  for (const m of html.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)) found.push(...externalCssLoads(m[1]!));
  return found;
}

/** Local stylesheet files a page links to ("/_astro/x.css"). */
export function stylesheetPaths(html: string): string[] {
  return tags(html, "link")
    .filter((tag) => attr(tag, "rel")?.toLowerCase() === "stylesheet")
    .map((tag) => attr(tag, "href"))
    .filter((href): href is string => href !== undefined && href.startsWith("/") && !href.startsWith("//"));
}

export interface LinkEnv {
  /** Every content page by path relative to the output ("features/index.html"). */
  pages: Map<string, string>;
  /** Does this file exist in the output (path relative to the output folder)? */
  exists: (relativePath: string) => boolean;
}

/**
 * Problems with the internal links and sources of the content pages: relative hrefs, targets that are no file of the
 * build, and fragments that are no id on the target page. The app's own pages (app/...) are out of scope as targets of
 * fragments (the app's `#module` links are state, not anchors).
 */
export function linkProblems(env: LinkEnv): string[] {
  const problems: string[] = [];
  for (const [path, html] of env.pages) {
    if (path.startsWith("app/")) continue;
    for (const name of ["a", "link", "script", "img"]) {
      for (const tag of tags(html, name)) {
        for (const key of ["href", "src"]) {
          const ref = attr(tag, key);
          if (ref === undefined || ref === "") continue;
          if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith("//")) continue; // other origins and mailto: are not internal
          if (!ref.startsWith("/") && !ref.startsWith("#")) {
            problems.push(`${path}: relative ${key} "${ref}" (use an absolute path)`);
            continue;
          }
          const [beforeHash, fragment] = ref.split("#") as [string, string | undefined];
          const target = decodeURIComponent(beforeHash.split("?")[0]!).replace(/^\//, "");
          let file: string | undefined;
          if (beforeHash === "") file = path;
          else {
            const candidates = [target];
            if (target === "" || target.endsWith("/") || !/\.[a-z0-9]+$/i.test(target)) candidates.push(`${target.replace(/\/?$/, "/")}index.html`.replace(/^\//, ""));
            file = candidates.find((candidate) => env.exists(candidate));
          }
          if (file === undefined || !env.exists(file)) {
            problems.push(`${path}: ${ref} does not resolve`);
            continue;
          }
          if (fragment && !file.startsWith("app/")) {
            const targetHtml = env.pages.get(file);
            if (targetHtml !== undefined && !new RegExp(`\\sid\\s*=\\s*"${fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(targetHtml)) {
              problems.push(`${path}: ${ref} has no element with id "${fragment}" on ${file}`);
            }
          }
        }
      }
    }
  }
  return problems;
}
