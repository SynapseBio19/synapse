// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { nativeLiterature } from "./native";
import { startStandins, type Standins } from "./net-standins";

// Expected values come from the engine: `nativeLiterature` runs the bridge's own calls natively over the same
// recordings the stand-ins serve. These specs start the stand-ins on their fixed ports and so must not run in
// parallel with another spec that does (one worker per spec file, and no other file starts them).
const PUC19 = fileURLToPath(new URL("../../../data/examples/pUC19.fasta", import.meta.url));
const QUERY = "pUC19 cloning vector";
const CONSENT = "The query will be sent to PubMed, Europe PMC and OpenAlex.";

test.describe.configure({ mode: "serial" });

let standins: Standins;
test.beforeAll(async () => {
  standins = await startStandins();
});
test.afterAll(async () => {
  await standins.close();
});
test.afterEach(() => {
  standins.delayLiterature(0);
  standins.failLiterature(null);
});

async function openPuc19(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
}

async function openLiterature(page: Page) {
  await page.getByRole("link", { name: "Literature" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Literature search", level: 1 })).toBeVisible();
  const form = main.getByRole("form", { name: "Literature search settings" });
  await expect(form.getByLabel("Search query")).not.toHaveValue("", { timeout: 30_000 });
  return { main, form };
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

async function search(page: Page, form: ReturnType<Page["locator"]>) {
  await form.getByLabel("Search query").fill(QUERY);
  await form.getByRole("button", { name: "Search literature" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText(CONSENT)).toBeVisible();
  await dialog.getByRole("button", { name: "Search" }).click();
}

test("a search over the recorded responses lists the engine's articles in its order; nothing is sent before the dialog's Search; RIS equals the engine's export", async ({ page }) => {
  test.setTimeout(300_000);
  const native = nativeLiterature(PUC19, QUERY);
  await openPuc19(page);
  const { main, form } = await openLiterature(page);
  await expect(main.getByRole("tab")).toHaveText(["New Literature Search", "Literature search results", "Data Sources & Scientific Limitations"]);
  // The suggestion of the selected record is shown and fills the box; it is not sent.
  await expect(main.getByTestId("suggestion")).toContainText(native.context.suggested_query);
  await expect(form.getByLabel("Search query")).toHaveValue(native.context.suggested_query);
  await axe(page);

  await form.getByLabel("Search query").fill(QUERY);
  await form.getByRole("button", { name: "Search literature" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText(CONSENT)).toBeVisible();
  await axe(page);
  expect(standins.literatureCalls()).toEqual([]);
  expect(await page.evaluate(() => (window as any).__network.started)).toBe(false);
  await dialog.getByRole("button", { name: "Search" }).click();

  const list = main.getByRole("list", { name: "Ranked articles" });
  await expect(list).toBeVisible({ timeout: 240_000 });
  expect(standins.literatureCalls().length).toBeGreaterThan(0);
  const shown = await list.getByRole("heading", { level: 3 }).allTextContents();
  expect(shown.slice(0, 3).map((t) => t.replace(/^\s*\d+\.\s*/, "").trim())).toEqual(native.titles.slice(0, 3));
  await expect(main.getByTestId("article-count")).toHaveText(`${native.titles.length} of ${native.titles.length} shown`);
  await expect(list.getByRole("listitem").first()).toContainText(`Relevance: ${native.relevance_text}`);
  expect(native.completeness_text).not.toBeNull();
  await expect(list.getByRole("listitem").first()).toContainText(`Metadata completeness: ${native.completeness_text}`);
  await expect(main.getByTestId("ranking-caution")).toHaveText("Rankings are a starting point for reading, not a judgement of quality.");
  // The engine's limitations of the result are shown beside the results.
  for (const limitation of native.limitations) await expect(main.getByText(limitation)).toBeVisible();
  const status = main.getByRole("table", { name: "Source status" });
  for (const [source, text] of Object.entries(native.source_status)) await expect(status.getByRole("row", { name: `${source} ${text}` })).toBeVisible();
  await expect(main.getByTestId("literature-kpis")).toContainText(String(native.unique));
  await axe(page);

  // The article detail is the engine's record.
  await main.getByRole("button", { name: "Article detail 1", exact: true }).click();
  await expect(main.getByTestId("article-facts")).toContainText(native.first.title);
  await expect(main.getByTestId("article-facts")).toContainText(`Relevance${native.relevance_text}`);
  await expect(main.getByText(native.labels.article_limitation)).toBeVisible();
  await axe(page);
  await main.getByRole("button", { name: "Back to results" }).click();

  // The RIS file is the engine's export, byte for byte.
  const downloading = page.waitForEvent("download");
  await main.getByRole("group", { name: "Export the search" }).getByRole("button", { name: "RIS" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^synapse_literature_\d{8}_\d{6}\.ris$/);
  expect(readFileSync((await download.path())!, "utf-8")).toBe(native.export);

  // The sources tab shows the engine's text.
  await main.getByRole("tab", { name: "Data Sources & Scientific Limitations" }).click();
  await expect(main.getByTestId("sources-info")).toContainText("PubMed, Europe PMC, OpenAlex, Crossref");
  await axe(page);
});

test("a provider that answers 503 is reported with the engine's status and error, and the other sources' articles stay", async ({ page }) => {
  test.setTimeout(300_000);
  const native = nativeLiterature(PUC19, QUERY, { failSearch: true });
  expect(native.source_status.pubmed).toBe("FAILED");
  standins.failLiterature("esearch.fcgi");
  await openPuc19(page);
  const { main, form } = await openLiterature(page);
  await search(page, form);
  const list = main.getByRole("list", { name: "Ranked articles" });
  await expect(list).toBeVisible({ timeout: 240_000 });
  const status = main.getByRole("table", { name: "Source status" });
  await expect(status.getByRole("row", { name: "pubmed FAILED" })).toBeVisible();
  for (const [source, text] of Object.entries(native.source_status)) await expect(status.getByRole("row", { name: `${source} ${text}` })).toBeVisible();
  for (const error of native.errors) await expect(main.getByText(error)).toBeVisible();
  const shown = await list.getByRole("heading", { level: 3 }).allTextContents();
  expect(shown.slice(0, 3).map((t) => t.replace(/^\s*\d+\.\s*/, "").trim())).toEqual(native.titles.slice(0, 3));
});

test("an analysis runs while a slow search is under way; Cancel restarts only the network worker and the session's results stay", async ({ page }) => {
  test.setTimeout(300_000);
  const native = nativeLiterature(PUC19, QUERY);
  standins.delayLiterature(20_000);
  await openPuc19(page);
  const { main, form } = await openLiterature(page);
  await search(page, form);
  const job = main.getByTestId("literature-job");
  await expect(job).toBeVisible();
  const restores = await page.evaluate(() => (window as any).__session.restores);

  // The analysis worker is free: an ORF search finishes while the search is waiting for the stand-in.
  await page.getByRole("link", { name: "ORFs" }).click();
  const orfForm = main.getByRole("form", { name: "Search settings" });
  await orfForm.getByLabel("Genetic code").selectOption("11");
  await orfForm.getByRole("button", { name: "Find ORFs" }).click();
  await expect(main.getByTestId("orf-kpis").locator(".kpi", { hasText: "ORFs found" }).locator(".v")).toHaveText("17", { timeout: 60_000 });

  await page.getByRole("link", { name: "Literature" }).click();
  await expect(main.getByTestId("literature-job")).toBeVisible();
  await main.getByTestId("literature-job").getByRole("button", { name: "Cancel" }).click();
  await expect(main.getByText("Cancelled. Run the analysis again when you are ready.")).toBeVisible({ timeout: 60_000 });
  await expect(main.getByTestId("literature-job")).toHaveCount(0);

  // The analysis session is untouched: no restore, its results and engine stay.
  expect(await page.evaluate(() => (window as any).__session.restores)).toBe(restores);
  expect(await page.evaluate(() => Object.keys((window as any).__session.results).sort())).toContain("orfs");
  expect(await page.evaluate(() => (window as any).__engine.status)).toBe("ready");

  // The network worker came back: the same search now answers.
  standins.delayLiterature(0);
  await search(page, form);
  const list = main.getByRole("list", { name: "Ranked articles" });
  await expect(list).toBeVisible({ timeout: 240_000 });
  const shown = await list.getByRole("heading", { level: 3 }).allTextContents();
  expect(shown.slice(0, 3).map((t) => t.replace(/^\s*\d+\.\s*/, "").trim())).toEqual(native.titles.slice(0, 3));
});
