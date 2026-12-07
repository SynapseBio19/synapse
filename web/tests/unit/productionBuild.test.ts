// SPDX-License-Identifier: AGPL-3.0-or-later
// A production build (no PUBLIC_SYNAPSE_TEST_* variables) must carry no test-map handling and no network probe:
// the variables are read as static `import.meta.env.PUBLIC_...` accesses, which the build replaces by constants.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const WEB = fileURLToPath(new URL("../../", import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe("production build", () => {
  it("contains no test-endpoint map handling and no open-request probe", () => {
    const out = mkdtempSync(join(tmpdir(), "synapse-prod-build-"));
    try {
      const env = { ...process.env };
      for (const name of Object.keys(env)) if (name.startsWith("PUBLIC_SYNAPSE_TEST")) delete env[name];
      const build = spawnSync(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--outDir", out], {
        cwd: WEB, env, encoding: "utf-8", timeout: 240_000,
      });
      expect(build.status, `${build.stdout}${build.stderr}`).toBe(0);
      const scripts = files(out).filter((path) => /\.(js|mjs)$/.test(path));
      expect(scripts.length).toBeGreaterThan(0);
      const workers = scripts.filter((path) => readFileSync(path, "utf-8").includes("synapse_bridge"));
      expect(workers.length, "the network worker must be in the build").toBeGreaterThan(0);
      for (const path of scripts) {
        const text = readFileSync(path, "utf-8");
        for (const marker of ["PUBLIC_SYNAPSE_TEST_ENDPOINTS", "PUBLIC_SYNAPSE_TEST_BUILD", "__open_request", "_probe_args"]) {
          expect(text.includes(marker), `${marker} in ${path}`).toBe(false);
        }
      }
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 300_000);
});
