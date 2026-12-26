// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { nativeTutorial } from "./native";

// The user guide's whole pUC19 tutorial (docs/USER_GUIDE.md section 5, steps 1 to 7) in one browser session, with the
// sidebar names of the web app. Step 6 uses the target 380-480 (ruling R20: 396-447, pUC19's multiple cloning site, 52 bp, gives no pair). The
// expected report comes from a native pipeline built with the same core.api calls.
const PUC19 = fileURLToPath(new URL("../../../data/examples/pUC19.fasta", import.meta.url));
const NATIVE = nativeTutorial(PUC19, "pUC19.fasta");

function stripped(report: any) {
  const copy = JSON.parse(JSON.stringify(report));
  delete copy.generated_at;
  delete copy.software.python_version;
  delete copy.software.platform;
  // Each entry also names the Python that ran it: Pyodide's in the browser, the native one here.
  for (const entry of copy.analyses) {
    delete entry.created_at;
    delete entry.python_version;
  }
  return copy;
}

async function go(page: Page, name: string, exact = false) {
  await page.getByRole("link", { name, exact }).click();
}

test("the guide's pUC19 tutorial, steps 1 to 7, ends in a report that equals the native one", async ({ page, context, baseURL }) => {
  test.setTimeout(480_000);
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  context.on("request", (request) => requests.push(request.url()));
  const main = page.locator("main");

  // Step 1: the overview opens by itself.
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(main.getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  await expect(main.getByTestId("kpi-cards").getByText("50.63 %", { exact: true })).toBeVisible();

  // Step 2: ORFs, genetic code 11, select the 861 nt ORF on the minus strand, 1,626 to 2,486.
  await go(page, "ORFs");
  const orfForm = main.getByRole("form", { name: "Search settings" });
  await orfForm.getByLabel("Genetic code").selectOption("11");
  await orfForm.getByRole("button", { name: "Find ORFs" }).click();
  const orfRows = main.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr");
  await expect(orfRows).toHaveCount(17, { timeout: 60_000 });
  await orfRows.first().getByRole("button", { name: "Select" }).click();
  await expect(page.getByTestId("selected-orf-bar")).toContainText("1,626–2,486");

  // Step 3: RNA of the selected ORF.
  await go(page, "RNA", true);
  await expect(main.getByTestId("rna-source")).toHaveText("Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)", { timeout: 120_000 });

  // Step 4: the protein of the selected ORF.
  await go(page, "Protein", true);
  await expect(main.getByTestId("protein-source")).toHaveText("Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)", { timeout: 120_000 });

  // Step 5: EcoRI + HindIII on the circular record: two fragments, 51 and 2,635 bp.
  await go(page, "Restriction & cloning");
  const restriction = main.getByRole("form", { name: "Restriction settings" });
  await restriction.getByLabel("Enzymes", { exact: true }).fill("EcoRI,HindIII");
  await restriction.getByRole("button", { name: "Run analysis" }).click();
  await expect(main.getByTestId("restriction-source")).toContainText("Enzymes: EcoRI, HindIII", { timeout: 120_000 });
  await main.getByRole("tab", { name: "Digest & Gel Analysis" }).click();
  await restriction.getByRole("button", { name: "Run digest" }).click();
  const fragments = main.getByRole("table", { name: "Fragments" }).locator("tbody tr");
  await expect(fragments).toHaveCount(NATIVE.fragments.length, { timeout: 60_000 });
  expect(NATIVE.fragments).toEqual([51, 2635]);
  await expect(fragments.nth(0)).toContainText("51");
  await expect(fragments.nth(1)).toContainText("2,635");

  // Step 6: primers around 380 to 480.
  await go(page, "Primer design");
  const primer = main.getByRole("form", { name: "Primer design settings" });
  await expect(primer.getByLabel("Na+ / salt (mM)")).not.toHaveValue("");
  await primer.getByLabel("Target region").fill("380–480");
  await primer.getByRole("button", { name: "Design primers" }).click();
  await expect(main.getByRole("table", { name: "Ranked primer pairs" })).toBeVisible({ timeout: 120_000 });

  // Step 7: the session status lists what was stored, and the report holds every step.
  await go(page, "Reports & export");
  await expect(main.getByRole("heading", { name: "Reports & export", level: 1 })).toBeVisible();
  const header = main.getByTestId("status-sequence");
  await expect(header).toContainText("2,686 bp");
  await expect(header).toContainText(`${NATIVE.status.sequence_sha256.slice(0, 16)}...`);
  await expect(header).toContainText("pUC19.fasta");
  await expect(header).toContainText("Selected ORF");
  await expect(header).toContainText("#1");
  await expect(header).toContainText("Protein Source");
  for (const entry of NATIVE.status.analyses) {
    const row = main.getByTestId("status-analyses").locator(`tr[data-key="${entry.key}"]`);
    await expect(row.locator("th")).toHaveText(entry.label);
    await expect(row.locator("td")).toHaveText(entry.stored > 0 ? `COMPLETED (${entry.stored} stored)` : "NOT RUN");
  }
  expect(NATIVE.status.analyses.filter((e: any) => e.stored > 0).map((e: any) => e.key)).toEqual(
    ["sequence", "orf", "rna", "protein", "restriction", "primer"]);
  const found = await new AxeBuilder({ page }).analyze();
  expect(found.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);

  await main.getByRole("tab", { name: "Export Report" }).click();
  await expect(main.getByTestId("export-note")).toHaveText("Report of all results stored in this session; use .json (complete) or .md (summary).");
  const [markdown] = await Promise.all([page.waitForEvent("download"), main.getByRole("button", { name: "Download Markdown" }).click()]);
  expect(markdown.suggestedFilename()).toMatch(/^synapse_report_\d{8}_\d{6}\.md$/);
  const md = await readFile((await markdown.path())!, "utf-8");
  for (const heading of NATIVE.headings) expect(md).toContain(heading);
  expect(NATIVE.headings).toEqual(["### orf #1", "### primer #1", "### protein #1", "### restriction #1", "### rna #1", "### sequence #1"]);
  expect(md.trimEnd().endsWith(NATIVE.disclaimer)).toBe(true);
  await main.getByRole("button", { name: "Show preview" }).click();
  await expect(main.getByTestId("report-preview")).toContainText(NATIVE.disclaimer);

  const [json] = await Promise.all([page.waitForEvent("download"), main.getByRole("button", { name: "Download JSON" }).click()]);
  expect(json.suggestedFilename()).toMatch(/^synapse_report_\d{8}_\d{6}\.json$/);
  const text = await readFile((await json.path())!, "utf-8");
  expect(text.endsWith("}\n")).toBe(true);
  expect(stripped(JSON.parse(text))).toEqual(NATIVE.report);

  // Nothing left the page's own origin (Edge's download bubble loads edge:// pages into the same context).
  const foreign = requests.filter((url) => !/^(data|blob|edge|about|chrome):/.test(url) && new URL(url).origin !== origin);
  expect(foreign).toEqual([]);
});
