// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { nativeEngine } from "./native";

// The VCF and the expected findings come from the native engine: it designs primers on pUC19 for target 380-480 (396-447
// gives no pair), reads the first pair's binding features (`api.binding_features`), puts one variant on the first base
// of the first primer's 3' window and checks it with `api.cross_check_variants`. Nothing is typed by hand.
const CONTIG = "plasmid1";
const NATIVE = String.raw`
import json
from analyses.primer import target_interval
from analyses.variant_analysis import parse_vcf, synchronize_variant_fields
from core import api
record = api.load_records("data/examples/pUC19.fasta")[0]
start, end = target_interval(record.length, 380, 480)
result = api.design_primers(record, start, end)
position = api.binding_features("primer", result.data, top_n=5)[0]["critical"][0]
ref = record.sequence[position - 1]
alt = "A" if ref != "A" else "C"
vcf = "##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n" + f"{sys.argv[1]}\t{position}\t.\t{ref}\t{alt}\t50\tPASS\t.\n"
variants = synchronize_variant_fields(parse_vcf(vcf)[0])
findings = api.cross_check_variants(result, variants, chromosome=sys.argv[1], top_n=5)
print(json.dumps({"vcf": vcf, "findings": findings, "variants": len(variants)}))
`.replace("import json", "import json, sys");

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
}

test("a variant in the first primer's 3' window is listed with the engine's severity, only once the contig is mapped", async ({ page }) => {
  test.setTimeout(300_000);
  const native = nativeEngine<{ vcf: string; findings: any[]; variants: number }>(NATIVE, CONTIG);
  expect(native.findings.length).toBeGreaterThan(0);
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });

  // Design first: without a mapped contig there is no section.
  await page.getByRole("link", { name: "Primer design" }).click();
  const main = page.locator("main");
  const form = main.getByRole("form", { name: "Primer design settings" });
  await expect(form.getByLabel("Na+ / salt (mM)")).not.toHaveValue("");
  await form.getByLabel("Target region").fill("380–480");
  await form.getByRole("button", { name: "Design primers" }).click();
  await expect(main.getByRole("table", { name: "Ranked primer pairs" })).toBeVisible({ timeout: 120_000 });
  await expect(main.getByTestId("binding-variants")).toHaveCount(0);

  // Load the VCF and map its contig onto pUC19.
  await page.getByRole("link", { name: "Mutation & variants" }).click();
  await main.getByRole("button", { name: "Variant Analysis" }).click();
  await main.getByLabel("VCF file").setInputFiles({ name: "binding.vcf", mimeType: "text/plain", buffer: Buffer.from(native.vcf) });
  await main.getByRole("button", { name: "Load VCF" }).click();
  await expect(main.getByTestId("variants-loaded")).toBeVisible({ timeout: 120_000 });
  await main.getByRole("tab", { name: "Normalize Variants" }).click();
  const normalize = main.getByRole("form", { name: "Normalize Variants" });
  await normalize.getByLabel("Contig to map onto the loaded sequence").selectOption(CONTIG);
  await normalize.getByRole("button", { name: "Normalize variants" }).click();
  await expect(main.getByTestId("variants-normalized")).toBeVisible({ timeout: 60_000 });

  // Back on the primer design (the result is still the current one): the section appears.
  await page.getByRole("link", { name: "Primer design" }).click();
  const section = main.getByTestId("binding-variants");
  await expect(section).toBeVisible({ timeout: 60_000 });
  await expect(section.getByRole("heading", { name: "Variants in binding sites" })).toBeVisible();
  await expect(section.getByTestId("binding-contig")).toHaveText(CONTIG);
  await expect(section).toContainText("Designs checked");
  await expect(section).toContainText("top 5 primer pairs");
  const rows = section.getByTestId("binding-finding");
  await expect(rows).toHaveCount(native.findings.length);
  for (const [i, finding] of native.findings.entries()) {
    await expect(rows.nth(i).locator("td").nth(0)).toHaveText(finding.feature);
    await expect(rows.nth(i).getByTestId("finding-variant")).toHaveText(`${finding.position.toLocaleString("en-US")} ${finding.reference}>${finding.alternative}`);
    await expect(rows.nth(i).getByTestId("finding-severity")).toHaveText(finding.severity);
    await expect(rows.nth(i).locator("td").nth(3)).toHaveText(finding.region);
  }
  expect(native.findings.some((f) => f.severity === "HIGH")).toBe(true);
  await expect(section).toContainText("A variant in a binding site can reduce binding or cutting; HIGH means the primer's 3' end or the guide's seed or PAM.");
  await axe(page);
});
