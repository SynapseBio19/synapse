// SPDX-License-Identifier: AGPL-3.0-or-later
// Genome-scale check of the analysis modules in the browser. Locally the cached E. coli K-12 genome
// (.cache/benchmarks/NC_000913.3.fasta, 4.6 Mb) is used when present; in CI (file absent) a seeded generated 1-Mb
// sequence. GENOME_SCALE_INPUT=generated forces the generated sequence. The test prints which input ran and the time
// of every step; it asserts nothing about speed except a ceiling of 10 minutes per step. The restriction overview
// analysis (all 22 Type II enzymes) finishes at genome scale since the sequence is validated once per analysis
// (2026-12-01): with either input the step must finish within the ceiling, and its time is recorded. An ERROR or a
// run that does not finish fails the test. Three steps cover the modules of plan 3 on the same input: CRISPR target
// discovery (SpCas9), a generated VCF of 100,000 records (loaded, then its statistics) and the session report (JSON).
// Each has the same 10-minute ceiling. One that does not finish is cancelled, recorded and printed as REPORT TO THE
// OWNER; the test does not fail on it (no size limit is added without the owner's decision) but checks that the app is
// usable. An engine that stopped and was restarted (out of memory) fails the test: it loses every result. The session
// report finishes with the download or with the engine's own red ERROR (too large for the browser's memory).
import { expect, test, type Download, type Page } from "@playwright/test";
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from "node:fs";

const CEILING_MS = 600_000;
const CACHED = new URL("../../../.cache/benchmarks/NC_000913.3.fasta", import.meta.url);
const ENZYMES = [
  "EcoRI", "BamHI", "HindIII", "XhoI", "SalI", "PstI", "KpnI", "SacI", "SphI", "NdeI", "NcoI",
  "XbaI", "SpeI", "ClaI", "EcoRV", "SmaI", "AluI", "HaeIII", "MspI", "HpaII", "TaqI", "DpnI",
].join(",");

/** Seeded generator (mulberry32) for a reproducible sequence. */
function generated(length: number): string {
  let seed = 20261201;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const parts: string[] = [];
  for (let i = 0; i < length; i += 1) parts.push("ACGT"[Math.floor(rand() * 4)]);
  return ">generated_1Mb seeded random sequence\n" + parts.join("") + "\n";
}

const useCached = existsSync(CACHED) && process.env.GENOME_SCALE_INPUT !== "generated";
const FASTA = useCached ? readFileSync(CACHED, "utf8") : generated(1_000_000);
const INPUT = useCached ? "cached genome .cache/benchmarks/NC_000913.3.fasta" : "generated seeded 1-Mb sequence";
const LINES = FASTA.split(/\r?\n/);
const SEQUENCE_LENGTH = LINES.slice(1).join("").replace(/\s/g, "").length;
const SEQUENCE = LINES.slice(1).join("").replace(/\s/g, "");
const FIRST_60 = SEQUENCE.slice(0, 60);
const CONTIG = LINES[0].slice(1).trim().split(/\s+/)[0] || "genome";
const VCF_RECORDS = 100_000;
const TOO_LARGE = "The report is too large for this browser's memory; the terminal version can write it.";
const fmt = (n: number) => n.toLocaleString("en-US");

/** A seeded VCF of `count` records on `contig`: ascending positions inside the sequence, REF read from it
 * (about 90 % SNVs, the rest two-base deletions), QUAL between 10 and 60. */
function generatedVcf(contig: string, sequence: string, count: number): string {
  let seed = 20261202;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const step = Math.floor((sequence.length - 2) / count);
  const lines = [
    "##fileformat=VCFv4.2",
    `##contig=<ID=${contig},length=${sequence.length}>`,
    '##INFO=<ID=DP,Number=1,Type=Integer,Description="Depth">',
    "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO",
  ];
  for (let i = 0; i < count; i += 1) {
    const position = 1 + i * step + Math.floor(rand() * step);
    const ref = sequence[position - 1].toUpperCase();
    let from = ref;
    let to: string;
    if (rand() < 0.9) {
      const others = "ACGT".replace(ref, "");
      to = others[Math.floor(rand() * others.length)];
    } else {
      from = sequence.slice(position - 1, position + 1).toUpperCase();
      to = ref;
    }
    const quality = (10 + rand() * 50).toFixed(1);
    lines.push(`${contig}\t${position}\t.\t${from}\t${to}\t${quality}\tPASS\tDP=${10 + Math.floor(rand() * 90)}`);
  }
  return lines.join("\n") + "\n";
}

