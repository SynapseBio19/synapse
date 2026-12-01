// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Expected values come from the engine: tests/unit/protein-engine-fixture.json is the bridge's own run_protein view
// for pUC19 ORF 1 (genetic code 11) and for the same protein as a pasted protein record, written natively by
// tests/unit/gen_protein_fixture.py. The page only formats them.
const FIXTURE = JSON.parse(readFileSync(new URL("../unit/protein-engine-fixture.json", import.meta.url), "utf-8"));
const ORF = FIXTURE.orf.data;
const RECORD = FIXTURE.record.data;
const fixed = (x: number, digits: number) => x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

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

async function openProtein(page: Page) {
  await page.getByRole("link", { name: "Protein", exact: true }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Protein", level: 1 })).toBeVisible();
  return main;
}

function kpi(main: ReturnType<Page["locator"]>, label: string) {
  return main.locator(".kpis .kpi", { hasText: label }).locator(".v");
}

test("pUC19 ORF 1: the protein of the selected ORF with the engine's MW and pI; clearing the ORF shows the note", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const main = await openProtein(page);
  // No ORF selected yet: the terminal's note (line 2 names the sidebar's ORFs entry, the bridge's own text), no run.
  const note = main.getByTestId("protein-no-orf");
  await expect(note).toContainText("NOTE");
  await expect(note).toContainText(FIXTURE.no_orf_message.replace(/\n/g, " "));
  await expect(note).toContainText("Please run ORFs first and select an ORF.");
  await expect(page.getByRole("link", { name: "ORFs" })).toBeVisible();
  await selectOrf1(page);
  await openProtein(page);

  await expect(main.getByTestId("protein-source")).toHaveText("Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)", { timeout: 120_000 });
  await expect(main.getByRole("tab")).toHaveText([
    "Protein Overview", "Translation & Sequence", "Amino Acid Composition", "Physicochemical & Structural Properties",
    "Complete Protein Report",
  ]);
  await expect(kpi(main, "Protein length")).toHaveText(`${ORF.length} aa`);
  await expect(kpi(main, "Molecular weight")).toHaveText(`${fixed(ORF.molecular_weight.min, 0)} Da`);
  await expect(kpi(main, "Theoretical pI")).toHaveText(fixed(ORF.pI, 2));
  // The browser's engine computed exactly the native values.
  const data = await page.evaluate(() => (window as any).__session.results.protein.data);
  expect([data.length, data.molecular_weight, data.pI, data.gravy, data.instability_index]).toEqual(
    [ORF.length, ORF.molecular_weight, ORF.pI, ORF.gravy, ORF.instability_index]);
  const panel = main.getByRole("tabpanel");
  await expect(panel).toContainText("ORF-001");
  await expect(panel).toContainText("Molecular weight: the average mass of the chain.");

  await main.getByRole("tab", { name: "Translation & Sequence" }).click();
  await expect(panel.locator('[data-line="0"] .bases')).toHaveText(ORF.protein.first.slice(0, 60));
  await expect(panel.locator('[data-line="4"] .rng')).toHaveText("241–286");
  const codons = ORF.translation.codon_records.total;
  await expect(panel.getByText(`${Math.min(codons, 500)} of ${codons} shown`)).toBeVisible();

  await page.getByTestId("selected-orf-bar").getByRole("button", { name: "Clear" }).click();
  await expect(main.getByTestId("protein-no-orf")).toContainText("Protein Analysis will not use the full DNA sequence as a fallback.");
  await expect(main.getByTestId("protein-source")).toHaveCount(0);
});

test("a pasted protein FASTA opens Protein with no error", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/app?test=1");
  await page.getByRole("textbox", { name: "Paste a sequence" }).fill(`>bla\n${RECORD.protein.first}\n`);
  await page.getByRole("button", { name: "Load pasted sequence" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Protein", level: 1 })).toBeVisible({ timeout: 90_000 });
  await expect(main.getByTestId("protein-source")).toHaveText("Analyzed: Protein record (bla)", { timeout: 120_000 });
  await expect(kpi(main, "Protein length")).toHaveText(`${RECORD.length} aa`);
  await expect(kpi(main, "Molecular weight")).toHaveText(`${fixed(RECORD.molecular_weight.min, 0)} Da`);
  await expect(kpi(main, "Theoretical pI")).toHaveText(fixed(RECORD.pI, 2));
  await expect(page.getByRole("alert")).toHaveCount(0);
  await main.getByRole("tab", { name: "Translation & Sequence" }).click();
  await expect(main.getByRole("tabpanel")).toContainText("Translation context: Not supplied.");
});

test("the Protein screen has no serious or critical axe violations (every tab and the note)", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const main = await openProtein(page);
  const scan = async () =>
    (await new AxeBuilder({ page }).analyze()).violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
  await expect(main.getByTestId("protein-no-orf")).toBeVisible();
  expect(await scan()).toEqual([]);
  await selectOrf1(page);
  await openProtein(page);
  await expect(main.getByTestId("protein-source")).toBeVisible({ timeout: 120_000 });
  expect(await scan()).toEqual([]);
  for (const name of ["Translation & Sequence", "Amino Acid Composition", "Physicochemical & Structural Properties", "Complete Protein Report"]) {
    await main.getByRole("tab", { name }).click();
    await expect(main.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    await expect(main.getByRole("tabpanel")).toBeVisible();
    expect(await scan()).toEqual([]);
  }
});
