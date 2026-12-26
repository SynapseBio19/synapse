// SPDX-License-Identifier: AGPL-3.0-or-later
// THIRD_PARTY_NOTICES.txt: the site distributes other projects' code (the Python runtime, the framework runtime in the
// scripts), so it ships their names, versions, sources and license texts, and links them.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSiteOnce, cleanupSite, type BuiltSite } from "./buildSite";
import { attr, tags } from "./siteChecks";

const FILE = "THIRD_PARTY_NOTICES.txt";
const lf = (text: string): string => text.replace(/\r\n/g, "\n");
const json = (path: string): any => JSON.parse(readFileSync(path, "utf-8"));

let site: BuiltSite;
let notices = "";
beforeAll(async () => {
  site = await buildSiteOnce();
  notices = existsSync(join(site.dir, FILE)) ? readFileSync(join(site.dir, FILE), "utf-8") : "";
}, 300_000);
afterAll(() => cleanupSite());

/** The block of one component: from its heading to the next one. */
const block = (name: string): string => {
  const start = notices.indexOf(`\n## ${name}\n`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const end = notices.indexOf("\n## ", start + 4);
  return notices.slice(start, end < 0 ? undefined : end);
};

describe(FILE, () => {
  it("is part of the built site", () => {
    expect(notices.length).toBeGreaterThan(10_000);
    expect(notices).not.toContain("\r");
  });

  it("names the versions that are really installed", () => {
    expect(block("Pyodide")).toContain(`Version: ${json("node_modules/pyodide/package.json").version}\n`);
    const info = json("node_modules/pyodide/pyodide-lock.json").info;
    expect(block("CPython and its standard library")).toContain(`Version: ${info.python}\n`);
    expect(block("Emscripten runtime and system libraries")).toContain(`Version: ${info.platform.replace("emscripten_", "").replaceAll("_", ".")}\n`);
  });

  it.each([["Svelte", "svelte", "LICENSE.md"], ["clsx", "clsx", "license"], ["Astro", "astro", "LICENSE"], ["@astrojs/svelte", "@astrojs/svelte", "LICENSE"]])(
    "carries %s at the installed version with its license text word for word",
    (name, folder, licence) => {
      expect(block(name)).toContain(`Version: ${json(`node_modules/${folder}/package.json`).version}\n`);
      expect(block(name)).toContain(lf(readFileSync(`node_modules/${folder}/${licence}`, "utf-8")).trim());
    },
  );

  it("gives every component a version, a licence, a copyright line, a source address and a licence text", () => {
    const names = [...notices.matchAll(/^## (.+)$/gm)].map((m) => m[1]!);
    for (const name of ["Pyodide", "stackframe and error-stack-parser", "CPython and its standard library", "HACL*", "libmpdec", "Expat", "mimalloc", "Unicode data files", "libffi", "hiwire", "XZ Utils (liblzma)", "Zstandard", "SQLite", "zlib", "bzip2", "musl", "libc++", "libc++abi", "compiler-rt", "libunwind", "dlmalloc", "MiniLZ4", "Babel helpers"]) expect(names, name).toContain(name);
    for (const name of names) {
      const text = block(name);
      for (const field of ["Version: ", "License: ", "Copyright: ", "Source: https://"]) expect(text, `${name}: ${field}`).toContain(`\n${field}`);
      expect(text, name).toMatch(/\n(----- license text|License text: see )/);
    }
  });

  it("is linked from About, and the app's Help page links it", () => {
    const about = site.pages.get("about/index.html")!;
    expect(tags(about, "a").map((a) => attr(a, "href"))).toContain(`/${FILE}`);
    const app = readFileSync(join(site.dir, "app/index.html"), "utf-8");
    const scripts = [...app.matchAll(/(?:component-url|src)="(\/_astro\/[^"]+\.js)"/g)].map((m) => readFileSync(join(site.dir, m[1]!), "utf-8"));
    expect(scripts.some((script) => script.includes(`/${FILE}`))).toBe(true);
  });
});
