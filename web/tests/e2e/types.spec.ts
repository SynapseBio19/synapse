// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "@playwright/test";

const DNA = "ATGAAACGTGCTGACTTTGGTGACGCTTACCGTGCCAAAGGTCCTGAACTGCTGACCGTTGACGAACTGAAAGCTGGTGCTTACCGTGACCTGATCGCCGAA";
const PROTEIN = "MKTAYIAKQRQISFVKSHFSRQLEERLGLIEVQAPILSRVGDGTQDNLSGAEKAVQVKVKALPDAQFEVV";

test("a mixed DNA/protein file labels each type; a protein record opens without an error", async ({ page }) => {
  await page.goto("/app?test=1");
  await page.locator('input[type="file"]').setInputFiles({
    name: "mixed.fasta",
    mimeType: "text/plain",
    buffer: Buffer.from(`>dna1\n${DNA}\n>prot1\n${PROTEIN}\n>bad1\nACGT123!\n`),
  });
  const options = page.getByRole("combobox", { name: "Record" }).locator("option");
  await expect(options).toHaveCount(3, { timeout: 60_000 });
  await expect(options.nth(0)).toHaveText(`dna1 · ${DNA.length} bp · linear · DNA`);
  await expect(options.nth(1)).toHaveText(`prot1 · ${PROTEIN.length} aa · linear · PROTEIN`);
  await expect(options.nth(2)).toHaveText("bad1 · 8 bp · linear · invalid symbols");

  const switcher = page.getByRole("combobox", { name: "Record" });
  await switcher.selectOption({ index: 1 });
  await expect(page.getByRole("alert")).toHaveCount(0);

  // An ORF search on a protein record is rejected by the engine; the app shows its text.
  await page.evaluate(() => (window as any).__session.run("orfs", {}));
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("ERROR");
  await expect(alert).toContainText("DNA or RNA");
  // The session stays usable.
  await switcher.selectOption({ index: 0 });
  // The length shows in the record header and again in the KPI card of the overview: look at the card only.
  await expect(page.getByTestId("kpi-cards").getByText(`${DNA.length} bp`, { exact: true })).toBeVisible();
});

test("an invalid record shows the terminal's error on every selection", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("textbox", { name: "Paste a sequence" }).fill(`>ok\n${DNA}\n>bad1\nACGT123!\n`);
  await page.getByRole("button", { name: "Load pasted sequence" }).click();
  const switcher = page.getByRole("combobox", { name: "Record" });
  await expect(switcher.locator("option")).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await switcher.selectOption({ index: 1 });
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("Invalid character '1' at position 5");
  await switcher.selectOption({ index: 0 });
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("an AMBIGUOUS record gets a NOTE and a Declare-the-type control", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("button", { name: "Test gene with variants (example)" }).click();
  const switcher = page.getByRole("combobox", { name: "Record" });
  await expect(switcher.locator("option")).toHaveCount(14, { timeout: 60_000 });
  const ambiguous = switcher.locator("option", { hasText: "TEST_8_AMBIGUOUS" });
  await expect(ambiguous).toHaveText(/type not determined/);
  await switcher.selectOption({ label: (await ambiguous.textContent()) ?? "" });
  await expect(page.getByRole("status").filter({ hasText: "cannot be determined from its letters" })).toContainText("NOTE");
  await expect(page.getByRole("group", { name: "Declare the type" })).toBeVisible();
  await page.getByRole("button", { name: "DNA", exact: true }).click();
  await expect(page.getByRole("group", { name: "Declare the type" })).toHaveCount(0);
  await expect(ambiguous).toHaveText(/ · DNA$/);
});

test("pasted header-less, lower-case, spaced, numbered text becomes pasted-sequence with the engine's length", async ({ page }) => {
  await page.goto("/app?test=1");
  const text = "1 atgaaacgtg ctgactttgg\n21 tgacgcttac cgtgccaaag\n";
  await page.getByRole("textbox", { name: "Paste a sequence" }).fill(text);
  await page.getByRole("button", { name: "Load pasted sequence" }).click();
  const option = page.getByRole("combobox", { name: "Record" }).locator("option");
  await expect(option).toHaveCount(1, { timeout: 60_000 });
  const listed = await page.evaluate(async () => (await (window as any).__engine.call("list_records")).records[0]);
  expect(listed.identifier).toBe("pasted-sequence");
  await expect(option).toHaveText(new RegExp(`^pasted-sequence · ${listed.length} bp · linear · `));
  await expect(page.getByText(`${listed.length} bp`, { exact: true })).toBeVisible();
});
