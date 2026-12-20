// SPDX-License-Identifier: AGPL-3.0-or-later
// The deploy scripts of Task 10: stageSite() copies a built site into a checkout of synapse-website and must keep its CNAME;
// checkReleaseReady() refuses an unfinished build. Everything runs in temp folders; nothing is pushed or downloaded.
import { existsSync, mkdirSync, mkdtempSync, openSync, ftruncateSync, closeSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stageSite, copyDifferences, ALLOWED_PY_DIR } from "../../scripts/deploy/stage-site.mjs";
import { checkReleaseReady, OWNER_INPUT_PATTERN_SOURCE, PAGE_STUB_TEXT, TEST_MARKERS } from "../../scripts/deploy/check-release-ready.mjs";
import { OWNER_INPUT, OWNER_INPUT_PATTERN, PAGE_STUB } from "../../src/site/owner-input";

let root: string;
let dist: string;
let site: string;
const afterEachCleanup: string[] = [];

function put(base: string, rel: string, text = "x"): void {
  const path = join(base, rel);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** Every file of a folder as "relative path -> text", .git left out unless asked. */
function snapshot(dir: string, withGit = true): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string, prefix: string): void => {
    for (const name of readdirSync(d)) {
      if (!withGit && name === ".git") continue;
      const path = join(d, name);
      if (statSync(path).isDirectory()) walk(path, `${prefix}${name}/`);
      else out[`${prefix}${name}`] = readFileSync(path, "utf-8");
    }
  };
  walk(dir, "");
  return out;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "synapse-stage-"));
  dist = join(root, "dist");
  site = join(root, "site");
  put(dist, "index.html", "<h1>new</h1>");
  put(dist, "404.html", "<h1>missing</h1>");
  put(dist, "_astro/app.abc.js", "console.log(1)");
  put(dist, "features/index.html", "<h1>features</h1>");
  put(dist, `${ALLOWED_PY_DIR}dispatch.py`, "# engine file");
  put(site, "CNAME", "synapse-gen.com\n");
  put(site, ".git/HEAD", "ref: refs/heads/main\n");
  put(site, ".git/config", "[core]\n");
  put(site, "old.html", "old");
  put(site, "old/deep/page.html", "old");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  for (const path of afterEachCleanup.splice(0)) rmSync(path, { recursive: true, force: true });
});

describe("stageSite: a good run", () => {
  it("keeps CNAME byte-identical, writes .nojekyll, replaces the old files and leaves .git alone", () => {
    const gitBefore = snapshot(join(site, ".git"));
    const cnameBefore = readFileSync(join(site, "CNAME"));
    const result = stageSite({ dist, site });
    expect(readFileSync(join(site, "CNAME")).equals(cnameBefore)).toBe(true);
    expect(existsSync(join(site, ".nojekyll"))).toBe(true);
    expect(existsSync(join(site, "old.html"))).toBe(false);
    expect(existsSync(join(site, "old"))).toBe(false);
    expect(readFileSync(join(site, "index.html"), "utf-8")).toBe("<h1>new</h1>");
    expect(readFileSync(join(site, "_astro/app.abc.js"), "utf-8")).toBe("console.log(1)");
    expect(snapshot(join(site, ".git"))).toEqual(gitBefore);
    expect(result).toEqual({ copied: 5, removed: 2 });
    // The site holds exactly: CNAME, .nojekyll, .git and the copied files.
    expect(Object.keys(snapshot(site, false)).sort()).toEqual([
      ".nojekyll", "404.html", "CNAME", "_astro/app.abc.js", "app/engine/synapse_bridge/dispatch.py", "features/index.html", "index.html",
    ]);
  });

  it("accepts a CNAME without a trailing newline and a second run gives the same result (an old run repeated)", () => {
    writeFileSync(join(site, "CNAME"), "synapse-gen.com");
    stageSite({ dist, site });
    const first = snapshot(site);
    expect(stageSite({ dist, site })).toEqual({ copied: 5, removed: 6 });
    expect(snapshot(site)).toEqual(first);
    expect(readFileSync(join(site, "CNAME"), "utf-8")).toBe("synapse-gen.com");
  });

  it("leaves no staging folder next to the site", () => {
    stageSite({ dist, site });
    expect(readdirSync(root).sort()).toEqual(["dist", "site"]);
  });
});

