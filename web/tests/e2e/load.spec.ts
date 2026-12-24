// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { join } from "node:path";

const dnaFasta = join(process.cwd(), "..", "data", "examples", "dna.fasta");

test("start page shows the privacy line and the recent-projects hook", async ({ page }) => {
  await page.goto("/app");
  await expect(
    page.getByText(
      "Your sequences stay in this browser unless you send one to BLAST. Loading, saving and the analyses send none of your data to any server; a literature search sends your search text.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByTestId("recent-projects")).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveAttribute(
    "accept",
    ".fasta,.fa,.fna,.gb,.gbk,.txt",
  );
});

test("the pUC19 example loads and the top bar shows length and topology", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("circular", { exact: true }).first()).toBeVisible();
  // The app opens Sequence overview after the first load.
  await expect(page.getByRole("link", { name: "Sequence overview" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Sequence overview" })).toBeVisible();
});

test("dropping dna.fasta gives 14 records in the switcher, each with its type", async ({ page }) => {
  await page.goto("/app");
  await page.locator('input[type="file"]').setInputFiles(dnaFasta);
  const switcher = page.getByRole("combobox", { name: "Record" });
  await expect(switcher.locator("option")).toHaveCount(14, { timeout: 60_000 });
  await expect(switcher.locator("option").first()).toHaveText(/TEST_8_.* · [\d,]+ bp · (linear|circular) · DNA/);
});

test("a start page opened again during a running load stays open", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "Test gene with variants (example)" }).click();
  // "Load sequence" right away, while the example is still loading (engine boot, load, overview).
  await page.getByRole("button", { name: "Load sequence" }).click();
  expect(await page.evaluate(() => (window as unknown as { __session: { loading: boolean } }).__session.loading)).toBe(true);
  const switcher = page.getByRole("combobox", { name: "Record" });
  await expect(switcher.locator("option")).toHaveCount(14, { timeout: 60_000 });
  await page.waitForFunction(
    () => (window as unknown as { __session: { loading: boolean } }).__session.loading === false,
    undefined,
    { timeout: 60_000 },
  );
  await expect(page.getByRole("button", { name: "pUC19 plasmid (example)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "pUC19 plasmid (example)" })).toBeEnabled();
});

test("the example buttons, a second file and switching records work", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app");
  await page.getByRole("button", { name: "Test gene with variants (example)" }).click();
  const switcher = page.getByRole("combobox", { name: "Record" });
  await expect(switcher.locator("option")).toHaveCount(14, { timeout: 60_000 });
  await page.getByRole("button", { name: "Load sequence" }).click();
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(switcher.locator("option")).toHaveCount(15, { timeout: 60_000 });
  await switcher.selectOption({ index: 14 });
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("circular", { exact: true }).first()).toBeVisible();
});

test("the loaded app has no serious or critical axe violations", async ({ page }) => {
  await page.goto("/app");
  const scan = async () => {
    const results = await new AxeBuilder({ page }).analyze();
    return results.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
  };
  await expect(page.getByRole("heading", { name: "Load a sequence" })).toBeVisible();
  expect(await scan()).toEqual([]);
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  expect(await scan()).toEqual([]);
});
