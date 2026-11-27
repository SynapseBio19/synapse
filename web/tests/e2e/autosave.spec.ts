// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test("the session survives a reload: record, circular topology and the selected ORF", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("kpi-cards")).toBeVisible({ timeout: 60_000 });
  const hashBefore = await page.evaluate(() => (window as any).__session.results.overview?.input_sha256 ?? null);
  expect(hashBefore).toBeTruthy();
  await page.evaluate(async () => {
    const s = (window as any).__session;
    await s.run("orfs", { genetic_code: 11, min_length: 300 });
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
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("circular", { exact: true }).first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as any).__session.selectedOrf?.key ?? null), { timeout: 30_000 })
    .toBe("--3:1625-2485");
  const restored = await page.evaluate(() => {
    const s = (window as any).__session;
    return { length: s.selected.length, topology: s.selected.topology, orf: s.selectedOrf };
  });
  const after = await page.evaluate(async () => {
    const s = (window as any).__session;
    await new Promise((r) => setTimeout(r, 0));
    return { params: (await (window as any).__engine.call("session_state")).params, hash: s.results.overview?.input_sha256 };
  });
  expect(after.params.orfs).toEqual({ genetic_code: 11, min_length: 300 });
  await expect
    .poll(() => page.evaluate(() => (window as any).__session.results.overview?.input_sha256 ?? null), { timeout: 30_000 })
    .toBe(hashBefore);
  expect(restored.length).toBe(2686);
  expect(restored.topology).toBe("circular");
  expect(restored.orf.start).toBe(1625); // engine 0-based; the bar shows 1-based
  expect(restored.orf.stop).toBe(2485);
  await expect(page.getByTestId("selected-orf-bar")).toContainText("1,626–2,486");

  // Opening the ORF module recomputes the ORF result with the restored params and keeps the selection.
  await page.getByRole("link", { name: "ORFs" }).click();
  const kpis = page.locator("main").getByTestId("orf-kpis");
  await expect(kpis.locator(".kpi", { hasText: "Genetic code" }).locator(".v")).toHaveText("11", { timeout: 60_000 });
  const firstRow = page.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr").first();
  await expect(firstRow).toContainText("Selected");
  await expect(page.getByLabel("Minimum length (nt, stop included)")).toHaveValue("300");
  expect(await page.evaluate(() => (window as any).__session.selectedOrf?.key)).toBe("--3:1625-2485");
  await expect(page.getByTestId("selected-orf-bar")).toContainText("1,626–2,486 · 861 bp · 286 aa · genetic code 11");

  const violations = (await new AxeBuilder({ page }).analyze()).violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
  expect(violations).toEqual([]);
});