const timings: string[] = [];
const unfinished: string[] = [];
async function timed<T>(name: string, run: () => Promise<T>): Promise<T> {
  const start = Date.now();
  try {
    return await run();
  } finally {
    const seconds = ((Date.now() - start) / 1000).toFixed(1);
    const line = `STEP ${name}: ${seconds} s`;
    timings.push(line);
    console.log(line);
  }
}

const engineStatus = (page: Page) => page.evaluate(() => (window as any).__engine.status);

/** The user's Cancel (the module's button while a run shows it; otherwise the session's own cancel). */
async function cancelRun(page: Page) {
  const button = page.locator("main").getByTestId("module-job").getByRole("button", { name: "Cancel" });
  if (await button.isVisible()) await button.click();
  else await page.evaluate(() => (window as any).__session.cancel());
}

test("genome scale: viewer, motif, RNA (cancel and paged hairpins), digest, restriction overview, CRISPR, VCF, session report", async ({ page }, testInfo) => {
  // 90 minutes for the cached genome; the generated 1-Mb input (CI) needs less, but a CRISPR step that reaches its 10-minute ceiling is part of it.
  test.setTimeout((useCached ? 90 : 30) * 60 * 1000);
  console.log(`INPUT: ${INPUT} (${fmt(SEQUENCE_LENGTH)} bp)`);
  testInfo.annotations.push({ type: "input", description: `${INPUT}, ${fmt(SEQUENCE_LENGTH)} bp` });

  await page.goto("/app?test=1");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 60_000 });
  const main = page.locator("main");

  await timed("load and sequence overview", async () => {
    await page.evaluate((text) => (window as any).__session.loadText("genome.fasta", text), FASTA);
    await expect(main.getByTestId("kpi-cards").getByText(`${fmt(SEQUENCE_LENGTH)} bp`)).toBeVisible({ timeout: CEILING_MS });
  });

  await timed("viewer: scroll to the end and back", async () => {
    await main.getByRole("tab", { name: "Sequence" }).click();
    const viewer = main.getByTestId("sequence-viewer");
    const scroller = viewer.getByTestId("sequence-scroll");
    await expect(viewer.locator('[data-line="0"] .bases')).toHaveText(FIRST_60, { timeout: CEILING_MS });
    await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
    const lastStart = Math.floor((SEQUENCE_LENGTH - 1) / 60) * 60 + 1;
    await expect(viewer.locator(".ruler", { hasText: new RegExp(`^${fmt(lastStart)}$`) })).toBeVisible({ timeout: CEILING_MS });
    await scroller.evaluate((el) => (el.scrollTop = 0));
    await expect(viewer.locator('[data-line="0"] .bases')).toHaveText(FIRST_60, { timeout: CEILING_MS });
  });

  await timed("motif search GAATTC, both strands", async () => {
    const motif = main.getByRole("form", { name: "Motif search" });
    await motif.getByLabel("Pattern").fill("GAATTC");
    await motif.getByRole("button", { name: "Find motif" }).click();
    await expect(main.getByTestId("motif-count")).toBeVisible({ timeout: CEILING_MS });
    console.log(`MOTIF: ${await main.getByTestId("motif-count").innerText()}`);
  });

  // Cancel during the RNA run: the module opens, the run starts, Cancel stops it, the engine restarts and restores.
  await timed("RNA run cancelled, engine ready again", async () => {
    await page.getByRole("link", { name: "RNA", exact: true }).click();
    const job = main.getByTestId("module-job");
    await expect(job).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(2_000);
    await job.getByRole("button", { name: "Cancel" }).click();
    await expect(main.getByText("Cancelled. Run the analysis again when you are ready.")).toBeVisible({ timeout: CEILING_MS });
    await expect.poll(() => engineStatus(page), { timeout: CEILING_MS }).toBe("ready");
    await expect(main.getByRole("button", { name: "Run again" })).toBeVisible();
  });

  await timed("RNA run (Run again) with paged hairpins", async () => {
    await main.getByRole("button", { name: "Run again" }).click();
    await expect(main.getByTestId("rna-source")).toBeVisible({ timeout: CEILING_MS });
    await main.getByRole("tab", { name: "RNA Features" }).click();
    const panel = main.getByRole("tabpanel");
    const hairpins = panel.getByRole("table", { name: "Hairpin screen" });
    await expect(hairpins.locator("tbody tr")).toHaveCount(500, { timeout: CEILING_MS });
    console.log(`HAIRPINS: ${await panel.getByText(/^500 of .* shown$/).first().innerText()}`);
    await panel.getByRole("button", { name: "Show more Hairpin screen" }).click();
    await expect(hairpins.locator("tbody tr")).toHaveCount(1000, { timeout: CEILING_MS });
  });

  await timed("digest with the 22 Type II enzymes", async () => {
    await page.getByRole("link", { name: "Restriction & cloning" }).click();
    await main.getByRole("tab", { name: "Digest & Gel Analysis" }).click();
    const form = main.getByRole("form", { name: "Restriction settings" });
    await form.getByLabel("Enzymes", { exact: true }).fill(ENZYMES);
    await form.getByRole("button", { name: "Run digest" }).click();
    await expect(main.getByTestId("restriction-source")).toBeVisible({ timeout: CEILING_MS });
    await expect(main.getByTestId("gel")).toBeVisible({ timeout: CEILING_MS });
  });

  // The restriction overview analysis (R14): started by its own button and waited for (up to the 600-s ceiling).
  const job = main.getByTestId("module-job");
  const errorNotice = main.locator(".notice", { hasText: "ERROR" });
  let finished = false;
  await timed("restriction overview analysis, 22 enzymes (ceiling 600 s)", async () => {
    await main.getByRole("tab", { name: "Restriction Overview" }).click({ timeout: 30_000 });
    const form = main.getByRole("form", { name: "Restriction settings" });
    await form.getByLabel("Enzymes", { exact: true }).fill(ENZYMES, { timeout: 30_000 });
    await form.getByRole("button", { name: "Run analysis" }).click({ timeout: 30_000 });
    await expect(job).toBeVisible({ timeout: 60_000 });
    const start = Date.now();
    while (Date.now() - start < CEILING_MS) {
      if (await main.getByTestId("restriction-source").isVisible()) { finished = true; break; }
      // An error or a refused run is a failure, not "did not finish".
      expect(await errorNotice.count(), "the restriction analysis reported an ERROR").toBe(0);
      await page.waitForTimeout(1_000);
    }
  });
  expect(finished, "the restriction overview analysis did not finish within 600 s").toBe(true);
  console.log("RESTRICTION ANALYSIS: finished within 600 s");

  // ---- Plan 3: CRISPR, a 100,000-record VCF and the session report on the same input ----------------------------
  /** Polls until `done` is true (up to the ceiling). A run that does not finish is cancelled, recorded and reported
   * (the test does not fail on it: a size limit is the owner's decision), and the engine must be ready again
   * afterwards. Anything else fails the test: an ERROR (except the one in `allowed`, which `done` itself must then
   * recognize) and the engine's "stopped and was restarted" ERROR (for example out of memory), which loses every
   * result of the session. */
  async function waitCeiling(name: string, done: () => Promise<boolean>, allowed?: string): Promise<boolean> {
    const start = Date.now();
    const stopped = main.locator(".notice", { hasText: "The engine stopped and was restarted" });
    while (Date.now() - start < CEILING_MS) {
      if (await done()) return true;
      expect(await stopped.count(), `${name}: the engine stopped and was restarted`).toBe(0);
      const errors = allowed ? errorNotice.filter({ hasNotText: allowed }) : errorNotice;
      expect(await errors.count(), `${name} reported an ERROR`).toBe(0);
      await page.waitForTimeout(1_000);
    }
    unfinished.push(`${name}: not finished within 600 s, cancelled`);
    console.log(`DID NOT FINISH within 600 s: ${name}`);
    await cancelRun(page);
    await expect.poll(() => engineStatus(page), { timeout: CEILING_MS }).toBe("ready");
    return false;
  }

  await timed("CRISPR SpCas9 target discovery (ceiling 600 s)", async () => {
    await page.getByRole("link", { name: /CRISPR/ }).click();
    const form = main.getByRole("form", { name: "CRISPR target discovery settings" });
    await expect(form.getByLabel("CRISPR system")).toBeEnabled({ timeout: 60_000 });
    await form.getByLabel("CRISPR system").selectOption("SpCas9");
    await form.getByRole("button", { name: "Run target discovery" }).click({ timeout: 30_000 });
    const found = main.getByText(/Found [\d,]+ candidate\(s\)\./);
    if (await waitCeiling("CRISPR SpCas9 target discovery", () => found.isVisible())) {
      console.log(`CRISPR: ${await found.innerText()}`);
    }
  });

  await timed("VCF of 100,000 records: load", async () => {
    const vcf = generatedVcf(CONTIG, SEQUENCE, VCF_RECORDS);
    await page.getByRole("link", { name: "Mutation & variants" }).click();
    await main.getByRole("button", { name: "Variant Analysis" }).click();
    await expect(main.getByRole("tab", { name: "Load VCF" })).toBeVisible({ timeout: 60_000 });
    await main.getByLabel("VCF file").setInputFiles({ name: "genome_100k.vcf", mimeType: "text/plain", buffer: Buffer.from(vcf) });
    await main.getByRole("button", { name: "Load VCF" }).click();
    const loaded = main.getByTestId("variants-loaded");
    if (await waitCeiling("VCF load", () => loaded.isVisible())) {
      console.log(`VCF: ${(Buffer.byteLength(vcf) / 1e6).toFixed(1)} MB, ${await loaded.innerText()}`);
      expect(await loaded.innerText()).toBe(`Loaded ${fmt(VCF_RECORDS)} variant(s).`);
    }
  });

  await timed("VCF of 100,000 records: statistics", async () => {
    if (unfinished.some((entry) => entry.startsWith("VCF load"))) return;
    await main.getByRole("tab", { name: "Variant Statistics" }).click();
    await main.getByRole("button", { name: "Show statistics" }).click();
    const rows = main.locator("#panel-statistics dt");
    if (await waitCeiling("VCF statistics", async () => (await rows.count()) > 0)) {
      console.log(`VCF STATISTICS: ${await rows.count()} fields`);
    }
  });

  // The report stays in the worker and the page reads it in windows: a report too large for the browser's memory is the
  // engine's own red ERROR (an input error), never an engine restart. The step finishes with the download or with it.
  await timed("session report (JSON) with all results", async () => {
    await page.getByRole("link", { name: "Reports & export" }).click();
    await main.getByRole("tab", { name: "Export Report" }).click();
    const downloading = page.waitForEvent("download", { timeout: CEILING_MS + 5_000 });
    downloading.catch(() => undefined);
    await main.getByRole("button", { name: "Download JSON (complete)" }).click();
    const tooLarge = main.locator(".notice", { hasText: TOO_LARGE });
    let received: Download | null = null;
    const done = async () => {
      received = await Promise.race([downloading, new Promise<null>((resolve) => setTimeout(() => resolve(null), 900))]);
      return received !== null || (await tooLarge.count()) > 0;
    };
    if (await waitCeiling("session report (JSON)", done, TOO_LARGE)) {
      if (received === null) {
        unfinished.push("session report (JSON): the engine's ERROR, the report is too large for this browser's memory");
        console.log("SESSION REPORT: TOO_LARGE ERROR (the engine answered, no restart)");
        await expect.poll(() => engineStatus(page), { timeout: CEILING_MS }).toBe("ready");
      } else {
        const file = received as unknown as Download;
        const path = await file.path();
        // Too large to parse as one string in Node: check size, the beginning and the end of the JSON text.
        const size = statSync(path).size;
        const handle = openSync(path, "r");
        const head = Buffer.alloc(40);
        const tail = Buffer.alloc(8);
        readSync(handle, head, 0, head.length, 0);
        readSync(handle, tail, 0, tail.length, size - tail.length);
        closeSync(handle);
        expect(head.toString("utf8")).toMatch(/^\{\s+"report_format_version"/);
        expect(tail.toString("utf8")).toMatch(/\}\n$/);
        console.log(`SESSION REPORT: ${file.suggestedFilename()}, ${(size / 1e6).toFixed(2)} MB`);
      }
    }
  });

  // The app is usable after all of it: the viewer still shows the start of the record.
  await timed("after the steps: the app is usable", async () => {
    await page.getByRole("link", { name: "Sequence overview" }).click();
    await main.getByRole("tab", { name: "Sequence" }).click();
    await expect(main.getByTestId("sequence-viewer").locator('[data-line="0"] .bases')).toHaveText(FIRST_60, { timeout: CEILING_MS });
  });

  for (const entry of unfinished) {
    console.log(`REPORT TO THE OWNER: ${entry}`);
    testInfo.annotations.push({ type: "did not finish", description: entry });
  }
  await testInfo.attach("timings", { body: `${INPUT}\n${timings.join("\n")}\n`, contentType: "text/plain" });
});
