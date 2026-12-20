// SPDX-License-Identifier: AGPL-3.0-or-later
// The deploy scripts against a REAL production build: the staging script must accept it as it is (so a new kind of file in the build,
// for example a new folder with .py files, is refused until someone decides on it), and the release-ready check must find nothing
// except the owner's open markers (which are wanted to block a deploy until the owner has supplied the data).
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ALLOWED_PY_DIR, stageSite } from "../../scripts/deploy/stage-site.mjs";
import { checkReleaseReady } from "../../scripts/deploy/check-release-ready.mjs";
import { buildSiteOnce, cleanupSite } from "./buildSite";

const temps: string[] = [];
afterAll(() => {
  cleanupSite();
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

function fakeSite(): string {
  const root = mkdtempSync(join(tmpdir(), "synapse-stage-build-"));
  temps.push(root);
  const site = join(root, "site");
  mkdirSync(join(site, ".git"), { recursive: true });
  writeFileSync(join(site, "CNAME"), "synapse-gen.com");
  writeFileSync(join(site, "old.html"), "old");
  return site;
}

describe("deploy scripts on a production build", () => {
  it("stageSite accepts the real build and keeps CNAME; the engine's .py files are exactly the allowed folder", async () => {
    const { dir } = await buildSiteOnce();
    const site = fakeSite();
    const result = stageSite({ dist: dir, site });
    expect(result.copied).toBeGreaterThan(30);
    expect(readFileSync(join(site, "CNAME"), "utf-8")).toBe("synapse-gen.com");
    expect(existsSync(join(site, ".nojekyll"))).toBe(true);
    expect(existsSync(join(site, "old.html"))).toBe(false);
    expect(existsSync(join(site, "index.html"))).toBe(true);
    expect(existsSync(join(site, "404.html"))).toBe(true);
    expect(existsSync(join(site, ALLOWED_PY_DIR, "dispatch.py"))).toBe(true);
  }, 300_000);

  it("a new folder with .py files in the build is refused", async () => {
    const { dir } = await buildSiteOnce();
    const copy = mkdtempSync(join(tmpdir(), "synapse-stage-copy-"));
    temps.push(copy);
    cpSync(dir, copy, { recursive: true });
    mkdirSync(join(copy, "app", "engine", "new_tools"), { recursive: true });
    writeFileSync(join(copy, "app", "engine", "new_tools", "x.py"), "# new");
    const site = fakeSite();
    expect(() => stageSite({ dist: copy, site })).toThrow(/new_tools\/x\.py/);
    expect(existsSync(join(site, "old.html"))).toBe(true);
  }, 300_000);

  it("the release-ready check finds only open owner markers on today's build (no test marker, stub or missing page)", async () => {
    const { dir } = await buildSiteOnce();
    const problems: string[] = checkReleaseReady(dir);
    const others = problems.filter((problem) => !problem.includes("open owner marker"));
    expect(others).toEqual([]);
  }, 300_000);
});