test("Save project downloads <identifier>.synapse.json; Clear all data and Open project", async ({ page }, info) => {
  test.setTimeout(180_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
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
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toHaveCount(0);

  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open project" }).click();
  await (await chooser).setFiles(path);
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(page.getByTestId("recent-projects")).toContainText("project.synapse.json", { timeout: 15_000 });
});

test("a project with a later record of a multi-record file selected and declared opens again", async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "Test gene with variants (example)" }).click();
  const switcher = page.getByRole("combobox", { name: "Record" });
  await expect(switcher.locator("option")).toHaveCount(14, { timeout: 60_000 });
  // Record 13 (engine index 12) of the one file dna.fasta is TEST_8_AMBIGUOUS.
  await switcher.selectOption({ index: 12 });
  await expect(page.getByRole("group", { name: "Declare the type" })).toBeVisible();
  await page.getByRole("button", { name: "DNA", exact: true }).click();
  await expect(switcher.locator("option").nth(12)).toHaveText(/^TEST_8_AMBIGUOUS · .* · DNA$/);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save project" }).click();
  const path = info.outputPath("multi.synapse.json");
  await (await download).saveAs(path);
  const saved = JSON.parse(readFileSync(path, "utf8"));
  expect(saved.records).toHaveLength(1);
  expect(saved.session.selected_record).toBe(12);
  expect(saved.session.declared).toEqual({ "12": "DNA" });

  await page.getByRole("button", { name: "Load sequence" }).click();
  await page.getByRole("button", { name: "Clear all data" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Clear all data" }).click();
  await expect(page.getByRole("heading", { name: "Load a sequence" })).toBeVisible({ timeout: 30_000 });

  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open project" }).click();
  await (await chooser).setFiles(path);
  await expect(switcher.locator("option")).toHaveCount(14, { timeout: 60_000 });
  await expect(switcher).toHaveValue("12");
  await expect(switcher.locator("option").nth(12)).toHaveText(/^TEST_8_AMBIGUOUS · .* · DNA$/);
  expect(await page.evaluate(() => (window as any).__session.selected?.index)).toBe(12);
  await expect(page.getByText("damaged")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("opening a project asks first; an invalid project leaves the session alone; a corrupt saved session shows an ERROR", async ({ page }, info) => {
  test.setTimeout(180_000);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  // The example load ends after its overview run; re-opening the start page before that would be closed again.
  await expect(page.getByTestId("kpi-cards")).toBeVisible({ timeout: 60_000 });
  const good = JSON.stringify({
    format: "synapse-project", schema_version: 1, synapse_version: "0.2.0.dev0", saved_at: "2026-11-26T00:00:00Z",
    records: [{ filename: "t.fasta", text: ">t\nACGTACGTAC\n", sha256: "" }],
    session: { selected_record: 0, selected_orf_key: null, params: {}, declared: {} }, results: [],
  });
  const invalid = JSON.stringify({ ...JSON.parse(good), session: { selected_record: -1, selected_orf_key: null, params: {}, declared: {} } });
  await page.getByRole("button", { name: "Load sequence" }).click();

  // An invalid file: ERROR naming the field, nothing replaced.
  let chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open project" }).click();
  await (await chooser).setFiles({ name: "bad.synapse.json", mimeType: "application/json", buffer: Buffer.from(invalid) });
  await expect(page.getByText("session.selected_record", { exact: false })).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__session.records.length)).toBe(1);

  // A valid file: confirmation; Cancel keeps the session, Open replaces it.
  chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open project" }).click();
  await (await chooser).setFiles({ name: "t.synapse.json", mimeType: "application/json", buffer: Buffer.from(good) });
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("It replaces the sequences in this browser session.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__session.records[0].length)).toBe(2686);
  chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open project" }).click();
  await (await chooser).setFiles({ name: "t.synapse.json", mimeType: "application/json", buffer: Buffer.from(good) });
  await page.getByRole("alertdialog").getByRole("button", { name: "Open", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__session.records[0]?.length), { timeout: 60_000 }).toBe(10);

  // A record index past the loaded records parses (indices count records, not files); the engine rejects it
  // after loading and the app shows that as an ERROR with an empty session.
  const outOfRange = JSON.stringify({ ...JSON.parse(good), session: { selected_record: 5, selected_orf_key: null, params: {}, declared: {} } });
  await page.getByRole("button", { name: "Load sequence" }).click();
  chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open project" }).click();
  await (await chooser).setFiles({ name: "range.synapse.json", mimeType: "application/json", buffer: Buffer.from(outOfRange) });
  await page.getByRole("alertdialog").getByRole("button", { name: "Open", exact: true }).click();
  const rangeAlert = page.getByRole("alert").filter({ hasText: "No record with index 5." });
  await expect(rangeAlert).toContainText("ERROR", { timeout: 60_000 });
  await expect(rangeAlert).toContainText("Synapse starts with an empty session.");
  expect(await page.evaluate(() => (window as any).__session.records.length)).toBe(0);

  // A corrupt stored session: ERROR, empty session, never a silent blank.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open("synapse");
        open.onsuccess = () => {
          const tx = open.result.transaction("session", "readwrite");
          tx.objectStore("session").put({ version: 1, selected_record: 0 }, "current");
          tx.oncomplete = () => resolve();
        };
      }),
  );
  await page.reload();
  await expect(page.getByText("Synapse starts with an empty session.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Load a sequence" })).toBeVisible();
});
