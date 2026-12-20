// SPDX-License-Identifier: AGPL-3.0-or-later
// Copies the built site (dist) into a checkout of the repository synapse-website and keeps its CNAME.
// Node's own modules only: this script runs in the deploy job, which installs no npm packages.
//
//   node stage-site.mjs --dist <built site> --site <checkout of synapse-website>
//
// Everything is checked first; `site` is changed only when every check has passed. Nothing here talks to git or the network.
//
// LIMIT: once the replacement has begun (old files deleted, new ones renamed in), a failure leaves the folder half replaced; there
// is no way back. That is why this script must run on a FRESH checkout that is thrown away on failure (the deploy job does), never
// on a working copy that holds anything else.
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_CNAME = "synapse-gen.com";
/** GitHub refuses files of 100 MB and more. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
/**
 * The browser engine loads these Python files at run time. Ruling P (2026-12-20): `.py` is allowed exactly under this folder and
 * refused everywhere else, so a new folder with `.py` files is refused until someone decides on it.
 */
export const ALLOWED_PY_DIR = "app/engine/synapse_bridge/";
const SOURCE_EXTENSIONS = [".ts", ".svelte", ".astro", ".map", ".py"];

/** True when child is parent itself or lies inside it (on another Windows drive, relative() returns an absolute path: not inside). */
function isInside(parent, child) {
  const rel = relative(parent, child);
  return rel === "" || (rel !== ".." && !rel.startsWith("../") && !rel.startsWith("..\\") && !isAbsolute(rel));
}

/** Every entry of dist as { rel, abs, stat } (lstat: links are seen, never followed). */
function listDist(dist) {
  const entries = [];
  const walk = (dir, prefix) => {
    for (const name of readdirSync(dir)) {
      const abs = join(dir, name);
      const stat = lstatSync(abs);
      const rel = `${prefix}${name}`;
      entries.push({ rel, abs, stat });
      if (stat.isDirectory()) walk(abs, `${rel}/`);
    }
  };
  walk(dist, "");
  return entries;
}

function problemsOfDist(entries) {
  const problems = [];
  const names = new Set(entries.map((e) => e.rel));
  if (!names.has("index.html")) problems.push("dist has no index.html");
  for (const { rel, stat } of entries) {
    const parts = rel.split("/");
    const lower = rel.toLowerCase();
    if (stat.isSymbolicLink()) problems.push(`${rel}: symbolic link (links are never followed or copied)`);
    else if (parts.some((part) => part.toLowerCase() === ".git")) problems.push(`${rel}: dist must not contain a .git folder`);
    else if (rel.toLowerCase() === "cname") problems.push(`${rel}: dist must not contain a CNAME (the one in synapse-website is kept)`);
    else if (parts.includes("node_modules")) problems.push(`${rel}: node_modules path`);
    else if (stat.isFile()) {
      const extension = SOURCE_EXTENSIONS.find((ext) => lower.endsWith(ext));
      if (extension === ".py") {
        if (!rel.startsWith(ALLOWED_PY_DIR)) problems.push(`${rel}: a .py file is not allowed outside ${ALLOWED_PY_DIR} (source file)`);
      } else if (extension) {
        problems.push(`${rel}: ${extension} file is not allowed (source file)`);
      }
      if (stat.size >= MAX_FILE_BYTES) problems.push(`${rel}: ${(stat.size / 1024 / 1024).toFixed(1)} MB, files of 100 MB or more are refused by GitHub`);
    } else if (!stat.isDirectory()) {
      problems.push(`${rel}: not a regular file`);
    }
  }
  return problems;
}

/** Differences between a folder and its copy by relative path and size (not just the count): one line per difference. */
export function copyDifferences(source, copy) {
  const sizes = (dir) => new Map(listDist(dir).filter((e) => e.stat.isFile()).map((e) => [e.rel, e.stat.size]));
  const want = sizes(source);
  const have = sizes(copy);
  const found = [];
  for (const [rel, size] of want) {
    if (!have.has(rel)) found.push(`${rel}: missing in the copy`);
    else if (have.get(rel) !== size) found.push(`${rel}: size ${have.get(rel)} in the copy, ${size} in the source`);
  }
  for (const rel of have.keys()) if (!want.has(rel)) found.push(`${rel}: extra file in the copy`);
  return found;
}

/**
 * @param {{dist: string, site: string, cname?: string}} options
 * @returns {{copied: number, removed: number}} copied: files copied from dist; removed: files deleted from site (CNAME and .git excluded).
 */
export function stageSite({ dist, site, cname = DEFAULT_CNAME }) {
  // 1. Checks. Nothing is written until all of them have passed.
  if (!existsSync(dist) || !lstatSync(dist).isDirectory()) throw new Error(`dist is not a folder: ${dist}`);
  if (!existsSync(site) || !lstatSync(site).isDirectory()) throw new Error(`site is not a folder: ${site}`);
  const realDist = realpathSync(dist);
  const realSite = realpathSync(site);
  if (isInside(realDist, realSite) || isInside(realSite, realDist)) {
    throw new Error("dist and site are the same folder or one is inside the other");
  }
  if (!existsSync(join(site, ".git"))) throw new Error(`site is not a git checkout (no .git): ${site}`);
  const cnamePath = join(site, "CNAME");
  if (!existsSync(cnamePath)) throw new Error(`site has no CNAME file; refusing to replace the site (expected ${cname})`);
  const cnameText = readFileSync(cnamePath, "utf-8");
  if (cnameText !== cname && cnameText !== `${cname}\n`) {
    throw new Error(`the CNAME of site is not exactly "${cname}"; refusing to change anything`);
  }
  const entries = listDist(realDist);
  const problems = problemsOfDist(entries);
  if (problems.length > 0) throw new Error(`dist is not fit to publish:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  const files = entries.filter((e) => e.stat.isFile());

  // 2. Copy into a staging folder next to the site (same disk). A failure here leaves the site as it was.
  const staging = mkdtempSync(join(dirname(realSite), `${basename(realSite)}.stage-`));
  try {
    cpSync(realDist, staging, { recursive: true, dereference: false, verbatimSymlinks: true });
    const differences = copyDifferences(realDist, staging);
    if (differences.length > 0) throw new Error(`staging copy differs from dist:\n${differences.slice(0, 10).map((d) => `  - ${d}`).join("\n")}`);

    // 3. Replace. Renames within one disk: no file is half written.
    let removed = 0;
    const countFiles = (dir) => listDist(dir).filter((e) => e.stat.isFile()).length;
    for (const name of readdirSync(realSite)) {
      if (name === ".git" || name === "CNAME") continue;
      const path = join(realSite, name);
      removed += lstatSync(path).isDirectory() ? countFiles(path) : 1;
      rmSync(path, { recursive: true, force: true });
    }
    for (const name of readdirSync(staging)) renameSync(join(staging, name), join(realSite, name));
    writeFileSync(join(realSite, ".nojekyll"), "");
    return { copied: files.length, removed };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

function argument(name) {
  const index = process.argv.indexOf(name);
  return index > 0 ? process.argv[index + 1] : undefined;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = argument("--dist");
  const site = argument("--site");
  if (!dist || !site) {
    console.error("usage: node stage-site.mjs --dist <built site> --site <checkout of synapse-website>");
    process.exit(2);
  }
  try {
    const { copied, removed } = stageSite({ dist: resolve(dist), site: resolve(site) });
    console.log(`Staged ${copied} files into ${site} (${removed} old files removed; CNAME kept, .nojekyll written).`);
  } catch (error) {
    console.error(`REFUSED: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
