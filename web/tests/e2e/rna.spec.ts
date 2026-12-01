// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Expected values come from the engine, computed natively (core.api.analyze_rna on pUC19 / its ORF 1 with
// genetic code 11); the page only formats them.
const VIENNA = "Energy-based folding (ViennaRNA) is available in the desktop/terminal version.";
const ORF_RNA_60 = "AUGAGUAUUCAACAUUUCCGUGUCGCCCUUAUUCCCUUUUUUGCGGCAUUUUGCCUUCCU";
const DNA_RNA_60 = "UCGCGCGUUUCGGUGAUGACGGUGAAAACCUCUGACACAUGCAGCUCCCGGAGACGGUCA";

async function openPuc19(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  return page.locator("main");
}

async function selectOrf1(page: Page) {
  const main = page.locator("main");
  await page.getByRole("link", { name: "ORFs" }).click();
  const form = main.getByRole("form", { name: "Search settings" });
  await form.getByLabel("Genetic code").selectOption("11");
  await form.getByRole("button", { name: "Find ORFs" }).click();
  const rows = main.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr");
  await expect(rows).toHaveCount(17, { timeout: 60_000 });
  await rows.first().getByRole("button", { name: "Select" }).click();
  await expect(page.getByTestId("selected-orf-bar")).toContainText("1,626–2,486");
}

async function openRna(page: Page) {
  await page.getByRole("link", { name: "RNA", exact: true }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "RNA", level: 1 })).toBeVisible();
  return main;
}

function kpi(main: ReturnType<Page["locator"]>, label: string) {
  return main.locator(".kpis .kpi", { hasText: label }).locator(".v");
}

test("pUC19: the selected ORF is analyzed; clearing it re-runs on the whole record", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  await selectOrf1(page);
  const main = await openRna(page);

  const source = main.getByTestId("rna-source");
  await expect(source).toHaveText("Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)", { timeout: 120_000 });
  await expect(main.getByRole("tab")).toHaveText([
    "RNA Overview", "Translation & Codon Analysis", "RNA Features", "Complete RNA Report", "RNA Sequence", "Secondary Structure (ViennaRNA)",
  ]);
  await expect(kpi(main, "RNA length")).toHaveText("861 nt");
  await expect(kpi(main, "GC content")).toHaveText("49.13 %");
  await expect(kpi(main, "AUG starts")).toHaveText("19");
  await expect(kpi(main, "Stop codons")).toHaveText("43");
  await expect(kpi(main, "Feature score")).toHaveText("90/100");
  const panel = main.getByRole("tabpanel");
  await expect(panel).toContainText("Selected ORF");
  await expect(panel).toContainText("ORF-001");
  await expect(panel).toContainText("VALID - Unambiguous");

  // Clearing the ORF: the page recomputes for the whole record, never showing the old result for it.
  await page.getByTestId("selected-orf-bar").getByRole("button", { name: "Clear" }).click();
  await expect(source).toHaveText("Analyzed: Selected DNA (whole record)", { timeout: 120_000 });
  await expect(kpi(main, "RNA length")).toHaveText("2,686 nt");
  await expect(kpi(main, "GC content")).toHaveText("50.63 %");
  await expect(kpi(main, "AUG starts")).toHaveText("32");
  await expect(kpi(main, "Stop codons")).toHaveText("107");
});

test("the tabs: translation frames, features, report, sequence", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  await selectOrf1(page);
  const main = await openRna(page);
  await expect(main.getByTestId("rna-source")).toBeVisible({ timeout: 120_000 });
  const panel = main.getByRole("tabpanel");

  await main.getByRole("tab", { name: "Translation & Codon Analysis" }).click();
  await expect(panel).toContainText("Frame +1");
  await expect(panel).toContainText("286 aa");
  await expect(panel).toContainText("MSIQHFRVALIPFFAAFCLPVFAHPETLVKVKDAEDQLGARVGYIELDLNSGKILESFRP");
  await expect(panel).toContainText("Longest/complete frame by heuristic: +1");

  await main.getByRole("tab", { name: "RNA Features" }).click();
  await expect(panel).toContainText("90/100");
  const hairpins = panel.getByRole("table", { name: "Hairpin screen" });
  await expect(hairpins.locator("tbody tr")).toHaveCount(500);
  await expect(panel.getByText("500 of 546 shown")).toBeVisible();
  await panel.getByRole("button", { name: "Show more Hairpin screen" }).click();
  await expect(panel.getByText("546 of 546 shown")).toBeVisible();
  await expect(hairpins.locator("tbody tr")).toHaveCount(546);
  await expect(panel.getByText("13 of 13 shown").first()).toBeVisible();

  await main.getByRole("tab", { name: "Complete RNA Report" }).click();
  // Ruling R9: the DNA preview of the report comes from the bridge (the terminal prints it empty).
  await expect(panel).toContainText("ATGAGTATTCAACATTTCCGTGTCGCCCTT...ATAGGTGCCTCACTGATTAAGCATTGGTAA");
  await expect(panel).toContainText("AUGAGUAUUCAACAUUUCCGUGUCGCCCUU...AUAGGUGCCUCACUGAUUAAGCAUUGGUAA");
  await expect(panel).toContainText("+0.045");

  await main.getByRole("tab", { name: "RNA Sequence" }).click();
  await expect(panel).toContainText("861 nt");
  const line1 = panel.locator('[data-line="0"]');
  await expect(line1.locator(".rng")).toHaveText("1–60");
  await expect(line1.locator(".bases")).toHaveText(ORF_RNA_60);
  await expect(panel.locator("[data-line]")).toHaveCount(15);
  await expect(panel.locator('[data-line="14"] .rng')).toHaveText("841–861");
});

