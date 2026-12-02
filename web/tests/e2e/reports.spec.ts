// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { nativeEngine } from "./native";

// Reports & export, and the per-result JSON of the method box. Expected values come from the engine (a native run
// of the same core.api calls: the protein of pUC19 ORF 1, genetic code 11).
const PUC19 = fileURLToPath(new URL("../../../data/examples/pUC19.fasta", import.meta.url));
const NATIVE = nativeEngine(
  `
import json, sys
from core import api
from core.pipeline import create_pipeline
from core.report import build_analysis_report
record = api.load_records(sys.argv[1])[0]
record.source_path = "pUC19.fasta"
orfs = api.find_orfs(record, genetic_code=11)
raw = orfs.data["orfs"][0]
raw["search_parameters"] = dict(orfs.data.get("parameters", {}))
protein = api.analyze_protein_from_cds(raw, sequence_type="DNA")
pipeline = create_pipeline(record.sequence, record.description or record.identifier, 0, record.topology)
pipeline.attach_record(record)
pipeline.store_result(protein)
report = json.loads(json.dumps(build_analysis_report(pipeline)))
report.pop("generated_at")
report["software"].pop("python_version")
report["software"].pop("platform")
for entry in report["analyses"]:
    entry.pop("created_at")
    entry.pop("python_version")
print(json.dumps({"report": report}))
`,
  PUC19,
);

async function openPuc19(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

test("the protein result downloads as a JSON report of that one result; the session status follows the session", async ({ page, context, baseURL }) => {
  test.setTimeout(300_000);
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  context.on("request", (request) => requests.push(request.url()));
  const main = page.locator("main");
  await openPuc19(page);

  // Before any ORF: the sequence overview only; the protein needs a selected ORF.
  await page.getByRole("link", { name: "Reports & export" }).click();
  const analyses = main.getByTestId("status-analyses");
  await expect(analyses.locator('tr[data-key="sequence"] td')).toHaveText("COMPLETED (1 stored)");
  await expect(analyses.locator('tr[data-key="protein"] td')).toHaveText("NOT RUN");
  await expect(main.getByTestId("status-sequence")).not.toContainText("Selected ORF");
  await axe(page);

  await page.getByRole("link", { name: "ORFs" }).click();
  const form = main.getByRole("form", { name: "Search settings" });
  await form.getByLabel("Genetic code").selectOption("11");
  await form.getByRole("button", { name: "Find ORFs" }).click();
  const rows = main.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr");
  await expect(rows).toHaveCount(17, { timeout: 60_000 });
  await rows.first().getByRole("button", { name: "Select" }).click();
  await expect(page.getByTestId("selected-orf-bar")).toContainText("1,626–2,486");
  await page.getByRole("link", { name: "Protein", exact: true }).click();
  await expect(main.getByTestId("protein-source")).toHaveText("Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)", { timeout: 120_000 });

  const method = main.locator("details.method");
  const [download] = await Promise.all([page.waitForEvent("download"), method.getByRole("button", { name: "Download result (JSON)" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^synapse_protein_\d{8}_\d{6}\.json$/);
  const report = JSON.parse(await readFile((await download.path())!, "utf-8"));
  expect(report.analysis_count).toBe(1);
  expect(report.analyses.map((entry: any) => entry.module)).toEqual(["protein"]);
  delete report.generated_at;
  delete report.software.python_version;
  delete report.software.platform;
  for (const entry of report.analyses) {
    delete entry.created_at;
    delete entry.python_version; // Pyodide's Python in the browser, the native one in the expected report
  }
  // The page's report holds the protein only (no other result); its input section is the session report's.
  expect(report).toEqual(NATIVE.report);

  // The status shows the protein and its source.
  await page.getByRole("link", { name: "Reports & export" }).click();
  await expect(analyses.locator('tr[data-key="protein"] td')).toHaveText("COMPLETED (1 stored)");
  await expect(main.getByTestId("status-sequence")).toContainText("Protein Source");
  await expect(main.getByTestId("status-sequence")).toContainText("Selected ORF");
  await main.getByRole("tab", { name: "Export Report" }).click();
  // The preview is built on a click only.
  await expect(main.getByTestId("report-preview")).toHaveCount(0);
  await main.getByRole("button", { name: "Show preview" }).click();
  await expect(main.getByTestId("report-preview")).toContainText("### protein #1");
  await axe(page);

  const foreign = requests.filter((url) => !/^(data|blob|edge|about|chrome):/.test(url) && new URL(url).origin !== origin);
  expect(foreign).toEqual([]);
});
