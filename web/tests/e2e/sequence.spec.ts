// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const FASTA = readFileSync(new URL("../../../data/examples/pUC19.fasta", import.meta.url), "utf8");
const IDENTIFIER = FASTA.split(/\r?\n/)[0].slice(1).split(/\s/)[0];
const SEQUENCE = FASTA.split(/\r?\n/).slice(1).join("").replace(/\s/g, "");
const COMPLEMENT: Record<string, string> = { A: "T", T: "A", C: "G", G: "C" };

async function openSequenceTab(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  const main = page.locator("main");
  await expect(main.getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  await main.getByRole("tab", { name: "Sequence" }).click();
  await expect(main.getByTestId("sequence-viewer")).toBeVisible();
  return main;
}

async function findMotif(main: ReturnType<Page["locator"]>, pattern: string) {
  const motif = main.getByRole("form", { name: "Motif search" });
  await motif.getByLabel("Pattern").fill(pattern);
  await motif.getByRole("button", { name: "Find motif" }).click();
  return motif;
}

test("Overview and Sequence are the two tabs of the Sequence overview module", async ({ page }) => {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  const main = page.locator("main");
  await expect(main.getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  await expect(main.getByRole("tab")).toHaveText(["Overview", "Sequence"]);
  await expect(main.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
});

test("pUC19: first line, ruler, complement, motif search, selection, FASTA and primer target", async ({ page }) => {
  test.setTimeout(180_000);
  const main = await openSequenceTab(page);
  const viewer = main.getByTestId("sequence-viewer");
  const scroller = viewer.getByTestId("sequence-scroll");

  // Line 1 is the first 60 bases of the file, in groups of 10, with the ruler number 1.
  const line1 = viewer.locator('[data-line="0"]');
  await expect(line1.locator(".ruler")).toHaveText("1");
  await expect(line1.locator(".bases")).toHaveText(SEQUENCE.slice(0, 60));
  await expect(line1.locator(".grp")).toHaveCount(6);
  // Only the visible lines are in the document.
  expect(await viewer.locator("[data-line]").count()).toBeLessThan(45);

  // Scrolling to the end shows the ruler number 2,641 and the last 46 bases.
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(viewer.locator(".ruler", { hasText: /^2,641$/ })).toBeVisible();
  await expect(viewer.locator('[data-line="44"] .bases')).toHaveText(SEQUENCE.slice(2640));
  await scroller.evaluate((el) => (el.scrollTop = 0));

  // The complementary strand on demand.
  await expect(viewer.locator(".comp")).toHaveCount(0);
  await viewer.getByLabel("Show the complementary strand").check();
  await expect(viewer.locator('[data-line="0"] .comp')).toHaveText(
    SEQUENCE.slice(0, 60).split("").map((b) => COMPLEMENT[b] ?? "N").join(""),
  );
  await viewer.getByLabel("Show the complementary strand").uncheck();
  await expect(viewer.locator(".comp")).toHaveCount(0);

  // GAATTC reads the same on both strands: one hit per strand at 396–401. Plus strand only: one hit.
  const motif = await findMotif(main, "GAATTC");
  await expect(main.getByTestId("motif-count")).toHaveText("2 hits", { timeout: 60_000 });
  await motif.getByLabel("Search both strands").uncheck();
  await motif.getByRole("button", { name: "Find motif" }).click();
  await expect(main.getByTestId("motif-count")).toHaveText("1 hit", { timeout: 60_000 });
  const table = main.getByRole("table", { name: "Motif hits" });
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.locator("tbody tr").first()).toContainText("396–401");
  await expect(table.locator("tbody tr").first()).toContainText("+");

  // Jump to the hit; it is marked with its strand in the label, not by color alone.
  await table.getByRole("button", { name: "Go to 396–401" }).click();
  await expect(viewer.locator('[data-line="6"]')).toBeVisible();
  await expect(viewer.locator('[data-p="395"]')).toHaveAttribute("data-hit", "+");
  await expect(viewer.locator('[data-p="395"]')).toHaveAttribute("title", /Hit 396–401, \+ strand/);

  // Select 396–447 by dragging.
  await viewer.locator('[data-p="395"]').dragTo(viewer.locator('[data-p="446"]'));
  await expect(viewer.getByTestId("selection-label")).toHaveText("396–447");

  // FASTA download: header with identifier and the 1-based range.
  const download = page.waitForEvent("download");
  await viewer.getByRole("button", { name: "Download FASTA" }).click();
  const file = await download;
  const text = readFileSync((await file.path())!, "utf8");
  expect(text.split("\n")[0]).toBe(`>${IDENTIFIER} 396-447`);
  expect(text.split("\n").slice(1).join("").trim()).toBe(SEQUENCE.slice(395, 447));

  // Use as primer target: hands the range to the Primer module (0-based 395–446), which opens, fills the target
  // as 1-based 396–447 and clears the range (primer.spec.ts covers the module itself).
  await viewer.getByRole("button", { name: "Use as primer target" }).click();
  await expect(page.getByRole("link", { name: "Primer design" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("form", { name: "Primer design settings" }).getByLabel("Target region")).toHaveValue("396–447");
  expect(await page.evaluate(() => (window as any).__session.primerTarget)).toBeNull();
});

test("a range can be selected by position and cleared", async ({ page }) => {
  test.setTimeout(120_000);
  const main = await openSequenceTab(page);
  const viewer = main.getByTestId("sequence-viewer");
  const range = viewer.getByRole("form", { name: "Select a range" });
  await range.getByLabel("From").fill("1201");
  await range.getByLabel("To").fill("1260");
  await range.getByRole("button", { name: "Select" }).click();
  await expect(viewer.getByTestId("selection-label")).toHaveText("1,201–1,260");
  await expect(viewer.locator('[data-line="20"] .ruler')).toHaveText("1,201");
  await viewer.getByRole("button", { name: "Clear selection" }).click();
  await expect(viewer.getByTestId("selection-label")).toHaveCount(0);
});

test("a pattern with many matches lists a part and says so", async ({ page }) => {
  test.setTimeout(120_000);
  const main = await openSequenceTab(page);
  await findMotif(main, "N");
  // 2 x 2,686 hits; the table shows the first rows.
  await expect(main.getByTestId("motif-count")).toHaveText("100 of 5,372 hits shown", { timeout: 60_000 });
  await main.getByRole("button", { name: "Show more hits" }).click();
  await expect(main.getByTestId("motif-count")).toHaveText("200 of 5,372 hits shown");
});

test("an invalid pattern shows the engine's error", async ({ page }) => {
  const main = await openSequenceTab(page);
  await findMotif(main, "GAAXTC");
  await expect(page.getByText("ERROR").first()).toBeVisible({ timeout: 30_000 });
});

test("the Sequence tab has no serious accessibility violations", async ({ page }) => {
  test.setTimeout(120_000);
  const main = await openSequenceTab(page);
  await findMotif(main, "GGATCC");
  await expect(main.getByTestId("motif-count")).toBeVisible({ timeout: 60_000 });
  await main.getByTestId("sequence-viewer").locator('[data-p="0"]').dragTo(
    main.getByTestId("sequence-viewer").locator('[data-p="30"]'),
  );
  const results = await new AxeBuilder({ page }).analyze();
  const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad, JSON.stringify(bad.map((v) => [v.id, v.nodes.map((n) => n.target)]))).toEqual([]);
});