test("whole record: the RNA sequence view reads the text through the bridge", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const main = await openRna(page);
  await expect(main.getByTestId("rna-source")).toHaveText("Analyzed: Selected DNA (whole record)", { timeout: 120_000 });
  await main.getByRole("tab", { name: "RNA Sequence" }).click();
  const panel = main.getByRole("tabpanel");
  await expect(panel.locator('[data-line="0"] .bases')).toHaveText(DNA_RNA_60);
  await expect(panel.locator("[data-line]")).toHaveCount(45);
  await expect(panel.locator('[data-line="44"] .rng')).toHaveText("2,641–2,686");
  await expect(panel).toContainText("Showing 1–2,686 of 2,686 nt");
  await expect(panel.getByRole("button", { name: "Next window" })).toBeDisabled();
});

test("Secondary Structure: the ViennaRNA sentence, the engine's reason, the caution and the hairpin screen", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  await selectOrf1(page);
  const main = await openRna(page);
  await expect(main.getByTestId("rna-source")).toBeVisible({ timeout: 120_000 });
  await main.getByRole("tab", { name: "Secondary Structure (ViennaRNA)" }).click();
  const structure = main.getByTestId("rna-structure");
  await expect(structure).toContainText(VIENNA, { timeout: 120_000 });
  // The engine's own reason (the package is not shipped in the browser).
  await expect(structure).toContainText("ViennaRNA is not available");
  await expect(structure).toContainText("It knows no energies, and most of its candidates are not stable on their own.");
  await expect(structure).toContainText("500 of 546 shown");
  await expect(structure.getByRole("table", { name: "Hairpin screen" }).locator("tbody tr")).toHaveCount(500);
  // The engine's positions are 1-based already: shown as they are (read from the engine's result, not typed).
  const first = await page.evaluate(() => (window as any).__session.results.rna.data.structure.hairpins.first[0]);
  await expect(structure.getByRole("table", { name: "Hairpin screen" }).locator("tbody tr").first()).toContainText(`${first.start}–${first.end}`);
  await expect(structure).toContainText("From the user guide (terminal version):");

  // Clearing the ORF: the structure and the hairpins follow the new input (whole record: 2,060 candidates).
  await page.getByTestId("selected-orf-bar").getByRole("button", { name: "Clear" }).click();
  await expect(main.getByTestId("rna-source")).toHaveText("Analyzed: Selected DNA (whole record)", { timeout: 120_000 });
  await expect(main.getByTestId("rna-structure")).toContainText("500 of 2,060 shown", { timeout: 120_000 });
});

test("the RNA screen has no serious or critical axe violations (overview and structure tab)", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  await selectOrf1(page);
  const main = await openRna(page);
  await expect(main.getByTestId("rna-source")).toBeVisible({ timeout: 120_000 });
  const scan = async () =>
    (await new AxeBuilder({ page }).analyze()).violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
  expect(await scan()).toEqual([]);
  for (const name of ["Complete RNA Report", "RNA Sequence", "Secondary Structure (ViennaRNA)"]) {
    await main.getByRole("tab", { name }).click();
    await expect(main.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    await expect(main.getByRole("tabpanel")).toBeVisible();
    expect(await scan()).toEqual([]);
  }
});

test("cancel during a 1-Mb run: NOTE and Run again; the app keeps working", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  // Open the RNA module first, so that the 1-Mb record is analyzed here and not by the overview.
  const main = await openRna(page);
  await expect(main.getByTestId("rna-source")).toBeVisible({ timeout: 120_000 });
  await page.evaluate(async () => {
    const session = (window as any).__session;
    // Seeded generator (mulberry32) for a reproducible 1-Mb sequence.
    let seed = 4242;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const parts: string[] = [];
    for (let i = 0; i < 1_000_000; i += 1) parts.push("ACGT"[Math.floor(rand() * 4)]);
    await session.loadText("random.fasta", ">random\n" + parts.join("") + "\n");
    await session.selectRecord(1);
  });
  const job = main.getByTestId("module-job");
  await expect(job).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_000);
  await job.getByRole("button", { name: "Cancel" }).click();
  const note = main.getByText("Cancelled. Run the analysis again when you are ready.");
  await expect(note).toBeVisible({ timeout: 90_000 });
  await expect(main.locator(".notice", { hasText: "Cancelled. Run the analysis again" })).toContainText("NOTE");
  await expect(main.getByRole("button", { name: "Run again" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__engine.status), { timeout: 90_000 }).toBe("ready");
  // The structure tab stays reachable without a current RNA result: the sentence and the reason come from the
  // structure alone, the hairpin screen offers to run the RNA analysis.
  await main.getByRole("tab", { name: "Secondary Structure (ViennaRNA)" }).click();
  await expect(main.getByTestId("rna-structure")).toContainText(VIENNA, { timeout: 90_000 });
  await expect(main.getByRole("button", { name: "Run the RNA analysis" })).toBeVisible();
  // The engine works after the restart: the first record still analyzes.
  await page.evaluate(() => (window as any).__session.selectRecord(0));
  await expect(main.getByTestId("rna-source")).toHaveText("Analyzed: Selected DNA (whole record)", { timeout: 120_000 });
  await expect(kpi(main, "RNA length")).toHaveText("2,686 nt");
});

test("homopolymer positions are the engine's own (1-based) numbers", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  await selectOrf1(page);
  const main = await openRna(page);
  await expect(main.getByTestId("rna-source")).toBeVisible({ timeout: 120_000 });
  await main.getByRole("tab", { name: "RNA Features" }).click();
  const first = await page.evaluate(() => (window as any).__session.results.rna.data.homopolymers.first[0]);
  await expect(main.getByRole("table", { name: "Homopolymer regions" }).locator("tbody tr").first()).toContainText(`${first.start}–${first.end}`);
});
