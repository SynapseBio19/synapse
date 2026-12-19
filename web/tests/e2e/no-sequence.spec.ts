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

test("“Load sequence” can be left without loading: by the menu and by the back button", async ({ page }) => {
  const main = page.locator("main");
  const loadPage = main.getByRole("heading", { name: "Load a sequence" });
  await page.getByRole("link", { name: "Primer design" }).click();
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(loadPage).toBeVisible();
  // The menu opens another module, and the same one again.
  await page.getByRole("link", { name: "BLAST (NCBI)" }).click();
  await expect(main.getByRole("tab", { name: "Resume Search by Request ID" })).toBeVisible();
  await expect(loadPage).toHaveCount(0);
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(loadPage).toBeVisible();
  await page.getByRole("link", { name: "BLAST (NCBI)" }).click();
  await expect(main.getByRole("tab", { name: "Resume Search by Request ID" })).toBeVisible();
  // The back button returns to the module that was open.
  await page.getByRole("button", { name: "Load sequence" }).click();
  await main.getByRole("button", { name: "Back to BLAST (NCBI)" }).click();
  await expect(main.getByRole("tab", { name: "Resume Search by Request ID" })).toBeVisible();
  await expect(loadPage).toHaveCount(0);
  // Help shows the load page too, and the way back.
  await page.getByRole("link", { name: "Help" }).click();
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(loadPage).toBeVisible();
  await main.getByRole("button", { name: "Back to Help" }).click();
  await expect(loadPage).toHaveCount(0);
  // Without a sequence there is nothing to go back to from a module that needs one.
  await page.getByRole("link", { name: "ORFs" }).click();
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(loadPage).toBeVisible();
  await expect(main.getByRole("button", { name: /^Back to/ })).toHaveCount(0);
});

test("with a sequence loaded, “Load sequence” can be left for any module and the sequence stays", async ({ page }) => {
  const main = page.locator("main");
  const loadPage = main.getByRole("heading", { name: "Load a sequence" });
  await main.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(loadPage).toBeVisible();
  await main.getByRole("button", { name: "Back to Sequence overview" }).click();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Load sequence" }).click();
  await page.getByRole("link", { name: "ORFs" }).click();
  await expect(main.getByRole("heading", { level: 1, name: "ORFs" })).toBeVisible();
  await expect(loadPage).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Record" }).locator("option")).toHaveCount(1);
});
