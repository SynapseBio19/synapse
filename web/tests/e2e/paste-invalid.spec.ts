// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "@playwright/test";

test("an invalid pasted sequence shows the engine's error and the session stays usable", async ({ page }) => {
  await page.goto("/app");
  await page.getByRole("textbox", { name: "Paste a sequence" }).fill("ACGT123!");
  await page.getByRole("button", { name: "Load pasted sequence" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible({ timeout: 60_000 });
  await expect(alert).toHaveText(/^ERROR\s+\S/);
  const text = (await alert.innerText()).replace(/^ERROR\s+/, "").replace(/\s*Dismiss\s*$/, "");
  expect(text.length).toBeGreaterThan(5);
  await expect(alert).toContainText("symbols of no sequence alphabet");
  await expect(alert).toContainText("Invalid character '!' at position 8");
  // The session stays usable: load a valid example next.
  await page.getByRole("button", { name: "Load sequence" }).click();
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  // The engine accepted the text as a record it cannot analyze; the new record is record 2.
  const switcher = page.getByRole("combobox", { name: "Record" });
  await expect(switcher.locator("option")).toHaveCount(2, { timeout: 60_000 });
  await switcher.selectOption({ index: 1 });
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await switcher.selectOption({ index: 0 });
  await expect(page.getByRole("alert")).toContainText("symbols of no sequence alphabet");
});
