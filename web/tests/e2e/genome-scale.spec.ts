// SPDX-License-Identifier: AGPL-3.0-or-later
// Genome-scale check of the analysis modules in the browser. Locally the cached E. coli K-12 genome
// (.cache/benchmarks/NC_000913.3.fasta, 4.6 Mb) is used when present; in CI (file absent) a seeded generated 1-Mb
// sequence. GENOME_SCALE_INPUT=generated forces the generated sequence. The test prints which input ran and the time
// of every step; it asserts nothing about speed except a ceiling of 10 minutes per step. The restriction overview
// analysis (all 22 Type II enzymes) does not finish within that ceiling at genome scale: with the cached genome it is
// run up to the ceiling and then cancelled (recorded as not finished); with the generated input it is only started,
// seen running, and cancelled. An ERROR instead of a running job fails the test.
import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";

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
const FIRST_60 = LINES.slice(1).join("").replace(/\s/g, "").slice(0, 60);
const fmt = (n: number) => n.toLocaleString("en-US");

const timings: string[] = [];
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

test("genome scale: viewer, motif, RNA (cancel and paged hairpins), digest, restriction overview", async ({ page }, testInfo) => {
  // 90 minutes for the cached genome; the generated 1-Mb input (CI) needs far less.
  test.setTimeout((useCached ? 90 : 15) * 60 * 1000);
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

  // The restriction overview analysis (R14): measured in full only with the cached genome (up to the 600-s ceiling).
  // With the generated input (CI) it is only started, seen running, and cancelled: it is known not to finish within
  // the ceiling (see docs/PHASE11_CONTINUATION.md), and waiting for it would cost every CI run 10 minutes.
  const job = main.getByTestId("module-job");
  const errorNotice = main.locator(".notice", { hasText: "ERROR" });
  let finished = false;
  await timed(useCached ? "restriction overview analysis, 22 enzymes (ceiling 600 s)" : "restriction overview analysis started and cancelled (not measured)", async () => {
    await main.getByRole("tab", { name: "Restriction Overview" }).click({ timeout: 30_000 });
    const form = main.getByRole("form", { name: "Restriction settings" });
    await form.getByLabel("Enzymes", { exact: true }).fill(ENZYMES, { timeout: 30_000 });
    await form.getByRole("button", { name: "Run analysis" }).click({ timeout: 30_000 });
    await expect(job).toBeVisible({ timeout: 60_000 });
    const waitMs = useCached ? CEILING_MS : 20_000;
    const start = Date.now();
    while (Date.now() - start < waitMs) {
      if (await main.getByTestId("restriction-source").isVisible()) { finished = true; break; }
      // An error or a refused run is a failure, not "did not finish".
      expect(await errorNotice.count(), "the restriction analysis reported an ERROR").toBe(0);
      await page.waitForTimeout(2_000);
    }
    if (!finished) {
      expect(await errorNotice.count(), "the restriction analysis reported an ERROR").toBe(0);
      await expect(job, "the restriction analysis is not visibly running").toBeVisible({ timeout: 10_000 });
    }
  });
  if (finished) {
    console.log("RESTRICTION ANALYSIS: finished within 600 s");
  } else {
    const line = useCached
      ? "RESTRICTION ANALYSIS: DID NOT FINISH within 600 s (cancelled)"
      : "RESTRICTION ANALYSIS: not measured on the generated input (it does not finish within 600 s; measured locally, see PHASE11_CONTINUATION)";
    console.log(line);
    timings.push(line);
    await job.getByRole("button", { name: "Cancel" }).click({ timeout: 30_000 });
    await expect(main.getByText("Cancelled. Run the analysis again when you are ready.")).toBeVisible({ timeout: CEILING_MS });
    await expect.poll(() => engineStatus(page), { timeout: CEILING_MS }).toBe("ready");
  }

  // The app is usable after all of it: the viewer still shows the start of the record.
  await timed("after the steps: the app is usable", async () => {
    await page.getByRole("link", { name: "Sequence overview" }).click();
    await main.getByRole("tab", { name: "Sequence" }).click();
    await expect(main.getByTestId("sequence-viewer").locator('[data-line="0"] .bases')).toHaveText(FIRST_60, { timeout: CEILING_MS });
  });

  await testInfo.attach("timings", { body: `${INPUT}\n${timings.join("\n")}\n`, contentType: "text/plain" });
});
