// SPDX-License-Identifier: AGPL-3.0-or-later
// `npm run test:build`: a production build (no PUBLIC_SYNAPSE_TEST_* variables) must carry no test-map handling and no
// network probe. The variables are read as static `import.meta.env.PUBLIC_...` accesses, which the build replaces by
// constants. A test build of the same source must carry them (positive control: the markers are real).
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const WEB = fileURLToPath(new URL("../../", import.meta.url));
const MAP_VALUE = "http://127.0.0.1:1/marker-for-the-build-test";
// `__engine`, `__session` and `__network` are the page's test hooks (App.svelte).
const MARKERS = ["PUBLIC_SYNAPSE_TEST_ENDPOINTS", "PUBLIC_SYNAPSE_TEST_BUILD", "__open_request", "_probe_args", "__engine", "__session", "__network", "PUBLIC_SYNAPSE_TEST_HERO_FILM", MAP_VALUE];
const HOOKS = ["__engine", "__session", "__network"];
// The hero film module (and its `data-hero-state` attribute) is part of every build: Astro emits the script of the HeroFilm component even
// while no page renders it, and it is not test-only. The test film is switched on by PUBLIC_SYNAPSE_TEST_HERO_FILM, read only in the page's
// markup step, so that name must not appear in any script; tests/build/site.test.ts checks that no production page loads the module.

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** Builds the site into a temp directory and returns the text of its scripts. */
function buildScripts(testBuild: boolean): { text: string; landing: string } {
  const out = mkdtempSync(join(tmpdir(), "synapse-build-"));
  try {
    // vitest sets NODE_ENV=test, which would make the build a development build (`import.meta.env.DEV`).
    const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: "production" };
    for (const name of Object.keys(env)) if (name.startsWith("PUBLIC_SYNAPSE_TEST")) delete env[name];
    if (testBuild) {
      env.PUBLIC_SYNAPSE_TEST_BUILD = "1";
      env.PUBLIC_SYNAPSE_TEST_HERO_FILM = "1";
      env.PUBLIC_SYNAPSE_TEST_ENDPOINTS = JSON.stringify({ "https://api.openalex.org/works": MAP_VALUE });
    }
    const build = spawnSync(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--outDir", out], {
      cwd: WEB, env, encoding: "utf-8", timeout: 240_000,
    });
    expect(build.status, `${build.stdout}${build.stderr}`).toBe(0);
    const scripts = files(out).filter((path) => /\.(js|mjs)$/.test(path));
    expect(scripts.length).toBeGreaterThan(0);
    return { text: scripts.map((path) => readFileSync(path, "utf-8")).join("\n"), landing: readFileSync(join(out, "index.html"), "utf-8") };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

describe("builds", () => {
  it("a test build carries the probe and the test map (positive control)", () => {
    const { text, landing } = buildScripts(true);
    // The film slot of the landing page exists only in a test build (HERO_FILM is null in production).
    expect(landing).toContain("<template data-hero-template");
    expect(landing).toContain("data-hero-controls");
    expect(text).toContain("__open_request");
    expect(text).toContain("_probe_args");
    expect(text).toContain(MAP_VALUE);
    for (const hook of HOOKS) expect(text, hook).toContain(hook);
  }, 300_000);

  it("a production build contains no test-endpoint map handling and no open-request probe", () => {
    const { text, landing } = buildScripts(false);
    expect(landing).not.toMatch(/<template\b|<video\b|data-hero-controls/);
    for (const marker of MARKERS) expect(text.includes(marker), marker).toBe(false);
  }, 300_000);
});
