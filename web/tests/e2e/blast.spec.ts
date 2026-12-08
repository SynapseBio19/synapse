// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { nativeBlast } from "./native";
import { startRelay, startStandins, type Relay, type Standins } from "./net-standins";

// Expected values come from the engine: `nativeBlast` runs the bridge's own calls natively over the same recordings
// the stand-ins serve. The page reaches NCBI's stand-in through the relay's development server (fixed ports 4392 and
// 4393, baked into the test build). A fresh relay (its own limits, its own fake clock) starts for every test. The job
// loop runs in the page, so the page's time moves with Playwright's `page.clock` and the relay's with `/__advance`.
const PUC19 = fileURLToPath(new URL("../../../data/examples/pUC19.fasta", import.meta.url));
const PROGRAM = "blastn";
const DATABASE = "refseq_genomic";
const EXPIRED = "EXPIRED001";
const CONSENT =
  "The query sequence will be sent to NCBI (blast.ncbi.nlm.nih.gov) and processed on NCBI servers. Do not submit confidential or unpublished sequences unless this is acceptable.";
const TABS = [
  "Run BLAST Search", "Resume Search by Request ID", "Result Summary", "Hit Detail & Alignment", "Evidence Profile",
  "Taxonomic Overview", "Compare BLAST Runs", "Export Results", "Full BLAST Report", "BLAST Self-Test", "Supported Programs & Databases",
];

test.describe.configure({ mode: "serial" });

let standins: Standins;
let relay: Relay;
test.beforeAll(async () => {
  standins = await startStandins();
});
test.afterAll(async () => {
  await standins.close();
});
test.beforeEach(async () => {
  standins.resetNcbi();
  relay = await startRelay();
});
test.afterEach(async () => {
  await relay.close();
});

/** The two time stamps of the run's metadata are the moments of the run; everything else must be equal. */
const stable = (text: string) => text.replace(/"(submitted|completed)_at_utc": "[^"]*"/g, '"$1_at_utc": "-"');

const native = nativeBlast(PUC19, PROGRAM, DATABASE, EXPIRED);

async function openPuc19(page: Page) {
  await page.clock.install({ time: Date.now() });
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
}

async function openBlast(page: Page) {
  await page.getByRole("link", { name: "BLAST (NCBI)" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "BLAST (NCBI)", level: 1 })).toBeVisible();
  const form = main.getByRole("form", { name: "BLAST search settings" });
  await expect(form.getByTestId("blast-query")).toContainText(native.query.name, { timeout: 30_000 });
  return { main, form };
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
}

async function fill(form: Locator) {
  await form.getByLabel("Program").selectOption(PROGRAM);
  await form.getByLabel("NCBI database").selectOption(DATABASE);
}

/** Opens the dialog and confirms it: the only moment the query leaves the page. */
async function send(page: Page, form: Locator) {
  await form.getByRole("button", { name: "Review and send" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Send this query to NCBI" }).click();
}

/** Moves both clocks: the relay's (its limits) first, then the page's (the job loop's timers). */
/** The BLAST jobs the autosave holds in IndexedDB, as "<RID> <state>". */
function storedJobs(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const open = indexedDB.open("synapse");
        open.onsuccess = () => {
          const get = open.result.transaction("session").objectStore("session").get("current");
          get.onsuccess = () =>
            resolve((get.result?.blast_jobs ?? []).map((job: { rid: string; state: string }) => `${job.rid} ${job.state}`));
          get.onerror = () => resolve([]);
        };
        open.onerror = () => resolve([]);
      }),
  );
}

async function wait(page: Page, ms: number) {
  await relay.advance(ms);
  await page.clock.runFor(ms);
}

