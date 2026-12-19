// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Expected values come from the engine: tests/unit/restriction-engine-fixture.json holds the bridge's own views for
// pUC19 (circular), written natively by tests/unit/gen_restriction_fixture.py. The page only formats them. The guide's
// values (EcoRI + HindIII, circular: fragments of 51 and 2,635 bp) are checked beside them.
const FIXTURE = JSON.parse(readFileSync(new URL("../unit/restriction-engine-fixture.json", import.meta.url), "utf-8"));
const ANALYSIS = FIXTURE.analysis.data;
const DIGEST = FIXTURE.digest.data;
const TYPE_IIS = FIXTURE.type_iis.data;
const fmt = (n: number) => n.toLocaleString("en-US");

async function openPuc19(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
}

async function openRestriction(page: Page) {
  await page.getByRole("link", { name: "Restriction & cloning" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Restriction & cloning", level: 1 })).toBeVisible();
  return main;
}

// Nothing in the Method & limits box (the enzymes list is a long value) may reach past the box's right edge.
async function methodBoxHoldsItsContent(page: Page, width?: number) {
  if (width) await page.setViewportSize({ width, height: 900 });
  const box = page.locator("main details.method").first();
  await expect(box).toBeVisible();
  const overflow = await box.evaluate((el) => {
    const edge = el.getBoundingClientRect().right;
    return [...el.querySelectorAll("*")].filter((child) => child.getBoundingClientRect().right > edge + 0.5).map((child) => child.tagName + ":" + (child.textContent ?? "").slice(0, 30));
  });
  expect(overflow).toEqual([]);
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

test("pUC19, EcoRI + HindIII: fragments of 51 and 2,635 bp, two cuts on the map, two gel bands", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const main = await openRestriction(page);
  await expect(main.getByRole("tab")).toHaveText([
    "Restriction Overview", "Restriction Map", "Digest & Gel Analysis", "Complete Restriction Report", "Cloning Analysis",
  ]);
  const form = main.getByRole("form", { name: "Restriction settings" });
  // The topology comes from the record.
  await expect(form.getByRole("radio", { name: "Circular" })).toBeChecked();
  // Nothing runs until the user asks.
  expect(await page.evaluate(() => (window as any).__session.results.restriction_analysis)).toBeUndefined();
  await axe(page);

  await form.getByLabel("Enzymes", { exact: true }).fill("EcoRI,HindIII");
  await form.getByRole("button", { name: "Run analysis" }).click();
  await expect(main.getByTestId("restriction-source")).toHaveText("Source: L09137.2 · 2,686 bp · Circular · Enzymes: EcoRI, HindIII", { timeout: 120_000 });
  const data = await page.evaluate(() => (window as any).__session.results.restriction_analysis.data);
  // The browser's engine computed exactly the native values.
  expect(data.digest.fragments.first.map((f: any) => [f.start, f.end, f.length])).toEqual(
    ANALYSIS.digest.fragments.first.map((f: any) => [f.start, f.end, f.length]));

  const fragments = main.getByRole("table", { name: "Fragments" }).locator("tbody tr");
  await expect(fragments).toHaveCount(2);
  await expect(fragments.nth(0)).toContainText("51");
  await expect(fragments.nth(1)).toContainText("2,635");
  const overhang = (name: string) => ANALYSIS.restriction_map.first.find((s: any) => s.enzyme === name).overhang_sequence;
  await expect(fragments.nth(0)).toContainText(`EcoRI, 5′ overhang ${overhang("EcoRI")}`);
  await expect(fragments.nth(0)).toContainText(`HindIII, 5′ overhang ${overhang("HindIII")}`);
  expect(ANALYSIS.digest.fragments.first.map((f: any) => f.length)).toEqual([51, 2635]);
  await axe(page);

  await main.getByRole("tab", { name: "Restriction Map" }).click();
  const sites = ANALYSIS.restriction_map.first;
  const rows = main.getByRole("table", { name: "Restriction map" }).locator("tbody tr");
  await expect(rows).toHaveCount(2);
  for (const [i, site] of sites.entries()) {
    await expect(rows.nth(i)).toContainText(site.enzyme);
    await expect(rows.nth(i).locator("td").nth(1)).toHaveText(fmt(site.site_position));
    await expect(rows.nth(i).locator("td").nth(2)).toHaveText(`${fmt(site.top_cut)} / ${fmt(site.bottom_cut)}`);
  }
  const map = main.getByTestId("cut-map");
  await expect(map).toHaveAttribute("data-shape", "circular");
  await expect(map.locator("text.site-label")).toHaveText(sites.map((s: any) => `${s.enzyme} ${fmt(s.site_position)}`));
  await main.getByRole("radio", { name: "Linear map" }).check();
  await expect(map).toHaveAttribute("data-shape", "linear");
  await axe(page);

  await main.getByRole("tab", { name: "Digest & Gel Analysis" }).click();
  await form.getByRole("button", { name: "Run digest" }).click();
  const gel = main.getByTestId("gel");
  await expect(gel).toBeVisible({ timeout: 60_000 });
  const bands = DIGEST.gel_bands.first;
  await expect(gel.locator("[data-band]")).toHaveCount(2);
  await expect(gel.locator("text.band-label")).toHaveText(bands.map((b: any) => `${fmt(b.size)} bp`));
  expect(bands.map((b: any) => b.size)).toEqual([2635, 51]);
  await expect(main.getByText(/no size ladder/i)).toBeVisible();
  const digestRows = main.getByRole("table", { name: "Fragments" }).locator("tbody tr");
  await expect(digestRows.nth(0)).toContainText("51");
  await expect(digestRows.nth(1)).toContainText("2,635");
  const gelBands = await page.evaluate(() => (window as any).__session.results.restriction.data.gel_bands.first);
  expect(gelBands.map((b: any) => [b.size, b.copies])).toEqual(bands.map((b: any) => [b.size, b.copies]));
  await axe(page);

  await main.getByRole("tab", { name: "Complete Restriction Report" }).click();
  await expect(main.getByRole("tabpanel")).toContainText("EcoRI + HindIII (16/16)");
  await axe(page);

  await main.getByRole("tab", { name: "Cloning Analysis" }).click();
  await expect(main.getByRole("form", { name: "Cloning settings" })).toBeVisible();
  await axe(page);
});

test("a Type IIS digest lists its cuts and shows the guide's hint; the overview refuses a Type IIS name", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const main = await openRestriction(page);
  const form = main.getByRole("form", { name: "Restriction settings" });
  await form.getByLabel("Enzymes", { exact: true }).fill("BsaI");
  await form.getByRole("button", { name: "Run analysis" }).click();
  await expect(form.getByText("Unknown enzyme(s): BsaI")).toBeVisible();
  await axe(page);

  await main.getByRole("tab", { name: "Digest & Gel Analysis" }).click();
  await expect(form.getByRole("group", { name: "Type IIS" })).toBeVisible();
  await expect(form.getByText("Type IIS enzymes cut outside their recognition site, so the overhang can be chosen freely.")).toBeVisible();
  await form.getByLabel("Enzymes", { exact: true }).fill("BsaI,EcoRI");
  await form.getByRole("button", { name: "Run digest" }).click();
  const table = main.getByRole("table", { name: "Type IIS cuts" });
  await expect(table).toBeVisible({ timeout: 60_000 });
  const cut = TYPE_IIS.type_iis_cuts.first[0];
  const cells = table.locator("tbody tr").first().locator("td");
  await expect(cells).toHaveText([
    cut.enzyme, cut.strand, fmt(cut.site_position_1based), `after ${fmt(cut.top_cut_0based)}`,
    `after ${fmt(cut.bottom_cut_0based)}`, cut.cut_info.overhang,
  ]);
  await axe(page);
});

test("an RNA record is refused with the engine's message", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/app?test=1");
  await page.getByRole("textbox", { name: "Paste a sequence" }).fill(">r\nAUGGCUAAUGGCUAGCUAGCUAGCUAG\n");
  await page.getByRole("button", { name: "Load pasted sequence" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards")).toBeVisible({ timeout: 90_000 });
  const main = await openRestriction(page);
  const form = main.getByRole("form", { name: "Restriction settings" });
  await form.getByLabel("Enzymes", { exact: true }).fill("EcoRI");
  await form.getByRole("button", { name: "Run analysis" }).click();
  await expect(page.getByRole("alert").filter({ hasText: FIXTURE.rna_error })).toBeVisible({ timeout: 60_000 });
  await expect(main.getByRole("button", { name: "Run again" })).toBeVisible();
  await axe(page);
});

test("the Method & limits box wraps the long list of enzymes inside itself at 1440 and 1000 px", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPuc19(page);
  const main = await openRestriction(page);
  const form = main.getByRole("form", { name: "Restriction settings" });
  await form.getByLabel("Enzymes", { exact: true }).fill("EcoRI,HindIII,BamHI");
  await form.getByRole("button", { name: "Run analysis" }).click();
  await expect(main.getByTestId("restriction-source")).toContainText("Enzymes: EcoRI, HindIII, BamHI", { timeout: 120_000 });
  await expect(main.locator("details.method").first().getByText("enzymes")).toBeVisible();
  await methodBoxHoldsItsContent(page);
  await methodBoxHoldsItsContent(page, 1000);
});