describe("stageSite: refused means nothing changed", () => {
  function expectRefused(pattern: RegExp, options: { dist?: string; site?: string; cname?: string } = {}): void {
    const before = snapshot(site);
    const distBefore = snapshot(dist);
    expect(() => stageSite({ dist, site, ...options })).toThrow(pattern);
    expect(snapshot(site)).toEqual(before);
    expect(snapshot(dist)).toEqual(distBefore);
    expect(readdirSync(root).sort()).toEqual(["dist", "site"]);
  }

  it("refuses a missing CNAME", () => {
    rmSync(join(site, "CNAME"));
    expectRefused(/CNAME/);
  });

  it.each(["example.com\n", "synapse-gen.com\r\n", "synapse-gen.com\n\n", " synapse-gen.com\n", "synapse-gen.com extra\n", ""])(
    "refuses a CNAME that is not exactly the domain (%j)",
    (text) => {
      writeFileSync(join(site, "CNAME"), text);
      expectRefused(/CNAME/);
    },
  );

  it("refuses a site folder that is not a git checkout", () => {
    rmSync(join(site, ".git"), { recursive: true });
    expectRefused(/git checkout/);
  });

  it("refuses a dist without index.html", () => {
    rmSync(join(dist, "index.html"));
    expectRefused(/index\.html/);
  });

  it("refuses a dist folder that does not exist", () => {
    expectRefused(/dist/, { dist: join(root, "nope") });
  });

  it("refuses when dist and site are the same folder, or one contains the other", () => {
    const before = snapshot(site);
    expect(() => stageSite({ dist: site, site })).toThrow(/same|inside/);
    expect(() => stageSite({ dist: root, site })).toThrow(/same|inside/);
    expect(() => stageSite({ dist, site: dist })).toThrow(/same|inside/);
    expect(snapshot(site)).toEqual(before);
    // A path that only looks different (a trailing "/." or "..") is the same folder.
    expect(() => stageSite({ dist: join(site, "."), site })).toThrow(/same|inside/);
    expect(() => stageSite({ dist: join(dist, "..", "dist"), site: dist })).toThrow(/same|inside/);
  });

  it.each(["app.ts", "x/Comp.svelte", "x/Page.astro", "assets/index.js.map", "src/tool.py", "app/engine/other/helper.py", "app/engine/synapse_bridge_extra/a.py"])(
    "refuses the source-like file %s",
    (rel) => {
      put(dist, rel);
      expectRefused(/source|not allowed/i);
    },
  );

  it("allows .py anywhere under the bridge folder", () => {
    put(dist, `${ALLOWED_PY_DIR}sub/more.py`);
    expect(() => stageSite({ dist, site })).not.toThrow();
  });

  it("refuses a node_modules path", () => {
    put(dist, "node_modules/pkg/index.js");
    expectRefused(/node_modules/);
  });

  it("refuses a file of 100 MB or more", () => {
    const path = join(dist, "huge.bin");
    const fd = openSync(path, "w");
    ftruncateSync(fd, 100 * 1024 * 1024);
    closeSync(fd);
    expectRefused(/100 MB/);
  });

  it("accepts a file just under 100 MB", () => {
    const fd = openSync(join(dist, "big.bin"), "w");
    ftruncateSync(fd, 100 * 1024 * 1024 - 1);
    closeSync(fd);
    expect(() => stageSite({ dist, site })).not.toThrow();
  });

  it("refuses a dist that carries its own CNAME or .git", () => {
    put(dist, "CNAME", "evil.example\n");
    expectRefused(/CNAME/);
    rmSync(join(dist, "CNAME"));
    put(dist, "sub/.git/config", "[core]\n");
    expectRefused(/\.git/);
  });

  it("refuses CNAME and .git in dist whatever their letter case", () => {
    put(dist, "cname", "evil.example\n");
    expectRefused(/CNAME/);
    rmSync(join(dist, "cname"));
    put(dist, "sub/.GIT/config", "[core]\n");
    expectRefused(/\.git/);
  });

  it("refuses a symbolic link in dist and does not follow it", () => {
    const outside = mkdtempSync(join(tmpdir(), "synapse-outside-"));
    put(outside, "secret.txt", "secret");
    afterEachCleanup.push(outside);
    try {
      symlinkSync(outside, join(dist, "link"), "junction");
    } catch {
      return; // Links cannot be created here; nothing to check.
    }
    expectRefused(/symbolic link|link/i);
    expect(existsSync(join(site, "link"))).toBe(false);
  });

  it("refuses a different expected domain than the CNAME in the checkout", () => {
    expectRefused(/CNAME/, { cname: "other.example" });
  });
});

describe("copyDifferences (the copy is verified by path and size, not by count)", () => {
  it("is empty for an identical copy and names a missing, an extra and a differently sized file", () => {
    const copy = join(root, "copy");
    put(copy, "index.html", "<h1>new</h1>");
    put(copy, "404.html", "<h1>missing</h1>");
    put(copy, "_astro/app.abc.js", "console.log(1)");
    put(copy, "features/index.html", "<h1>features</h1>");
    put(copy, `${ALLOWED_PY_DIR}dispatch.py`, "# engine file");
    expect(copyDifferences(dist, copy)).toEqual([]);
    writeFileSync(join(copy, "index.html"), "<h1>new!!</h1>");
    rmSync(join(copy, "404.html"));
    put(copy, "extra.txt");
    const found: string[] = copyDifferences(dist, copy);
    expect(found.some((line) => line.includes("index.html") && line.includes("size"))).toBe(true);
    expect(found.some((line) => line.includes("404.html") && line.includes("missing"))).toBe(true);
    expect(found.some((line) => line.includes("extra.txt"))).toBe(true);
    rmSync(copy, { recursive: true, force: true });
  });
});

