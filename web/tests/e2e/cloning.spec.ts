// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { nativeCloning, renderedMenuPair } from "./native";

// The expected values are the engine's, computed natively from the same FASTA (tests/e2e/native.ts): the terminal's
// rendered-menu vector and insert (EcoRI and BamHI sites) plus a protein record that the pickers must refuse.
const PROTEIN = "MKTAYIAKQRQISFVKSHFSRQLEERLGLIEVQAPILSRVGDGTQDNLSGAEKAVQVKVKALPDAQFEVV";
const fmt = (n: number) => n.toLocaleString("en-US");

const tempDirs: string[] = [];
test.afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function pairFasta() {
  const { vector, insert } = renderedMenuPair();
  const dir = mkdtempSync(join(tmpdir(), "synapse-cloning-"));
  tempDirs.push(dir);
  const path = join(dir, "pair.fasta");
  // The native engine reads the vector and the insert; the page also gets a protein record.
  writeFileSync(path, `>vec\n${vector}\n>ins\n${insert}\n`);
  return { path, text: `>vec\n${vector}\n>ins\n${insert}\n>prot\n${PROTEIN}\n` };
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

async function openCloning(page: Page, text: string) {
  await page.goto("/app?test=1");
  await page.locator('input[type="file"]').setInputFiles({ name: "pair.fasta", mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(page.locator("main").getByTestId("kpi-cards")).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "Restriction & cloning" }).click();
  const main = page.locator("main");
  await main.getByRole("tab", { name: "Cloning Analysis" }).click();
  return { main, form: main.getByRole("form", { name: "Cloning settings" }) };
}

test("the best strategy and the top strategies equal the engine's, with ends, scores and the limitation line", async ({ page }) => {
  test.setTimeout(240_000);
  const { path, text } = pairFasta();
  const native = nativeCloning(path, { enzyme: "EcoRI", two: ["EcoRI", "BamHI", "EcoRI", "BamHI"] });
  const { main, form } = await openCloning(page, text);

  // Any loaded record can be the vector or the insert; a protein record is shown disabled with the reason.
  const vector = form.getByLabel("Vector", { exact: true });
  const insert = form.getByLabel("Insert", { exact: true });
  await expect(vector.locator("option")).toHaveCount(3);
  const protein = insert.locator("option", { hasText: "prot" });
  await expect(protein).toBeDisabled();
  await expect(protein).toContainText("restriction enzymes cut DNA");
  await expect(vector).toHaveValue("0");
  await expect(insert).toHaveValue("1");
  // Nothing runs until the user asks.
  expect(await page.evaluate(() => (window as any).__session.results.cloning)).toBeUndefined();
  await axe(page);

  await form.getByRole("button", { name: "Find best strategy" }).click();
  const best = main.getByTestId("best-strategy");
  await expect(best).toBeVisible({ timeout: 120_000 });
  const [vl, vr, il, ir] = native.planner.best;
  await expect(best.getByTestId("strategy-enzymes")).toHaveText(`Vector ${vl} + ${vr} · Insert ${il} + ${ir}`);
  const top = native.planner.ranked[0];
  await expect(best.getByTestId("strategy-score")).toHaveText(`${top.score}/${top.maximum} ${top.category}`);
  await expect(main.getByTestId("cloning-limitation")).toHaveText(native.planner.limitations[0]);
  // The ends of both junctions, from the engine's cloning output (design 7.4).
  const ends = best.getByRole("table", { name: "Junction ends" });
  await expect(ends.locator("tbody tr")).toHaveCount(2);
  await expect(ends.locator("tbody tr").nth(0)).toContainText(top.left_status);
  await expect(ends.locator("tbody tr").nth(1)).toContainText(top.right_status);
  const stored = await page.evaluate(() => (window as any).__session.results.cloning.data);
  expect(stored.best.junctions.left.mechanism).toBeTruthy();
  await expect(ends.locator("tbody tr").nth(0)).toContainText(stored.best.junctions.left.mechanism);
  await expect(main.getByText(`Strategies evaluated: ${fmt(native.planner.evaluated)}`)).toBeVisible();
  await axe(page);

  // Show top strategies: the engine's default of five, ranked as the engine ranks them.
  await form.getByRole("button", { name: "Show top strategies" }).click();
  const items = main.getByTestId("strategy-list").getByRole("listitem");
  await expect(items).toHaveCount(native.planner.ranked.length, { timeout: 120_000 });
  for (const [i, s] of native.planner.ranked.entries()) {
    const [a, b, c, d] = s.enzymes;
    await expect(items.nth(i).getByTestId("strategy-enzymes")).toHaveText(`Vector ${a} + ${b} · Insert ${c} + ${d}`);
    await expect(items.nth(i).getByTestId("strategy-score")).toHaveText(`${s.score}/${s.maximum} ${s.category}`);
  }
  await axe(page);
});

test("Select enzyme and the Two-Enzyme Strategy Analysis equal the engine; the store is current only for the exact records and settings", async ({ page }) => {
  test.setTimeout(240_000);
  const { path, text } = pairFasta();
  const native = nativeCloning(path, { enzyme: "EcoRI", two: ["EcoRI", "BamHI", "EcoRI", "BamHI"] });
  const { main, form } = await openCloning(page, text);

  await form.getByRole("radio", { name: "Single-Enzyme Analysis" }).check();
  await form.getByLabel("Enzyme", { exact: true }).fill("EcoRI");
  await form.getByRole("button", { name: "Select enzyme" }).click();
  const junction = main.getByTestId("cloning-junction");
  await expect(junction).toBeVisible({ timeout: 120_000 });
  await expect(junction).toContainText(native.single.status);
  await expect(junction).toContainText(native.single.mechanism);
  await expect(junction).toContainText(`${native.single.vector_end} → ${native.single.insert_end}`);
  await expect(main.getByTestId("strategy-score")).toHaveText(`${native.single.score}/${native.single.maximum} ${native.single.category}`);
  await expect(main.getByTestId("cloning-limitation")).toHaveText(native.planner.limitations[0]);
  await axe(page);

  await form.getByRole("radio", { name: "Two-Enzyme Strategy Analysis" }).check();
  await form.getByLabel("Vector left enzyme").fill("EcoRI");
  await form.getByLabel("Vector right enzyme").fill("BamHI");
  await form.getByLabel("Insert left enzyme").fill("EcoRI");
  await form.getByLabel("Insert right enzyme").fill("EcoRI");
  await form.getByRole("button", { name: "Run analysis" }).click();
  await expect(form.getByText("The two enzymes must be different.")).toBeVisible();
  await form.getByLabel("Insert right enzyme").fill("BamHI");
  await form.getByRole("button", { name: "Run analysis" }).click();
  await expect(main.getByTestId("strategy-score")).toHaveText(
    `${native.evaluation.score}/${native.evaluation.maximum} ${native.evaluation.category}`, { timeout: 120_000 });
  const table = main.getByRole("table", { name: "Junction ends" });
  await expect(table.locator("tbody tr").nth(0)).toContainText(native.evaluation.left_status);
  await expect(table.locator("tbody tr").nth(0)).toContainText(native.evaluation.left_mechanism);
  await axe(page);

  // Another vector is another question: the result on show names the records it ran with, and the form says so.
  await form.getByLabel("Vector", { exact: true }).selectOption("1");
  await form.getByLabel("Insert", { exact: true }).selectOption("0");
  await expect(form.getByText("Settings changed since the last run. Run again to apply them.")).toBeVisible();
  await expect(main.getByTestId("cloning-source")).toContainText("Vector: vec");
  expect(await page.evaluate(() => (window as any).__session.hasCurrent("cloning_evaluation", {
    vector_index: 1, insert_index: 0, vector_left: "EcoRI", vector_right: "BamHI", insert_left: "EcoRI", insert_right: "BamHI",
  }))).toBe(false);
  expect(await page.evaluate(() => (window as any).__session.hasCurrent("cloning_evaluation", {
    vector_index: 0, insert_index: 1, vector_left: "EcoRI", vector_right: "BamHI", insert_left: "EcoRI", insert_right: "BamHI",
  }))).toBe(true);
});
