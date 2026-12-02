// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { nativeVariants } from "./native";

// The expected values are the engine's, computed natively from the same VCF (tests/e2e/native.ts): the terminal's
// statistics lines, the filter counts and the export texts.
const VCF = fileURLToPath(new URL("../../../analyses/test_variants.vcf", import.meta.url));
const FILTER = { minimum_quality: 90, require_pass: true };

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

async function openVariants(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "Test gene with variants (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards")).toBeVisible({ timeout: 90_000 });
  await openVariantSide(page);
  return page.locator("main");
}

async function openVariantSide(page: Page) {
  await page.getByRole("link", { name: "Mutation & variants" }).click();
  const main = page.locator("main");
  await main.getByRole("button", { name: "Variant Analysis" }).click();
  await expect(main.getByRole("tab", { name: "Load VCF" })).toBeVisible();
}

async function loadFile(main: ReturnType<Page["locator"]>) {
  await main.getByLabel("VCF file").setInputFiles(VCF);
  await main.getByRole("button", { name: "Load VCF" }).click();
}

test("load analyses/test_variants.vcf: the count and the statistics equal the native engine's", async ({ page }) => {
  test.setTimeout(240_000);
  const native = nativeVariants(VCF, FILTER);
  const main = await openVariants(page);
  await expect(main.getByRole("tab")).toHaveCount(12);
  await loadFile(main);
  await expect(main.getByTestId("variants-loaded")).toHaveText(`Loaded ${native.count} variant(s).`, { timeout: 120_000 });
  await expect(main.locator(".kpis .kpi").filter({ hasText: "Loaded variants" }).locator(".v")).toHaveText(String(native.count));

  await main.getByRole("tab", { name: "Variant Statistics" }).click();
  await main.getByRole("button", { name: "Show statistics" }).click();
  const panel = main.locator("#panel-statistics");
  await expect(panel.locator("dt")).toHaveCount(native.statistics.length, { timeout: 60_000 });
  for (const [label, text] of native.statistics as [string, string][]) {
    await expect(panel.locator("dt", { hasText: new RegExp(`^${label.replace("/", "\\/")}$`) }).locator("+ dd")).toHaveText(text);
  }
  await axe(page);

  // The tabs of the terminal's menu are all reachable and none of them breaks the page.
  for (const name of ["Normalize Variants", "Analyze Variants", "Compare Variant Sets", "Full Variant Report"]) {
    await main.getByRole("tab", { name }).click();
    await expect(main.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    await axe(page);
  }
});

test("Filter Variants: Passed and Failed equal the engine's; the filter view comes back after a reload", async ({ page }) => {
  test.setTimeout(300_000);
  const native = nativeVariants(VCF, FILTER);
  const main = await openVariants(page);
  await loadFile(main);
  await expect(main.getByTestId("variants-loaded")).toBeVisible({ timeout: 120_000 });

  await main.getByRole("tab", { name: "Filter Variants" }).click();
  const form = main.getByRole("form", { name: "Filter Variants" });
  await form.getByLabel("Minimum QUAL").fill(String(FILTER.minimum_quality));
  await form.getByRole("checkbox", { name: "Require FILTER=PASS" }).check();
  await form.getByRole("button", { name: "Filter variants" }).click();
  const panel = main.locator("#panel-filter");
  await expect(panel.locator("dt", { hasText: /^Passed$/ }).locator("+ dd")).toHaveText(String(native.filter.passed), { timeout: 60_000 });
  await expect(panel.locator("dt", { hasText: /^Failed$/ }).locator("+ dd")).toHaveText(String(native.filter.failed));
  const failures = panel.getByRole("table", { name: "Filter failures" }).locator("tbody tr");
  await expect(failures).toHaveCount(native.filter.failed);
  for (const [i, text] of (native.filter.failed_texts as string[]).entries()) {
    await expect(failures.nth(i).locator("td").first()).toHaveText(text);
    await expect(failures.nth(i)).toContainText((native.filter.reasons as string[][])[i][0]);
  }
  await axe(page);

  // The autosave holds the log of the calls that changed the set (the load and the filter).
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              const open = indexedDB.open("synapse");
              open.onsuccess = () => {
                const get = open.result.transaction("session").objectStore("session").get("current");
                get.onsuccess = () => resolve(get.result?.variant_set?.log?.length ?? 0);
                get.onerror = () => resolve(0);
              };
              open.onerror = () => resolve(0);
            }),
        ),
      { timeout: 30_000 },
    )
    .toBe(2);

  await page.reload();
  await expect(page.locator("main").getByTestId("kpi-cards")).toBeVisible({ timeout: 120_000 });
  await openVariantSide(page);
  const again = page.locator("main");
  await expect(again.locator(".kpis .kpi").filter({ hasText: "Loaded variants" }).locator(".v")).toHaveText(String(native.count), { timeout: 120_000 });
  await expect(again.locator(".kpis .kpi").filter({ hasText: "Current filter view" }).locator(".v")).toHaveText(`${native.filter.passed} passed`);
  await again.getByRole("tab", { name: "Filter Variants" }).click();
  await expect(again.getByRole("form", { name: "Filter Variants" }).getByLabel("Minimum QUAL")).toHaveValue(String(FILTER.minimum_quality));
  await expect(again.locator("#panel-filter").getByRole("table", { name: "Filter failures" }).locator("tbody tr")).toHaveCount(native.filter.failed);
  await axe(page);
});

