// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Expected values come from the engine: tests/unit/primer-engine-fixture.json holds the bridge's own primer views for
// pUC19 written natively (gen_primer_fixture.py), and the page's session holds what the browser's engine computed;
// the two are compared. 396-447 (pUC19's multiple cloning site) is a 52 bp region: the engine finds no pair for it (the
// amplicon minimum is 80 bp), and the page shows that answer; 380-480 is a target for which the engine designs pairs.
const FIXTURE = JSON.parse(readFileSync(new URL("../unit/primer-engine-fixture.json", import.meta.url), "utf-8"));
const DESIGN = FIXTURE.design.data;
const NONE = FIXTURE.none.data;
const SITE = FIXTURE.sites.sites[0];
const fmt2 = (x: number) => x.toFixed(2);

async function openPuc19(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
}

async function openPrimer(page: Page) {
  await page.getByRole("link", { name: "Primer design" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Primer design", level: 1 })).toBeVisible();
  const form = main.getByRole("form", { name: "Primer design settings" });
  await expect(form.getByLabel("Na+ / salt (mM)")).not.toHaveValue("");
  return { main, form };
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

test("a selection 396–447 made in the viewer fills the target; the engine finds no pair for this 52 bp region and says why", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const main = page.locator("main");
  await main.getByRole("tab", { name: "Sequence" }).click();
  const viewer = main.getByTestId("sequence-viewer");
  const range = viewer.getByRole("form", { name: "Select a range" });
  await range.getByLabel("From").fill("396");
  await range.getByLabel("To").fill("447");
  await range.getByRole("button", { name: "Select" }).click();
  await expect(viewer.getByTestId("selection-label")).toHaveText("396–447");
  await viewer.getByRole("button", { name: "Use as primer target" }).click();

  const form = main.getByRole("form", { name: "Primer design settings" });
  await expect(form.getByLabel("Target region")).toHaveValue("396–447");
  // The viewer's range is consumed once.
  expect(await page.evaluate(() => (window as any).__session.primerTarget)).toBeNull();
  // The conditions are the engine's defaults: the guide's 50 mM Na+, 1.5 mM Mg2+, 0.2 mM dNTPs, 250 nM primer.
  await expect(form.getByLabel("Na+ / salt (mM)")).toHaveValue(String(FIXTURE.defaults.thermodynamics.sodium_mM));
  await expect(form.getByLabel("Primer concentration (nM)")).toHaveValue(String(FIXTURE.defaults.thermodynamics.primer_nM));
  // Nothing runs until the user asks.
  expect(await page.evaluate(() => (window as any).__session.results.primer)).toBeUndefined();
  await axe(page);

  await form.getByRole("button", { name: "Design primers" }).click();
  await expect(main.getByText("No acceptable primer pair was found.")).toBeVisible({ timeout: 120_000 });
  await expect(main.getByText(NONE.failure_reasons[0])).toBeVisible();
  await expect(main.getByTestId("kpi-pairs-ranked")).toContainText("0");
  await expect(main.getByRole("table", { name: "Ranked primer pairs" })).toHaveCount(0);
  const data = await page.evaluate(() => (window as any).__session.results.primer.data);
  expect(data.ranked_pairs.total).toBe(0);
  expect(data.failure_reasons).toEqual(NONE.failure_reasons);
  await axe(page);
});

test("target 380–480: the first pair's Tm values equal the engine's; a single primer shows the same Tm; the screens are labeled as screens", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const { main, form } = await openPrimer(page);
  await expect(main.getByRole("tab")).toHaveText([
    "Design Primers", "Design Primers Around a Restriction Site", "Single Primer Analysis",
  ]);
  await form.getByLabel("Target region").fill("380–480");
  await form.getByRole("button", { name: "Design primers" }).click();
  const table = main.getByRole("table", { name: "Ranked primer pairs" });
  await expect(table).toBeVisible({ timeout: 120_000 });

  const session = await page.evaluate(() => (window as any).__session.results.primer.data.ranked_pairs);
  expect(session.total).toBe(DESIGN.ranked_pairs.total);
  const pairs = session.first;
  // The browser's engine computed exactly the native pairs.
  expect(pairs.map((p: any) => [p.pair.forward.sequence, p.pair.reverse.sequence, p.forward_thermodynamics.tm_C])).toEqual(
    DESIGN.ranked_pairs.first.map((p: any) => [p.pair.forward.sequence, p.pair.reverse.sequence, p.forward_thermodynamics.tm_C]));
  const rows = table.getByTestId("pair-row");
  await expect(rows).toHaveCount(pairs.length);
  const first = pairs[0];
  await expect(rows.nth(0).getByTestId("forward-tm")).toHaveText(fmt2(first.forward_thermodynamics.tm_C));
  await expect(rows.nth(0).getByTestId("reverse-tm")).toHaveText(fmt2(first.reverse_thermodynamics.tm_C));
  await expect(rows.nth(0).getByTestId("product-size")).toHaveText(String(first.pair.amplicon_length));
  await expect(rows.nth(0).getByTestId("amplicon")).toHaveText(`${first.pair.amplicon_start + 1}–${first.pair.amplicon_end}`);
  await expect(main.getByTestId("pair-1-forward-position")).toHaveText(`${first.pair.forward.start + 1}–${first.pair.forward.end}`);

  // Screens are screens, and a Tm is not an annealing temperature (user guide, step 6).
  await expect(main.getByText("Hairpin and dimer checks are screens (length of the longest complementary stretch), not free energies.")).toBeVisible();
  await expect(main.getByText("A predicted Tm is not an annealing temperature: determine that with a gradient PCR.")).toBeVisible();
  // The binding sites of the top pairs, drawn from the bridge's data.
  const strip = main.getByTestId("binding-strip");
  await expect(strip).toBeVisible();
  const features = await page.evaluate(async () => {
    const id = (window as any).__session.results.primer.result_id;
    return (await (window as any).__engine.call("primer_binding_sites", { result_id: id, top_n: 5 })).features;
  });
  await expect(strip.locator("[data-binding]")).toHaveCount(features.length);
  await expect(strip.locator("[data-binding]").first()).toHaveAttribute("data-start", String(features[0].start));
  await axe(page);

  // Single Primer Analysis of the first pair's forward primer: the same Tm as the table, with all three Tm values.
  await main.getByRole("tab", { name: "Single Primer Analysis" }).click();
  const single = main.getByRole("form", { name: "Single primer settings" });
  await expect(single.getByLabel("Tm model")).toHaveCount(0);
  await single.getByLabel("Primer sequence").fill(first.pair.forward.sequence);
  await single.getByRole("button", { name: "Analyze primer" }).click();
  const result = main.getByTestId("single-result");
  await expect(result).toBeVisible({ timeout: 60_000 });
  await expect(result.getByTestId("tm-nearest-neighbor")).toHaveText(`${fmt2(first.forward_thermodynamics.tm_C)} °C`);
  const alone = await page.evaluate(() => (window as any).__session.results.primer_single.data);
  expect(alone.nearest_neighbor_tm).toBe(first.forward_thermodynamics.tm_C);
  await expect(result.getByTestId("tm-wallace")).toHaveText(`${fmt2(alone.wallace_tm)} °C`);
  await expect(result.getByTestId("tm-salt-adjusted")).toHaveText(`${fmt2(alone.salt_adjusted_tm)} °C`);
  await expect(result).toContainText(`${alone.hairpin.max_stem} bp (${alone.hairpin.severity})`);
  await axe(page);

  // Back on the first tab the design is still the current result: no new run.
  const before = await page.evaluate(() => (window as any).__session.results.primer.result_id);
  await main.getByRole("tab", { name: "Design Primers", exact: true }).click();
  await expect(main.getByRole("table", { name: "Ranked primer pairs" })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__session.results.primer.result_id)).toBe(before);
});

