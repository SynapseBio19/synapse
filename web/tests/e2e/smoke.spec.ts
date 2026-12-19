// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "@playwright/test";

test("the landing page has the SYNAPSE heading and never touches Pyodide", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "SYNAPSE", exact: true })).toBeVisible();
  expect(urls.filter((u) => u.toLowerCase().includes("pyodide"))).toEqual([]);
});

test("the app page renders its root", async ({ page }) => {
  await page.goto("/app");
  await expect(page.locator('[data-testid="app-root"]')).toBeVisible();
});
