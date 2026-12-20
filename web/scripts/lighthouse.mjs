// SPDX-License-Identifier: AGPL-3.0-or-later
// `npm run test:lighthouse`: Lighthouse CI on a PRODUCTION build of the content pages (never /app).
//   1. builds the site (no PUBLIC_SYNAPSE_TEST_* variable) into .lighthouse/site, away from dist/;
//   2. runs lhci with lighthouserc.json on port 4341 (astro preview): the landing page 3 times (median), every other page once;
//   3. prints the median scores per page; results stay in .lighthouseci (git-ignored), nothing is uploaded.
// The browser comes from CHROME_PATH, else the Chromium of Playwright (CI), else the installed Edge on Windows. No browser is downloaded.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4341;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const LANDING_RUNS = 3;

async function findBrowser() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  try {
    const { chromium } = await import("@playwright/test");
    const path = chromium.executablePath();
    if (existsSync(path)) return path;
  } catch {
    // No Playwright browser here; fall through to Edge.
  }
  for (const path of ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"]) {
    if (existsSync(path)) return path;
  }
  throw new Error("No browser found: set CHROME_PATH (Edge or Chromium).");
}

function run(command, args, env) {
  const result = spawnSync(process.execPath, [command, ...args], { cwd: web, env, stdio: "inherit", timeout: 540_000 });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** The reports in .lighthouseci, grouped by page. */
function readReports(outputDir) {
  const byUrl = new Map();
  for (const name of readdirSync(outputDir)) {
    if (!/^lhr-.*\.json$/.test(name)) continue;
    const lhr = JSON.parse(readFileSync(join(outputDir, name), "utf-8"));
    if (!lhr.categories) continue;
    byUrl.set(lhr.finalDisplayedUrl, [...(byUrl.get(lhr.finalDisplayedUrl) ?? []), lhr]);
  }
  return byUrl;
}

/** A program on the computer (an ad blocker, for example) can add requests to other hosts to every page; Lighthouse then blames the site. Say so. */
function foreignRequests(reports) {
  const found = new Set();
  for (const runs of reports.values()) {
    for (const lhr of runs) {
      for (const item of lhr.audits["network-requests"]?.details?.items ?? []) {
        if (typeof item.url === "string" && /^https?:/.test(item.url) && !item.url.startsWith(ORIGIN)) found.add(new URL(item.url).origin);
      }
    }
  }
  return [...found];
}

function printScores(rows) {
  console.log("\nLighthouse scores (median of the runs; 0-100):");
  console.log("page".padEnd(46), "runs", "perf", "a11y", "best", "seo");
  for (const [url, runs] of [...rows].sort()) {
    const score = (id) => Math.round(100 * median(runs.map((r) => r.categories[id].score)));
    console.log(url.replace(ORIGIN, "").padEnd(46), String(runs.length).padEnd(4), String(score("performance")).padEnd(4), String(score("accessibility")).padEnd(4), String(score("best-practices")).padEnd(4), score("seo"));
  }
}

/** Windows often cannot stop the browser Lighthouse started, or delete its profile folder (EPERM). Stop the browsers whose profile folder is a Lighthouse temp folder (Lighthouse started them), and remove only the folders created during this run. */
function cleanUpBrowser(tempBefore) {
  if (process.platform === "win32") {
    spawnSync("powershell.exe", ["-NoProfile", "-Command",
      "Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(msedge|chrome)\\.exe$' -and $_.CommandLine -match 'Temp.lighthouse\\.' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"], { timeout: 30_000 });
  }
  for (const name of readdirSync(tmpdir())) {
    if (/^lighthouse\./.test(name) && !tempBefore.has(name)) rmSync(join(tmpdir(), name), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
}

const chrome = await findBrowser();
const env = { ...process.env, CHROME_PATH: chrome, NODE_ENV: "production", ASTRO_TELEMETRY_DISABLED: "1" };
for (const name of Object.keys(env)) if (name.startsWith("PUBLIC_SYNAPSE_TEST")) delete env[name];
console.log(`Browser: ${chrome}`);

if (!existsSync(join(web, "public", "app", "engine", "manifest.json"))) {
  if (run("scripts/build-engine.mjs", [], env) !== 0) process.exit(1);
}
rmSync(join(web, ".lighthouse"), { recursive: true, force: true });
rmSync(join(web, ".lighthouseci"), { recursive: true, force: true });
mkdirSync(join(web, ".lighthouseci"), { recursive: true });
if (run("node_modules/astro/bin/astro.mjs", ["build", "--root", ".", "--config", "scripts/lighthouse.astro.config.mjs"], env) !== 0) process.exit(1);

const tempBefore = new Set(readdirSync(tmpdir()));
const rows = new Map();
let status = 0;
const lhci = "node_modules/@lhci/cli/src/cli.js";
try {
  // The landing page three times (median), then every other page once. Each autorun empties .lighthouseci, so its reports are read in between.
  for (const args of [[`--collect.url=${ORIGIN}/`, `--collect.numberOfRuns=${LANDING_RUNS}`], []]) {
    status = Math.max(status, run(lhci, ["autorun", "--config=lighthouserc.json", ...args], env));
    for (const [url, runs] of readReports(join(web, ".lighthouseci"))) rows.set(url, runs);
  }
} finally {
  cleanUpBrowser(tempBefore);
}
printScores(rows);
const foreign = foreignRequests(rows);
if (foreign.length > 0) {
  console.log(`\nWARNING: the pages made requests to other hosts: ${foreign.join(", ")}. The site itself requests none (the build tests check this), so a program on this computer, for example an ad blocker, is adding them.`);
  console.log("They lower Best Practices (is-on-https, errors-in-console). Pause that program and run again; the thresholds are not lowered for it.");
}
process.exit(status);