test("a pUC19 search: nothing is sent before the dialog's button; the request ID, WAITING and READY; the engine's hits, detail, evidence, taxonomy, report and exports", async ({ page }, info) => {
  test.setTimeout(600_000);
  await openPuc19(page);
  const { main, form } = await openBlast(page);
  await expect(main.getByRole("tab")).toHaveText(TABS);
  await expect(page.getByRole("region", { name: "In the terminal version" }).getByRole("listitem")).toHaveText(["Local BLAST+", "BLAST Database Manager", "Database Status"]);
  await fill(form);
  await expect(form.getByLabel("E-value threshold")).toHaveValue(String(native.options.defaults.evalue));
  await expect(form.getByLabel("Maximum hits")).toHaveValue(String(native.options.defaults.max_target_seqs));
  await expect(main.getByTestId("evalue-help")).toContainText("The E-value is the number of hits this good expected by chance");
  await axe(page);

  await form.getByRole("button", { name: "Review and send" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText(CONSENT)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Send this query to NCBI" })).toBeVisible();
  await axe(page);
  expect(standins.ncbiCalls().total).toBe(0);
  await dialog.getByRole("button", { name: "Send this query to NCBI" }).click();

  // The request ID of the recording; the Put request carried the query; the job waits NCBI's estimate (67 s, in the page's time).
  await expect(main.getByTestId("blast-rid")).toHaveText(native.rid, { timeout: 60_000 });
  expect(standins.ncbiCalls()).toMatchObject({ put: 1, status: 0 });
  await expect(main.getByTestId("blast-state")).toHaveText("Waiting for NCBI");
  await expect(main.getByTestId("blast-next")).toHaveText(/^\d\d:\d\d:\d\d UTC$/);
  await axe(page);
  await wait(page, native.rtoe * 1000);
  await expect(main.getByTestId("blast-ncbi-status")).toHaveText("WAITING", { timeout: 60_000 });
  expect(standins.ncbiCalls().status).toBe(1);
  await wait(page, 60_000);

  // READY: the result is collected and shown as the engine's own.
  const kpis = main.getByTestId("blast-kpis");
  await expect(kpis).toBeVisible({ timeout: 60_000 });
  await expect(main.getByTestId("blast-state")).toHaveText("Finished");
  expect(standins.ncbiCalls()).toMatchObject({ put: 1, status: 2, xml: 1 });
  await expect(kpis).toContainText(native.rid);
  await expect(kpis).toContainText(String(native.summary.hit_count));
  const row = main.getByTestId("blast-hit-row").first();
  const first = native.hits[0];
  await expect(row.getByRole("cell")).toHaveText([first.accession, first.identity, first.coverage, first.evalue, first.bit_score, first.band, "Detail"]);
  await expect(main.getByTestId("blast-hit-count")).toHaveText(`${native.hits.length} of ${native.hits.length} shown`);
  for (const limitation of native.limitations) await expect(main.getByText(limitation)).toBeVisible();
  await axe(page);

  // The hit detail has the engine's alignment text.
  await row.getByRole("button", { name: "Hit detail 1" }).click();
  await expect(main.getByTestId("blast-hit-facts")).toContainText(native.detail.definition);
  await expect(main.getByTestId("blast-hit-facts")).toContainText(native.detail.taxonomy_source);
  expect(await main.getByLabel("Alignment of HSP 1").textContent()).toBe(native.detail.alignments[0]);
  await axe(page);

  await main.getByRole("tab", { name: "Evidence Profile" }).click();
  await expect(main.getByTestId("blast-evidence")).toContainText(first.band);
  await expect(main.getByTestId("blast-evidence")).toContainText(`E-value ${first.evalue}`);
  await axe(page);
  await main.getByRole("tab", { name: "Taxonomic Overview" }).click();
  await expect(main.getByTestId("blast-taxonomy")).toContainText(`Hits analyzed${native.summary.hit_count}`);
  await main.getByRole("tab", { name: "Compare BLAST Runs" }).click();
  await expect(main.getByText(native.options.texts.compare_needs_second_run)).toBeVisible();
  await axe(page);

  // The report and the exports are the engine's texts, byte for byte.
  await main.getByRole("tab", { name: "Full BLAST Report" }).click();
  await main.getByRole("button", { name: "Show the full report" }).click();
  expect(stable((await main.getByTestId("blast-report").textContent())!)).toBe(stable(native.txt));
  await axe(page);
  await main.getByRole("tab", { name: "Export Results" }).click();
  const group = main.getByRole("group", { name: "Export the result" });
  for (const [label, fmt, expected] of [["CSV", "csv", native.csv], ["JSON", "json", native.json], ["Text", "txt", native.txt]] as const) {
    const downloading = page.waitForEvent("download");
    await group.getByRole("button", { name: label }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(new RegExp(`^synapse_blast_\\d{8}_\\d{6}\\.${fmt}$`));
    expect(stable(readFileSync((await download.path())!, "utf-8"))).toBe(stable(expected));
  }

  // The self-test shows the engine's per-check results in its order; a check that fails in the browser is shown as FAIL.
  await main.getByRole("tab", { name: "BLAST Self-Test" }).click();
  await main.getByRole("button", { name: "Run BLAST Self-Test" }).click();
  const checks = main.getByTestId("selftest").getByRole("listitem");
  await expect(checks).toHaveCount(native.selftest.total, { timeout: 120_000 });
  const shown = await checks.allTextContents();
  expect(shown.map((text) => text.replace(/^(PASS|FAIL)\s+/, "").split(":")[0])).toEqual(native.selftest.tests.map((t: { name: string }) => t.name));
  const failing = shown.filter((text) => text.startsWith("FAIL"));
  info.annotations.push({ type: "self-test failures in the browser", description: failing.join(" || ") || "none" });
  await expect(main.getByTestId("selftest-total")).toHaveText(`${native.selftest.total - failing.length} of ${native.selftest.total} checks passed`);
  await axe(page);

  await main.getByRole("tab", { name: "Supported Programs & Databases" }).click();
  await expect(main.getByRole("table", { name: "Programs" }).getByRole("row")).toHaveCount(native.options.programs.length + 1);
  await expect(main.getByRole("table", { name: "Remote databases" }).getByRole("row")).toHaveCount(native.options.remote_databases.length + 1);
  await axe(page);
});

test("an expired request ID shows the engine's ERROR sentence; resuming sends only the request ID", async ({ page }) => {
  test.setTimeout(300_000);
  await openPuc19(page);
  const { main } = await openBlast(page);
  await main.getByRole("tab", { name: "Resume Search by Request ID" }).click();
  const form = main.getByRole("form", { name: "Resume a BLAST search" });
  await expect(form).toContainText(native.options.texts.resume_notice);
  await form.getByLabel("Request ID (RID)").fill(EXPIRED);
  await axe(page);
  await form.getByRole("button", { name: "Resume search" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText(`Contact NCBI for request ${EXPIRED}?`)).toBeVisible();
  await axe(page);
  expect(standins.ncbiCalls().total).toBe(0);
  await dialog.getByRole("button", { name: "Contact NCBI" }).click();

  await expect(main.getByTestId("blast-job").locator(".notice")).toContainText(native.unknown_message, { timeout: 60_000 });
  await expect(main.getByTestId("blast-job").locator(".notice")).toContainText("ERROR");
  await expect(main.getByTestId("blast-state")).toHaveText("Failed");
  await axe(page);
  // What NCBI received: status requests carrying the request ID, and no query, program, database or sequence.
  const forms = standins.ncbiCalls().forms;
  expect(forms.length).toBeGreaterThan(0);
  for (const received of forms) {
    expect(received.CMD).toBe("Get");
    expect(received.RID).toBe(EXPIRED);
    for (const key of ["QUERY", "PROGRAM", "DATABASE", "HITLIST_SIZE", "EXPECT"]) expect(Object.keys(received)).not.toContain(key);
    for (const value of Object.values(received)) expect(value.length).toBeLessThan(80);
  }
  expect(standins.ncbiCalls().put).toBe(0);
});

test("a relay answer 429 shows the busy text and the search is submitted again after the wait", async ({ page }) => {
  test.setTimeout(300_000);
  await openPuc19(page);
  const { main, form } = await openBlast(page);
  await fill(form);
  await send(page, form);
  await expect(main.getByTestId("blast-rid")).toHaveText(native.rid, { timeout: 60_000 });
  // The relay allows one submission per 10 seconds: the second one is asked to wait.
  await send(page, form);
  const busy = main.getByTestId("blast-busy");
  await expect(busy).toHaveText("NCBI searches are busy; trying again in 1 minute", { timeout: 60_000 });
  await axe(page);
  expect(standins.ncbiCalls().put).toBe(1);
  await wait(page, 11_000);
  await expect(busy).toHaveCount(0, { timeout: 60_000 });
  expect(standins.ncbiCalls().put).toBe(2);
});

test("a reload while a search is waiting resumes it; only the request ID is sent again", async ({ page }) => {
  test.setTimeout(600_000);
  await openPuc19(page);
  const { main, form } = await openBlast(page);
  await fill(form);
  await send(page, form);
  await expect(main.getByTestId("blast-rid")).toHaveText(native.rid, { timeout: 60_000 });
  // The autosave is debounced: wait until IndexedDB holds the search.
  await expect.poll(() => storedJobs(page), { timeout: 30_000 }).toEqual([`${native.rid} WAITING`]);
  const putsBefore = standins.ncbiCalls().put;

  await page.reload();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(`Checking NCBI again for BLAST request ID ${native.rid}. Only the request ID is sent.`)).toBeVisible({ timeout: 60_000 });
  await page.getByRole("link", { name: "BLAST (NCBI)" }).click();
  await expect(main.getByTestId("blast-rid")).toHaveText(native.rid);
  await expect(main.getByTestId("blast-state")).toHaveText("Waiting for NCBI");
  await wait(page, native.rtoe * 1000 + 5_000);
  await expect(main.getByTestId("blast-ncbi-status")).toHaveText("WAITING", { timeout: 60_000 });
  await wait(page, 60_000);
  await expect(main.getByTestId("blast-kpis")).toBeVisible({ timeout: 60_000 });
  await expect(main.getByTestId("blast-hit-row").first().getByRole("cell").first()).toHaveText(native.hits[0].accession);
  // After the reload the stand-in received no new submission, only requests with the request ID.
  expect(standins.ncbiCalls().put).toBe(putsBefore);
  for (const received of standins.ncbiCalls().forms.filter((_, index) => index >= putsBefore)) {
    expect(received.RID).toBe(native.rid);
    expect(Object.keys(received)).not.toContain("QUERY");
  }
  // A finished result is not kept across a reload: "Collect again" fetches it. Reload only once the debounced
  // autosave holds the finished job (on a slow machine a reload could otherwise restore the earlier WAITING state).
  await expect.poll(() => storedJobs(page), { timeout: 30_000 }).toEqual([`${native.rid} DONE`]);
  await page.reload();
  await expect(page.getByText("2,686 bp", { exact: true }).first()).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "BLAST (NCBI)" }).click();
  await expect(main.getByTestId("blast-state")).toHaveText("Finished", { timeout: 30_000 });
  await main.getByRole("button", { name: "Collect again" }).click();
  await expect(main.getByTestId("blast-kpis")).toBeVisible({ timeout: 60_000 });
});

test("a fourth result fetch within the hour is answered 429: the job shows the busy text", async ({ page }) => {
  test.setTimeout(300_000);
  await openPuc19(page);
  const { main, form } = await openBlast(page);
  await fill(form);
  await send(page, form);
  await expect(main.getByTestId("blast-rid")).toHaveText(native.rid, { timeout: 60_000 });
  await wait(page, native.rtoe * 1000);
  await expect(main.getByTestId("blast-ncbi-status")).toHaveText("WAITING", { timeout: 60_000 });
  await wait(page, 60_000);
  await expect(main.getByTestId("blast-kpis")).toBeVisible({ timeout: 60_000 });
  expect(standins.ncbiCalls().xml).toBe(1);
  // The relay allows three result fetches per request ID and hour: two more succeed, the next is asked to wait.
  for (const fetched of [2, 3]) {
    await main.getByRole("button", { name: "Collect again" }).click();
    await expect.poll(() => standins.ncbiCalls().xml, { timeout: 60_000 }).toBe(fetched);
    await expect(main.getByTestId("blast-state")).toHaveText("Finished", { timeout: 60_000 });
  }
  await main.getByRole("button", { name: "Collect again" }).click();
  await expect(main.getByTestId("blast-job-busy")).toHaveText(/^NCBI searches are busy; trying again in \d+ minutes?$/, { timeout: 60_000 });
  expect(standins.ncbiCalls().xml).toBe(3);
  await axe(page);
});
