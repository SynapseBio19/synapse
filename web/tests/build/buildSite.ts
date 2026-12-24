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

const cached = new Map<string, Promise<BuiltSite>>();
const builtDirs: string[] = [];

/** Removes the temp build folders; call it from afterAll. */
export function cleanupSite(): void {
  for (const dir of builtDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  cached.clear();
}

/**
 * Builds the production site (no PUBLIC_SYNAPSE_TEST* variables) into a temp directory, once per owner data set.
 * Without `owner` the site is built from legal.ts as it is; with it, that data is injected (owner.astro.config.mjs).
 */
export function buildSiteOnce(owner?: object): Promise<BuiltSite> {
  const key = owner ? JSON.stringify(owner) : "";
  let site = cached.get(key);
  site ??= (async () => {
    const dir = mkdtempSync(join(tmpdir(), "synapse-site-"));
    builtDirs.push(dir);
    // vitest sets NODE_ENV=test, which would make the build a development build.
    const env: Record<string, string | undefined> = { ...process.env, NODE_ENV: "production", ASTRO_TELEMETRY_DISABLED: "1" };
    for (const name of Object.keys(env)) if (name.startsWith("PUBLIC_SYNAPSE_TEST")) delete env[name];
    const args = ["node_modules/astro/bin/astro.mjs", "build", "--outDir", dir];
    if (owner) {
      env.SYNAPSE_TEST_OWNER = key;
      args.push("--config", "tests/build/owner.astro.config.mjs");
    }
    const build = spawnSync(process.execPath, args, { cwd: WEB, env, encoding: "utf-8", timeout: 240_000 });
    if (build.status !== 0) throw new Error(`site build failed:\n${build.stdout}${build.stderr}`);
    const pages = new Map<string, string>();
    for (const path of files(dir)) {
      if (path.endsWith(".html")) pages.set(relative(dir, path).split(sep).join("/"), readFileSync(path, "utf-8"));
    }
    return { dir, pages };
  })();
  cached.set(key, site);
  return site;
}
