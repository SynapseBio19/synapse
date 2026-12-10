// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

// Modules that need no loaded sequence open without one; the others say that they need one and offer the loading.
const VCF = fileURLToPath(new URL("../../../analyses/test_variants.vcf", import.meta.url));

test.beforeEach(async ({ page }) => {
  await page.goto("/app?test=1");
  await expect(page.getByText("Engine ready")).toBeVisible({ timeout: 120_000 });
});

test("a module that needs a sequence says so and offers the loading; an example opens that module", async ({ page }) => {
  const main = page.locator("main");
  await page.getByRole("link", { name: "ORFs" }).click();
  await expect(main.getByRole("heading", { level: 1, name: "ORFs" })).toBeVisible();
  await expect(main.getByText("ORFs needs a sequence. Load a FASTA or GenBank file, paste a sequence or open an example below.")).toBeVisible();
  await main.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(main.getByText("ORFs needs a sequence.", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "ORFs" })).toHaveAttribute("aria-current", "page");
});

test("Literature opens without a sequence and its form is usable", async ({ page }) => {
  const main = page.locator("main");
  await page.getByRole("link", { name: "Literature" }).click();
  await expect(main.getByRole("heading", { level: 1, name: "Literature search" })).toBeVisible();
  await expect(main.getByText("needs a sequence", { exact: false })).toHaveCount(0);
  const query = main.getByLabel("Search query");
  await query.fill("pUC19 cloning vector");
  await expect(query).toHaveValue("pUC19 cloning vector");
});

test("BLAST opens without a sequence: the search tab says it needs one, the resume tab works", async ({ page }) => {
  const main = page.locator("main");
  await page.getByRole("link", { name: "BLAST (NCBI)" }).click();
  await expect(main.getByText(
    "A new BLAST search needs a query sequence. Load one with “Load sequence”. Resume Search by Request ID, the supported programs and the self-test work without one.",
  )).toBeVisible();
  await main.getByRole("tab", { name: "Resume Search by Request ID" }).click();
  await expect(main.getByLabel("Request ID (RID)")).toBeEditable();
});

test("Primer design opens without a sequence: Single Primer Analysis runs", async ({ page }) => {
  const main = page.locator("main");
  await page.getByRole("link", { name: "Primer design" }).click();
  await expect(main.getByText("Primer design needs a sequence. Load one with “Load sequence”. Single Primer Analysis works without one.")).toBeVisible();
  await main.getByRole("tab", { name: "Single Primer Analysis" }).click();
  const single = main.getByRole("form", { name: "Single primer settings" });
  await single.getByLabel("Primer sequence").fill("GTAAAACGACGGCCAGT");
  await single.getByRole("button", { name: "Analyze primer" }).click();
  await expect(main.getByTestId("single-result")).toBeVisible({ timeout: 60_000 });
});

test("Mutation & variants opens without a sequence: mutation analysis says it needs two, a VCF loads", async ({ page }) => {
  const main = page.locator("main");
  await page.getByRole("link", { name: "Mutation & variants" }).click();
  await expect(main.getByText(
    "Mutation analysis compares two loaded sequences. Load them with “Load sequence”. Variant Analysis works with a VCF file alone.",
  )).toBeVisible();
  await main.getByRole("button", { name: "Variant Analysis" }).click();
  await main.getByLabel("VCF file").setInputFiles(VCF);
  await main.getByRole("button", { name: "Load VCF" }).click();
  await expect(main.getByText("No variants loaded.")).toHaveCount(0);
  await expect(main.getByRole("tab")).toHaveCount(12);

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
});
