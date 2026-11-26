// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { join } from "node:path";

const dnaFasta = join(process.cwd(), "..", "data", "examples", "dna.fasta");

test("start page shows the privacy line and the recent-projects hook", async ({ page }) => {
  await page.goto("/app");
  await expect(
    page.getByText(
      "Your sequences stay in this browser. Nothing is uploaded unless you start a BLAST or literature search.",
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
  await expect(page.getByText("2,686 bp", { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("circular", { exact: true })).toBeVisible();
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

test("the example buttons, a second file and switching records work", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Test gene with variants (example)" }).click();
  const switcher = page.getByRole("combobox", { name: "Record" });
  await expect(switcher.locator("option")).toHaveCount(14, { timeout: 60_000 });
  await page.getByRole("button", { name: "Load sequence" }).click();
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(switcher.locator("option")).toHaveCount(15, { timeout: 60_000 });
  await switcher.selectOption({ index: 14 });
  await expect(page.getByText("2,686 bp", { exact: true })).toBeVisible();
  await expect(page.getByText("circular", { exact: true })).toBeVisible();
});

test("a protein record shows its type", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("textbox", { name: "Paste a sequence" }).fill(">prot\nMKTAYIAKQRQISFVKSHFSRQLEERLGLIEVQAPILSRVGDGTQDNLSGAEKAVQVKVKALPDAQFEVV\n");
  await page.getByRole("button", { name: "Load pasted sequence" }).click();
  const option = page.getByRole("combobox", { name: "Record" }).locator("option");
  await expect(option).toHaveText("prot · 70 bp · linear · PROTEIN", { timeout: 60_000 });
  // The overview needs DNA or RNA: the engine's own message appears as an ERROR.
  await expect(page.getByRole("alert")).toContainText(/ERROR\s+.*DNA or RNA/);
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
  await expect(page.getByText("2,686 bp", { exact: true })).toBeVisible({ timeout: 60_000 });
  expect(await scan()).toEqual([]);
});
