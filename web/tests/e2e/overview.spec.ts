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
  // The engine's min/max are its double-stranded estimate (ds_min/ds_max), as the terminal's "Estimated dsDNA MW".
  const mwCard = cards.locator(".kpi", { hasText: "Molecular weight (dsDNA)" });
  await expect(mwCard.locator(".l")).toHaveText("Molecular weight (dsDNA)");
  const mw = await page.evaluate(() => (window as any).__session.results.overview.data.molecular_weight);
  expect(mw.min).toBe(mw.ds_min);
  await expect(mwCard.locator(".v")).toHaveText(`${Math.round(mw.ds_min).toLocaleString("en-US")} Da`);
  await expect(mwCard.locator(".n")).toHaveText(mw.method);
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
  const engine = await page.evaluate(() => (window as any).__session.results.overview.data.profile_resolution);
  const total = engine.windows_total.toLocaleString("en-US");
  await expect(main.getByText(`Profile shown at 2,000 of ${total} windows`)).toHaveCount(2);
  await expect(main.getByText(engine.note)).toBeVisible();
});

test("windows with ambiguous bases are gaps in the profile, not zeros", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app?test=1");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 30_000 });
  const text = await page.evaluate(() => {
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const dna = (n: number) => Array.from({ length: n }, () => "ACGT"[Math.floor(rand() * 4)]).join("");
    return [">gap", dna(1000) + "N".repeat(300) + dna(1000), ""].join(String.fromCharCode(10));
  });
  await page.evaluate((t) => (window as any).__session.loadText("gap.fasta", t), text);
  const main = page.locator("main");
  await expect(main.getByTestId("kpi-cards").getByText("2,300 bp")).toBeVisible({ timeout: 90_000 });
  const info = await page.evaluate(() => {
    const p = (window as any).__session.results.overview.data.gc_profile.points as [number, number | null][];
    return { nulls: p.filter((x) => x[1] === null).length };
  });
  expect(info.nulls).toBeGreaterThan(0);
  const segments = await main.locator("path.line").first().evaluate((el) => (el.getAttribute("d") ?? "").split("M").length - 1);
  expect(segments).toBeGreaterThan(1);
  await expect(main.getByText(/^Minimum /).first()).toBeVisible();
});

test("an RNA record gets its overview (the engine hashes its DNA-alphabet sequence)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app?test=1");
  const rna = "AUGGCUUACGAUGGCUUACGAUGGCUUACGAUGGCUUACGAUGGCUUACGUAAAUGGCUUACGAUGGCUUACGAUGGCUUACGAUGGCUUACGAUGGCUUACGUAA";
  await page.getByRole("textbox", { name: "Paste a sequence" }).fill(`>rna1\n${rna}\n`);
  await page.getByRole("button", { name: "Load pasted sequence" }).click();
  const option = page.getByRole("combobox", { name: "Record" }).locator("option");
  await expect(option).toHaveText(/ · RNA$/, { timeout: 60_000 });
  const cards = page.locator("main").getByTestId("kpi-cards");
  await expect(cards.getByText(`${rna.length} bp`, { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(cards.getByText("GC content")).toBeVisible();
  await expect(page.locator("main").getByTestId("module-job")).toHaveCount(0);
});
