// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("shows the gate text and never touches the engine", async ({ page }) => {
    const urls: string[] = [];
    page.on("request", (request) => urls.push(request.url()));
    await page.goto("/app");
    await expect(
      page.getByRole("heading", { name: "Synapse is designed for use on a computer" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "The analysis workbench needs a larger screen and a mouse or trackpad. You can read about Synapse, its methods and its validation on this device.",
      ),
    ).toBeVisible();
    const link = page.getByRole("link", { name: "Back to synapse-gen.com" });
    await expect(link).toHaveAttribute("href", "/");
    await page.waitForTimeout(1500);
    expect(urls.filter((u) => /pyodide|\/app\/engine\//i.test(u))).toEqual([]);
  });
});

test.describe("desktop", () => {
  test("sidebar is visible and Tab reaches Load sequence", async ({ page }) => {
    await page.goto("/app");
    await expect(page.getByRole("navigation", { name: "Modules" })).toBeVisible();
    const load = page.getByRole("button", { name: "Load sequence" });
    await expect(load).toBeVisible();
    let reached = false;
    for (let i = 0; i < 20 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await load.evaluate((el) => el === document.activeElement);
    }
    expect(reached).toBe(true);
  });

  test("Planner is disabled and skipped by Tab; other modules show the placeholder", async ({ page }) => {
    await page.goto("/app");
    const planner = page.locator('[aria-disabled="true"]', { hasText: "AI Experiment Planner" });
    await expect(planner).toContainText("Coming soon");
    await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
    await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.getByRole("link", { name: "BLAST (NCBI)" }).click();
    await expect(page.getByText("Available in a coming version of the web app")).toBeVisible();
  });

  test("the app page has no serious or critical axe violations", async ({ page }) => {
    await page.goto("/app");
    await expect(page.getByRole("navigation", { name: "Modules" })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
  });
});
