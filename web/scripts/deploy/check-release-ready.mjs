// SPDX-License-Identifier: AGPL-3.0-or-later
// Refuses a build that is not fit to publish: an open OWNER_INPUT marker, a stub page, a test-build marker, a missing
// index.html or 404.html. Node's own modules only (it also runs in the deploy job).
//
//   node check-release-ready.mjs [dist]        (default: dist; exits 1 and lists the problems)
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Kept equal to src/site/owner-input.ts by tests/unit/stageSite.test.ts.
export const OWNER_INPUT_PATTERN_SOURCE = "\\[OWNER INPUT: [^\\]]+\\]";
export const PAGE_STUB_TEXT = "This page is being written.";
// Kept equal to the MARKERS of tests/build/productionBuild.test.ts (without its map value) by tests/unit/stageSite.test.ts.
export const TEST_MARKERS = [
  "PUBLIC_SYNAPSE_TEST_ENDPOINTS", "PUBLIC_SYNAPSE_TEST_BUILD", "__open_request", "_probe_args", "__engine", "__session", "__network", "PUBLIC_SYNAPSE_TEST_HERO_FILM",
];
// The engine folder holds Pyodide and the wheel, which are not ours to inspect; productionBuild.test.ts checks our own scripts.
const SKIPPED_FOLDER = "app/engine/";

function walk(dir, prefix, out) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    const rel = `${prefix}${name}`;
    if (lstatSync(abs).isDirectory()) walk(abs, `${rel}/`, out);
    else out.push({ rel, abs });
  }
  return out;
}

const TEXT_FILE = /\.(html|js|mjs|css|xml|json|txt|webmanifest|svg|md|map)$/i;
// Loose forms of the marker: "OWNER INPUT:" written by hand, or the function name left in a file.
const LOOSE_MARKERS = [/OWNER INPUT:/, /OWNER_INPUT\(/];

/** @returns {string[]} one line per problem; empty when the build is ready. */
export function checkReleaseReady(dist) {
  if (!existsSync(dist) || !lstatSync(dist).isDirectory()) return [`${dist}: not a folder`];
  const problems = [];
  const files = walk(dist, "", []);
  const names = new Set(files.map((f) => f.rel));
  for (const required of ["index.html", "404.html"]) {
    if (!names.has(required)) problems.push(`${required}: missing`);
  }
  const marker = new RegExp(OWNER_INPUT_PATTERN_SOURCE, "g");
  for (const { rel, abs } of files) {
    // The engine folder holds Pyodide, the wheel, the bridge and its manifest: not ours to inspect (productionBuild.test.ts checks our scripts).
    if (rel.startsWith(SKIPPED_FOLDER) || !TEXT_FILE.test(rel)) continue;
    const text = readFileSync(abs, "utf-8");
    const exact = new Set(text.match(marker) ?? []);
    for (const match of exact) problems.push(`${rel}: open owner marker ${match}`);
    const rest = text.replace(marker, "");
    if (LOOSE_MARKERS.some((pattern) => pattern.test(rest))) problems.push(`${rel}: loose owner marker text ("OWNER INPUT:" or "OWNER_INPUT(")`);
    if (rel.endsWith(".html") && text.includes(PAGE_STUB_TEXT)) problems.push(`${rel}: stub page ("${PAGE_STUB_TEXT}")`);
    for (const name of TEST_MARKERS) {
      if (text.includes(name)) problems.push(`${rel}: test-build marker ${name}`);
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? "dist");
  const problems = checkReleaseReady(dist);
  if (!process.env.PUBLIC_BLAST_RELAY_URL) {
    console.log("NOTE: PUBLIC_BLAST_RELAY_URL is not set; this build has no BLAST relay address (not a failure).");
  }
  if (problems.length > 0) {
    console.error(`NOT READY TO PUBLISH (${problems.length} problem${problems.length === 1 ? "" : "s"}):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`Release-ready check passed for ${dist}.`);
}