test("around a restriction site: the EcoRI site is listed as the terminal lists it and the design is shown with its digest", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const { main } = await openPrimer(page);
  await main.getByRole("tab", { name: "Design Primers Around a Restriction Site" }).click();
  const form = main.getByRole("form", { name: "Primer site settings" });
  await form.getByLabel("Enzyme").fill("EcoRI");
  await form.getByRole("button", { name: "Find sites" }).click();
  const line = `Position ${SITE.site_start + 1}–${SITE.site_end} ${SITE.site_sequence} (cut after ${SITE.top_cut})`;
  await expect(form.getByRole("radio", { name: line })).toBeChecked({ timeout: 60_000 });
  await expect(form.getByLabel("Bases searched on each side")).toHaveValue(String(FIXTURE.defaults.flank));
  await axe(page);

  await form.getByRole("button", { name: "Design primers" }).click();
  const summary = main.getByTestId("site-summary");
  await expect(summary).toBeVisible({ timeout: 120_000 });
  const data = await page.evaluate(() => (window as any).__session.results.primer_site.data);
  expect(data.site_start).toBe(SITE.site_start);
  await expect(summary).toContainText(`${data.site_start + 1}–${data.site_end}`);
  const digest = main.getByRole("table", { name: "Amplicons and predicted digest" }).locator("tbody tr");
  await expect(digest).toHaveCount(data.amplicon_digests.first.length);
  const d = data.amplicon_digests.first[0];
  await expect(digest.nth(0)).toContainText(`${d.amplicon_start + 1}–${d.amplicon_end}`);
  await expect(digest.nth(0)).toContainText(d.fragment_lengths.first.join(" + "));
  const pairs = main.getByRole("table", { name: "Ranked primer pairs" }).getByTestId("pair-row");
  await expect(pairs).toHaveCount(data.report.ranked_pairs.first.length);
  await expect(pairs.nth(0).getByTestId("forward-tm")).toHaveText(fmt2(data.report.ranked_pairs.first[0].forward_thermodynamics.tm_C));
  await axe(page);
});
