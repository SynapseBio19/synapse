// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("pUC19: KPI cards, profiles and Method & limits come from the engine", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  const main = page.locator("main");
  const cards = main.locator('[data-testid="kpi-cards"]');
  await expect(cards.getByText("2,686 bp", { exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(cards.getByText("50.63 %", { exact: true })).toBeVisible();
  await expect(cards.getByText("circular", { exact: true })).toBeVisible();
  await expect(cards.getByText("Molecular weight")).toBeVisible();
  await expect(cards.getByText("CpG islands")).toBeVisible();

  // Composition with A/C/G/T labels, and both profiles drawn as SVG.
  await expect(main.getByRole("img", { name: /GC profile/ })).toBeVisible();
  await expect(main.getByRole("img", { name: /Complexity profile/ })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Composition" })).toBeVisible();
  await expect(main.getByTestId("composition-A")).toContainText("24.83 %");

  const panel = main.locator("details", { hasText: "Method & limits" });
  await expect(panel).toHaveAttribute("open", "");
  await expect(panel.locator("tr", { hasText: "profile_window" }).getByText("100", { exact: true })).toBeVisible();
  const sha = await page.evaluate(() => (window as any).__session.selected.sha256 as string);
  await expect(panel.getByTestId("sha-prefix")).toHaveText(sha.slice(0, 16));
  const reported = await page.evaluate(() => (window as any).__session.results.overview.input_sha256 as string);
  expect(reported).toBe(sha);
  await expect(panel.getByText("Synapse version")).toBeVisible();
  await expect(panel.getByText("Python version")).toBeVisible();
  await expect(panel.getByText("Created")).toBeVisible();
});

test("the overview has no serious or critical axe violations", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  const results = await new AxeBuilder({ page }).analyze();
  const bad = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
  expect(bad).toEqual([]);
});

test("Cancel on a large sequence shows the NOTE and Run again works", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/app?test=1");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 30_000 });
  const main = page.locator("main");
  const text = await page.evaluate(() => {
    let seed = 12345;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const parts: string[] = [];
    for (let i = 0; i < 2_000_000; i += 1) parts.push("ACGT"[Math.floor(rand() * 4)]);
    return [">random", parts.join(""), ""].join(String.fromCharCode(10));
  });
  // Do not await: the load includes the auto-run, which is the long run we cancel.
  void page.evaluate((t) => (window as any).__session.loadText("random.fasta", t), text);
  const working = main.getByTestId("module-job");
  await expect(working.getByText("Working…")).toBeVisible({ timeout: 60_000 });
  await working.getByRole("button", { name: "Cancel" }).click();
  await expect(main.getByText("Cancelled. Run the analysis again when you are ready.")).toBeVisible({ timeout: 60_000 });
  await expect(main.getByText("NOTE", { exact: true })).toBeVisible();
  const again = main.getByRole("button", { name: "Run again" });
  await expect(again).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__engine.status), { timeout: 60_000 }).toBe("ready");
  await again.click();
  await expect(main.getByTestId("module-job").getByText("Working…")).toBeVisible();
  await expect(main.getByText("Cancelled. Run the analysis again")).toHaveCount(0);
  // The run finishes: the cards appear for the big record.
  await expect(main.getByTestId("kpi-cards").getByText("2,000,000 bp")).toBeVisible({ timeout: 180_000 });
  await expect(main.getByText("Profile shown at 2,000 of 199,991 windows")).toHaveCount(2);
});
