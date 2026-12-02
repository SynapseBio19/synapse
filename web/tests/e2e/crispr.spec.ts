// SPDX-License-Identifier: AGPL-3.0-or-later
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { nativeCrispr } from "./native";

// Expected values come from the engine: `nativeCrispr` runs the repository's `api.design_crispr_guides` natively for
// pUC19 (whole record and the first ORF) and the page's session holds what the browser's engine computed.
const PUC19 = fileURLToPath(new URL("../../../data/examples/pUC19.fasta", import.meta.url));
const en = (n: number) => n.toLocaleString("en-US");
const LIMITED =
  "Limited: CRISPR guide design here has no CFD score and no genome-wide off-target search; the off-target search covers only this sequence. Validate guides experimentally.";

async function openPuc19(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
}

async function openCrispr(page: Page) {
  await page.getByRole("link", { name: /CRISPR/ }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "CRISPR guide design", level: 1 })).toBeVisible();
  const form = main.getByRole("form", { name: "CRISPR target discovery settings" });
  await expect(form.getByLabel("CRISPR system")).toBeEnabled();
  return { main, form };
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

function cellsOf(row: Locator) {
  return row.getByRole("cell").allTextContents();
}

test("pUC19, SpCas9: the first candidates' guides and 1-based positions equal the engine's; the banner stands above the table", async ({ page }) => {
  test.setTimeout(240_000);
  const native = nativeCrispr(PUC19, "SpCas9").whole;
  await openPuc19(page);
  const { main, form } = await openCrispr(page);
  await expect(main.getByTestId("limited-banner")).toHaveText(LIMITED);
  await expect(main.getByRole("tab")).toHaveText(["Target Discovery", "Guide Analysis & Ranking"]);
  await expect(form.getByLabel("CRISPR system").locator("option")).toHaveText(["SpCas9", "SpCas9-NG", "SaCas9", "Cas12a"]);
  // Nothing runs until the user asks.
  expect(await page.evaluate(() => (window as any).__session.results.crispr)).toBeUndefined();
  await expect(main.getByRole("heading", { name: "In the terminal version" })).toBeVisible();
  await axe(page);

  await form.getByRole("button", { name: "Run target discovery" }).click();
  await expect(main.getByText(`Found ${en(native.total)} candidate(s).`)).toBeVisible({ timeout: 120_000 });
  await main.getByRole("button", { name: "Show ranked guides" }).click();
  const table = main.getByRole("table", { name: "Ranked guide candidates" });
  await expect(table).toBeVisible();
  // The browser's engine computed the native candidates.
  const session = await page.evaluate(() => (window as any).__session.results.crispr.data.candidates);
  expect(session.total).toBe(native.total);
  expect(session.first.slice(0, native.first.length).map((c: any) => [c.guide, c.guide_start, c.guide_end])).toEqual(
    native.first.map((c: any) => [c.guide, c.start, c.end]));
  const rows = table.locator("tbody tr");
  for (let i = 0; i < native.first.length; i++) {
    const c = native.first[i];
    expect(await cellsOf(rows.nth(i))).toEqual([
      String(i + 1), c.id, c.guide, c.pam, c.strand, `${en(c.start)}–${en(c.end)}`, `${en(c.pam_start)}–${en(c.pam_end)}`,
      c.cut === c.cut_other ? en(c.cut) : `${en(c.cut)} / ${en(c.cut_other)}`, `${c.gc}%`, c.score, c.flags,
    ]);
  }
  await expect(main.getByText(`${en(native.total)} of ${en(native.total)} shown`)).toBeVisible();
  // The banner is above the table, and the engine's limitation is in Method & limits.
  const banner = await main.getByTestId("limited-banner").boundingBox();
  const tableBox = await table.boundingBox();
  expect(banner!.y).toBeLessThan(tableBox!.y);
  for (const text of native.limitations) await expect(main.getByText(text)).toBeVisible();
  // No score the engine does not return.
  await expect(table.getByRole("columnheader", { name: /CFD/i })).toHaveCount(0);
  await axe(page);
});

test("the selected ORF restricts the design to its region, as the engine does", async ({ page }) => {
  test.setTimeout(240_000);
  const native = nativeCrispr(PUC19, "SpCas9").orf;
  await openPuc19(page);
  const main = page.locator("main");
  await page.getByRole("link", { name: "ORFs" }).click();
  const orfForm = main.getByRole("form", { name: "Search settings" });
  await orfForm.getByLabel("Genetic code").selectOption("11");
  await orfForm.getByRole("button", { name: "Find ORFs" }).click();
  const orfRows = main.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr");
  await expect(orfRows).toHaveCount(17, { timeout: 60_000 });
  await orfRows.first().getByRole("button", { name: "Select" }).click();
  await expect(page.getByTestId("selected-orf-bar")).toContainText("1,626–2,486");

  const { form } = await openCrispr(page);
  await form.getByLabel("Region").selectOption("orf");
  await form.getByRole("button", { name: "Run target discovery" }).click();
  await expect(main.getByText(`Found ${en(native.total)} candidate(s).`)).toBeVisible({ timeout: 120_000 });
  expect(native.feature_type).toBe("ORF");
  await expect(main.locator(".kpi", { hasText: "Target region" }).locator(".v")).toHaveText(`${en(native.region[0])}–${en(native.region[1])}`);
  await main.getByRole("button", { name: "Show ranked guides" }).click();
  const first = native.first[0];
  const cells = await cellsOf(main.getByRole("table", { name: "Ranked guide candidates" }).locator("tbody tr").first());
  expect(cells.slice(0, 6)).toEqual(["1", first.id, first.guide, first.pam, first.strand, `${en(first.start)}–${en(first.end)}`]);
  expect(await page.evaluate(() => (window as any).__session.results.crispr.parameters)).toEqual({ system: "SpCas9", orf_restricted: true });
  // Clearing the ORF makes the result stale: the page does not show it for another region.
  await page.getByTestId("selected-orf-bar").getByRole("button").click();
  await expect(main.getByRole("button", { name: "Show ranked guides" })).toHaveCount(0);
  await axe(page);
});
