// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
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

test("a project file that is still being read when the start page is left asks nothing later", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save project" }).click();
  const project = await (await download).path();
  // Reading a project starts with the engine's version; holding that answer keeps the file "being read".
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/app/engine/manifest.json", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Load sequence" }).click();
  const chooser = page.waitForEvent("filechooser");
  const asked = page.waitForRequest("**/app/engine/manifest.json");
  await page.getByRole("button", { name: "Open project" }).click();
  await (await chooser).setFiles({ name: "t.synapse.json", mimeType: "application/json", buffer: readFileSync(project) });
  await asked;
  await page.getByRole("button", { name: /Back to/ }).click();
  const answered = page.waitForResponse("**/app/engine/manifest.json");
  release();
  await answered;
  await page.waitForTimeout(1500); // the file is read and checked
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(page.getByRole("button", { name: "pUC19 plasmid (example)" })).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("loading another file drops an open project question and a project file that is still being read", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save project" }).click();
  const project = readFileSync(await (await download).path());
  const openStart = () => page.getByRole("button", { name: "Load sequence" }).click();
  const choose = async () => {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Open project" }).click();
    await (await chooser).setFiles({ name: "t.synapse.json", mimeType: "application/json", buffer: project });
  };
  const records = page.getByRole("combobox", { name: "Record" }).locator("option");
  const noQuestion = async () => {
    await openStart();
    await expect(page.getByRole("button", { name: "Open project" })).toBeEnabled();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  };

  // The question is open and unanswered.
  await openStart();
  await choose();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Test gene with variants (example)" }).click();
  await expect(records).toHaveCount(15);
  await noQuestion();

  // The file is still being read.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/app/engine/manifest.json", async (route) => {
    await held;
    await route.continue();
  });
  const asked = page.waitForRequest("**/app/engine/manifest.json");
  await choose();
  await asked;
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(records).toHaveCount(16);
  const answered = page.waitForResponse("**/app/engine/manifest.json");
  release();
  await answered;
  await page.waitForTimeout(1500); // the file is read and checked
  await noQuestion();
});