test("Export VCF downloads synapse_variants.vcf with the engine's text; load and export stay on the app's own origin", async ({ page, context, baseURL }) => {
  test.setTimeout(240_000);
  const native = nativeVariants(VCF, FILTER);
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  context.on("request", (request) => requests.push(request.url()));
  const sockets: string[] = [];
  page.on("websocket", (socket) => sockets.push(socket.url()));

  const main = await openVariants(page);
  await loadFile(main);
  await expect(main.getByTestId("variants-loaded")).toBeVisible({ timeout: 120_000 });

  await main.getByRole("tab", { name: "Export VCF" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), main.getByRole("button", { name: "Export VCF" }).click()]);
  expect(download.suggestedFilename()).toBe("synapse_variants.vcf");
  const saved = await readFile((await download.path())!, "utf-8");
  expect(saved).toBe(native.vcf);
  await expect(main.getByTestId("variants-exported")).toContainText("synapse_variants.vcf");

  await main.getByRole("tab", { name: "Export TSV" }).click();
  const [tsv] = await Promise.all([page.waitForEvent("download"), main.getByRole("button", { name: "Export TSV" }).click()]);
  expect(tsv.suggestedFilename()).toBe("synapse_variants.tsv");
  expect(await readFile((await tsv.path())!, "utf-8")).toBe(native.tsv);
  await axe(page);

  // Edge's own download bubble loads edge:// pages into the same context: browser UI, not requests of the page.
  const foreign = requests.filter((url) => /^(https?|wss?|ftp):/.test(url) && new URL(url).origin !== origin);
  expect(foreign).toEqual([]);
  expect(sockets).toEqual([]);
});

test("a .vcf.gz pick shows the engine's ERROR unchanged; Self-Test shows the engine's N/N line", async ({ page }) => {
  test.setTimeout(240_000);
  const native = nativeVariants(VCF, FILTER);
  const main = await openVariants(page);
  await main.getByLabel("VCF file").setInputFiles({ name: "calls.vcf.gz", mimeType: "application/gzip", buffer: Buffer.from([0x1f, 0x8b, 0x08]) });
  await main.getByRole("button", { name: "Load VCF" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Unzip the .vcf.gz file first; the web app reads uncompressed VCF text." })).toBeVisible({ timeout: 120_000 });

  await main.getByRole("tab", { name: "Self-Test" }).click();
  await main.getByRole("button", { name: "Run self-test" }).click();
  await expect(main.getByText(`${native.self_test.passed}/${native.self_test.total} tests passed.`)).toBeVisible({ timeout: 120_000 });
  await expect(main.getByTestId("self-test").getByRole("listitem")).toHaveCount(native.self_test.total);
  await axe(page);
});
