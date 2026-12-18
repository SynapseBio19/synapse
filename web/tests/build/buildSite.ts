// SPDX-License-Identifier: AGPL-3.0-or-later
// One production build of the whole site per test run, shared by the checks in site.test.ts (and by later tasks' checks).
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("../../", import.meta.url));

export interface BuiltSite {
  dir: string;
  /** Every .html file of the build, by path relative to the output folder with "/" separators ("features/index.html"). */
  pages: Map<string, string>;
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

let cached: Promise<BuiltSite> | undefined;
let builtDir: string | undefined;

/** Removes the temp build folder; call it from afterAll. */
export function cleanupSite(): void {
  if (builtDir) rmSync(builtDir, { recursive: true, force: true });
  builtDir = undefined;
  cached = undefined;
}

/** Builds the production site (no PUBLIC_SYNAPSE_TEST* variables) into a temp directory, once. */
export function buildSiteOnce(): Promise<BuiltSite> {
  cached ??= (async () => {
    const dir = mkdtempSync(join(tmpdir(), "synapse-site-"));
    builtDir = dir;
    // vitest sets NODE_ENV=test, which would make the build a development build.
    const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: "production", ASTRO_TELEMETRY_DISABLED: "1" };
    for (const name of Object.keys(env)) if (name.startsWith("PUBLIC_SYNAPSE_TEST")) delete env[name];
    const build = spawnSync(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--outDir", dir], {
      cwd: WEB, env, encoding: "utf-8", timeout: 240_000,
    });
    if (build.status !== 0) throw new Error(`site build failed:\n${build.stdout}${build.stderr}`);
    const pages = new Map<string, string>();
    for (const path of files(dir)) {
      if (path.endsWith(".html")) pages.set(relative(dir, path).split(sep).join("/"), readFileSync(path, "utf-8"));
    }
    return { dir, pages };
  })();
  return cached;
}
