// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "@playwright/test";

test("the engine boots on /app and finds the 861-codon pUC19 ORF", async ({ page }) => {
  await page.goto("/app?test=1");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 30_000 });
  const text = await (await page.request.get("/app/examples/pUC19.fasta")).text();
  const length = await page.evaluate(async (fasta) => {
    const engine = (window as any).__engine;
    await engine.call("load_text", { filename: "pUC19.fasta", text: fasta });
    await engine.call("select_record", { index: 0 });
    const view = await engine.call("run_orfs", { genetic_code: 11 });
    return view.data.orfs[0].length;
  }, text);
  expect(length).toBe(861);
});

test("the engine is not exposed without ?test=1 in the production build", async ({ page }) => {
  await page.goto("/app");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 30_000 });
  expect(await page.evaluate(() => "__engine" in window)).toBe(false);
});

test("the landing page never starts the engine worker", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("/");
  expect(urls.filter((u) => u.includes("/app/engine/"))).toEqual([]);
});
