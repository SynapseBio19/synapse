// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Help shows docs/USER_GUIDE.md, rendered at build time; nothing is fetched when it opens.
test("Help shows the user guide, a working table of contents, no network request and no axe violation", async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.goto("/app?test=1");
  const requests: string[] = [];
  context.on("request", (request) => requests.push(request.url()));
  await page.getByRole("link", { name: "Help" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { level: 1, name: "Synapse user guide" })).toBeVisible();
  await expect(main.getByText("This guide was written for the terminal version.")).toBeVisible();
  await expect(main.getByText("CRISPR is marked Limited.")).toBeVisible();

  const toc = main.getByRole("navigation", { name: "Contents of the user guide" });
  const entry = toc.getByRole("link", { name: "5. Tutorial: the plasmid pUC19 from start to report" });
  await entry.click();
  const heading = main.getByRole("heading", { level: 2, name: "5. Tutorial: the plasmid pUC19 from start to report" });
  await expect(heading).toBeInViewport();

  // File links go to the repository in a new tab.
  const methods = main.getByRole("link", { name: "docs/METHODS.md" }).first();
  await expect(methods).toHaveAttribute("href", "https://github.com/SynapseBio19/synapse/blob/main/docs/METHODS.md");
  await expect(methods).toHaveAttribute("target", "_blank");
  await expect(methods).toHaveAttribute("rel", "noopener");

  // The third-party notices are a file of the site; the link opens a new tab and says so.
  const notices = main.getByRole("link", { name: "Third-party notices and license texts (opens in a new tab)" });
  await expect(notices).toHaveAttribute("href", "/THIRD_PARTY_NOTICES.txt");
  await expect(notices).toHaveAttribute("target", "_blank");
  await expect(notices).toHaveAttribute("rel", "noopener");
  expect((await page.request.get("/THIRD_PARTY_NOTICES.txt")).status()).toBe(200);

  const foreign = requests.filter((url) => !url.startsWith("data:") && !url.startsWith("blob:") && new URL(url).origin !== origin);
  expect(foreign).toEqual([]);

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
});
