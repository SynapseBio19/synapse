// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test("the session survives a reload: record, circular topology and the selected ORF", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.getByText("2,686 bp", { exact: true })).toBeVisible({ timeout: 60_000 });
  await page.evaluate(async () => {
    const s = (window as any).__session;
    await s.run("orfs", { genetic_code: 11 });
    await s.selectOrf("--3:1625-2485");
  });
  // The autosave is debounced by 500 ms: wait until IndexedDB holds the ORF key.
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<string | null>((resolve) => {
              const open = indexedDB.open("synapse");
              open.onsuccess = () => {
                const get = open.result.transaction("session").objectStore("session").get("current");
                get.onsuccess = () => resolve(get.result?.selected_orf_key ?? null);
                get.onerror = () => resolve(null);
              };
              open.onerror = () => resolve(null);
            }),
        ),
      { timeout: 15_000 },
    )
    .toBe("--3:1625-2485");

  await page.reload();
  await expect(page.getByText("2,686 bp", { exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("circular", { exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).__session.selectedOrf?.key ?? null), { timeout: 30_000 })
    .toBe("--3:1625-2485");
  const restored = await page.evaluate(() => {
    const s = (window as any).__session;
    return { length: s.selected.length, topology: s.selected.topology, orf: s.selectedOrf };
  });
  expect(restored.length).toBe(2686);
  expect(restored.topology).toBe("circular");
  expect(restored.orf.start).toBe(1625); // engine 0-based; the bar shows 1,626 later (Task 10)
  expect(restored.orf.stop).toBe(2485);

  const violations = (await new AxeBuilder({ page }).analyze()).violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
  expect(violations).toEqual([]);
});

test("Save project downloads <identifier>.synapse.json; Clear all data and Open project", async ({ page }, info) => {
  test.setTimeout(180_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.getByText("2,686 bp", { exact: true })).toBeVisible({ timeout: 60_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save project" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^.+\.synapse\.json$/);
  const path = info.outputPath("project.synapse.json");
  await file.saveAs(path);
  const parsed = JSON.parse(readFileSync(path, "utf8"));
  expect(parsed.format).toBe("synapse-project");
  expect(parsed.records).toHaveLength(1);

  await page.getByRole("button", { name: "Load sequence" }).click();
  await page.getByRole("button", { name: "Clear all data" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: "Clear all data" }).click();
  await expect(page.getByRole("heading", { name: "Load a sequence" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("2,686 bp", { exact: true })).toHaveCount(0);

  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open project" }).click();
  await (await chooser).setFiles(path);
  await expect(page.getByText("2,686 bp", { exact: true })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(page.getByTestId("recent-projects")).toContainText("project.synapse.json", { timeout: 15_000 });
});