describe("checkReleaseReady", () => {
  function cleanDist(): string {
    put(dist, "index.html", "<html><body>Synapse</body></html>");
    put(dist, "404.html", "<html><body>Not found</body></html>");
    put(dist, "impressum/index.html", "<html><body>Imprint</body></html>");
    return dist;
  }

  it("passes a clean folder", () => {
    expect(checkReleaseReady(cleanDist())).toEqual([]);
  });

  it("lists an owner marker, naming the page and the marker", () => {
    cleanDist();
    put(dist, "impressum/index.html", `<p>${OWNER_INPUT("street address")}</p>`);
    const problems: string[] = checkReleaseReady(dist);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("impressum/index.html");
    expect(problems[0]).toContain("[OWNER INPUT: street address]");
  });

  it("lists a test marker in a script and in a page", () => {
    cleanDist();
    put(dist, "_astro/app.js", 'const x = "PUBLIC_SYNAPSE_TEST_BUILD";');
    put(dist, "features/index.html", "<script>window.__engine = 1</script>");
    const problems: string[] = checkReleaseReady(dist);
    expect(problems.some((p) => p.includes("_astro/app.js") && p.includes("PUBLIC_SYNAPSE_TEST_BUILD"))).toBe(true);
    expect(problems.some((p) => p.includes("features/index.html") && p.includes("__engine"))).toBe(true);
  });

  it("lists a stub page", () => {
    cleanDist();
    put(dist, "about/index.html", `<p>${PAGE_STUB}</p>`);
    const problems: string[] = checkReleaseReady(dist);
    expect(problems.some((p) => p.includes("about/index.html") && p.includes(PAGE_STUB))).toBe(true);
  });

  it("lists a missing index.html and a missing 404.html", () => {
    cleanDist();
    rmSync(join(dist, "index.html"));
    rmSync(join(dist, "404.html"));
    const problems: string[] = checkReleaseReady(dist);
    expect(problems.some((p) => p.includes("index.html") && p.includes("missing"))).toBe(true);
    expect(problems.some((p) => p.includes("404.html") && p.includes("missing"))).toBe(true);
  });

  it("fails on a folder that does not exist", () => {
    expect((checkReleaseReady(join(root, "nope")) as string[]).length).toBeGreaterThan(0);
  });

  it.each(["sitemap.xml", "data/info.json", "robots.txt", "site.webmanifest", "style/site.css", "brand/logo.svg"])("finds a marker in the text file %s", (rel) => {
    cleanDist();
    put(dist, rel, `x ${OWNER_INPUT("the slogan")} y`);
    const problems: string[] = checkReleaseReady(dist);
    expect(problems.some((p) => p.includes(rel) && p.includes("[OWNER INPUT: the slogan]"))).toBe(true);
  });

  it("finds loose marker text that does not match the exact pattern", () => {
    cleanDist();
    put(dist, "about/index.html", "<p>OWNER INPUT: the slogan</p>");
    put(dist, "x.js", 'const a = OWNER_INPUT("what");');
    const problems: string[] = checkReleaseReady(dist);
    expect(problems.some((p) => p.includes("about/index.html") && p.includes("loose"))).toBe(true);
    expect(problems.some((p) => p.includes("x.js") && p.includes("loose"))).toBe(true);
  });

  it("does not look into the engine folder for test markers (Pyodide is not ours)", () => {
    cleanDist();
    put(dist, "app/engine/pyodide/pyodide.asm.mjs", "__engine __session __network OWNER_INPUT(");
    put(dist, "app/engine/manifest.json", '{"note": "OWNER INPUT: x"}');
    expect(checkReleaseReady(dist)).toEqual([]);
  });
});

describe("the check agrees with the source of truth", () => {
  it("uses the same marker pattern and stub text as src/site/owner-input.ts", () => {
    expect(OWNER_INPUT_PATTERN_SOURCE).toBe(OWNER_INPUT_PATTERN.source);
    expect(PAGE_STUB_TEXT).toBe(PAGE_STUB);
  });

  it("lists exactly the markers of tests/build/productionBuild.test.ts (the map value excepted)", () => {
    const text = readFileSync(new URL("../build/productionBuild.test.ts", import.meta.url), "utf-8");
    const line = /const MARKERS = \[(.*)\];/.exec(text)?.[1] ?? "";
    const names = [...line.matchAll(/"([A-Za-z_]+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(5);
    expect([...TEST_MARKERS].sort()).toEqual([...names].sort());
  });
});
