// SPDX-License-Identifier: AGPL-3.0-or-later
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ratioText } from "../../src/app/modules/mutation/mutationFormat";
import { nativeMutation } from "./native";

// The expected values are the engine's, computed natively from the same FASTA (tests/e2e/native.ts): data/examples/dna.fasta,
// record 1 (the reference) against record 3 (a missense SNP).
const DNA_FASTA = fileURLToPath(new URL("../../../data/examples/dna.fasta", import.meta.url));

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

async function openMutation(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "Test gene with variants (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards")).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "Mutation & variants" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Mutation & variants", level: 1 })).toBeVisible();
  return { main, form: main.getByRole("form", { name: "Mutation settings" }) };
}

async function compareWithRecord3(page: Page) {
  const opened = await openMutation(page);
  await expect(opened.form.getByLabel("Reference")).toHaveValue("0");
  await opened.form.getByLabel("Variant").selectOption("2");
  await opened.form.getByRole("button", { name: "Compare sequences" }).click();
  await expect(opened.main.getByRole("table", { name: "Mutations" })).toBeVisible({ timeout: 120_000 });
  return opened;
}

test("record 1 against record 3: the mutation table, HGVS text and cards equal the engine's", async ({ page }) => {
  test.setTimeout(240_000);
  const native = nativeMutation(DNA_FASTA, 2);
  const { main } = await compareWithRecord3(page);

  const cards = main.locator(".kpis .kpi");
  await expect(cards.filter({ hasText: "Total mutations" }).locator(".v")).toHaveText(String(native.total));
  await expect(cards.filter({ hasText: "Alignment identity" }).locator(".v")).toHaveText(`${native.identity.toFixed(2)} %`);
  await expect(cards.filter({ hasText: "Sequence similarity" }).locator(".v")).toHaveText(`${native.similarity.toFixed(2)} %`);

  const rows = main.getByRole("table", { name: "Mutations" }).locator("tbody tr");
  await expect(rows).toHaveCount(native.mutations.length);
  for (const [i, m] of native.mutations.entries()) {
    const cells = rows.nth(i).locator("td");
    await expect(cells.nth(0)).toHaveText(String(m.id));
    await expect(cells.nth(1)).toHaveText(m.type);
    await expect(cells.nth(2)).toHaveText(m.position.toLocaleString("en-US"));
    // The HGVS texts come from the engine's report; the page shows them as written, the protein one in parentheses.
    await expect(cells.nth(3)).toHaveText(m.c);
    await expect(cells.nth(4)).toHaveText(m.effect || "-");
    await expect(cells.nth(5)).toHaveText(m.p ?? "-");
    if (m.p) expect(m.p).toMatch(/^p\.\(.+\)$/);
  }
  await expect(main.getByRole("region", { name: "Global alignment, scrollable" })).toContainText(native.aligned_variant.slice(0, 60));
  await axe(page);
});

test("the Coding tab shows the engine's missense count, proteins and frame warning; the statistics tab its 16 fields", async ({ page }) => {
  test.setTimeout(240_000);
  const native = nativeMutation(DNA_FASTA, 2);
  const { main } = await compareWithRecord3(page);

  await main.getByRole("tab", { name: "Mutation Statistics" }).click();
  await expect(main.locator("#panel-statistics dt")).toHaveCount(16);
  await expect(main.locator("#panel-statistics dt", { hasText: /^Ti\/Tv ratio$/ }).locator("+ dd")).toHaveText(ratioText(native.ratio));

  await main.getByRole("tab", { name: "Coding Consequence Analysis" }).click();
  await main.getByRole("button", { name: "Run coding analysis" }).click();
  const panel = main.locator("#panel-coding");
  const value = (label: string) => panel.locator("dt", { hasText: new RegExp(`^${label}$`) }).locator("+ dd");
  await expect(value("Missense")).toHaveText(String(native.coding.missense), { timeout: 120_000 });
  await expect(value("Nonsense")).toHaveText(String(native.coding.nonsense));
  await expect(value("Reference protein")).toHaveText(native.coding.reference_protein);
  await expect(value("Frameshift")).toHaveText("NO");
  for (const warning of native.coding.frame_warnings) await expect(panel).toContainText(`Coding frame assumption: ${warning}`);
  await axe(page);

  // The report carries the coding analysis once the coding run exists, with the alignment.
  await main.getByRole("tab", { name: "Mutation Report" }).click();
  const report = main.getByTestId("mutation-report-text");
  await expect(report).toContainText("CODING ANALYSIS");
  await expect(report).toContainText("GLOBAL ALIGNMENT");
  await axe(page);
});

test("Self-Test shows the engine's N/N line", async ({ page }) => {
  test.setTimeout(240_000);
  const native = nativeMutation(DNA_FASTA, 2);
  const { main } = await openMutation(page);
  await main.getByRole("tab", { name: "Self-Test" }).click();
  await main.getByRole("button", { name: "Run self-test" }).click();
  await expect(main.getByText(`${native.self_test.passed}/${native.self_test.total} tests passed.`)).toBeVisible({ timeout: 120_000 });
  await expect(main.getByTestId("self-test").getByRole("listitem")).toHaveCount(native.self_test.total);
  await axe(page);
});

test("a record of undetermined type: the engine's ERROR stays and the page points to Declare the type", async ({ page }) => {
  test.setTimeout(240_000);
  const { main, form } = await openMutation(page);
  // A record of the example carries an IUPAC R that is also an amino-acid letter: its type is undetermined.
  const variant = form.getByLabel("Variant");
  const ambiguous = variant.locator("option", { hasText: "TEST_8_AMBIGUOUS" });
  await expect(ambiguous).toBeEnabled();
  await variant.selectOption({ label: (await ambiguous.textContent())! });
  await form.getByRole("button", { name: "Compare sequences" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "declare the sequence type" })).toBeVisible({ timeout: 60_000 });
  await expect(main.getByTestId("declare-hint")).toContainText("Declare the type");
  await axe(page);
});

test("Variant Analysis shows the variant menu, no placeholder", async ({ page }) => {
  test.setTimeout(240_000);
  const { main } = await openMutation(page);
  await main.getByRole("button", { name: "Variant Analysis" }).click();
  await expect(main.getByRole("tab", { name: "Load VCF" })).toBeVisible();
  await expect(main.getByText("Available in a coming version of the web app")).toHaveCount(0);
});
