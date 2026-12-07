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
const MARKERS = ["PUBLIC_SYNAPSE_TEST_ENDPOINTS", "PUBLIC_SYNAPSE_TEST_BUILD", "__open_request", "_probe_args", MAP_VALUE];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** Builds the site into a temp directory and returns the text of its scripts. */
function buildScripts(testBuild: boolean): string {
  const out = mkdtempSync(join(tmpdir(), "synapse-build-"));
  try {
    const env = { ...process.env };
    for (const name of Object.keys(env)) if (name.startsWith("PUBLIC_SYNAPSE_TEST")) delete env[name];
    if (testBuild) {
      env.PUBLIC_SYNAPSE_TEST_BUILD = "1";
      env.PUBLIC_SYNAPSE_TEST_ENDPOINTS = JSON.stringify({ "https://api.openalex.org/works": MAP_VALUE });
    }
    const build = spawnSync(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--outDir", out], {
      cwd: WEB, env, encoding: "utf-8", timeout: 240_000,
    });
    expect(build.status, `${build.stdout}${build.stderr}`).toBe(0);
    const scripts = files(out).filter((path) => /\.(js|mjs)$/.test(path));
    expect(scripts.length).toBeGreaterThan(0);
    return scripts.map((path) => readFileSync(path, "utf-8")).join("\n");
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

describe("builds", () => {
  it("a test build carries the probe and the test map (positive control)", () => {
    const text = buildScripts(true);
    expect(text).toContain("__open_request");
    expect(text).toContain("_probe_args");
    expect(text).toContain(MAP_VALUE);
  }, 300_000);

  it("a production build contains no test-endpoint map handling and no open-request probe", () => {
    const text = buildScripts(false);
    for (const marker of MARKERS) expect(text.includes(marker), marker).toBe(false);
  }, 300_000);
});
