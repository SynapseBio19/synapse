// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

async function openPuc19Orfs(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "ORFs" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "ORFs", level: 1 })).toBeVisible();
  const form = main.getByRole("form", { name: "Search settings" });
  await form.getByLabel("Genetic code").selectOption("11");
  await form.getByRole("button", { name: "Find ORFs" }).click();
  const kpis = main.getByTestId("orf-kpis");
  await expect(kpis.locator(".kpi", { hasText: "Genetic code" })).toContainText("11", { timeout: 60_000 });
  return main;
}

function kpi(main: ReturnType<Page["locator"]>, label: string) {
  return main.getByTestId("orf-kpis").locator(".kpi", { hasText: label }).locator(".v");
}

test("tutorial step 2: pUC19 with genetic code 11 — KPIs, table, origin, selection and CSV", async ({ page }, info) => {
  test.setTimeout(180_000);
  const main = await openPuc19Orfs(page);
  await expect(kpi(main, "ORFs found")).toHaveText("17");
  await expect(kpi(main, "Longest ORF")).toHaveText("861 bp");
  await expect(kpi(main, "Genetic code")).toHaveText("11");
  await expect(kpi(main, "GC content")).toHaveText("50.63 %");
  await expect(kpi(main, "Topology")).toHaveText("circular");
  await expect(main.getByText("Circular sequence: ORFs across the origin are included. It has no ends, so there are no partial ORFs.")).toBeVisible();

  const table = main.getByRole("table", { name: "Detected ORFs" });
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(17);
  const first = await rows.first().locator("td").allTextContents();
  expect(first.slice(1, 8).map((t) => t.trim()).join(" ")).toBe("−3 1,626 2,486 861 286 ATG/TAA Complete");

  // The ORF 2,641–35 crosses the origin: marked in the table, two segments in the linear map.
  const wrapping = rows.filter({ has: page.locator("td", { hasText: /^2,641$/ }) });
  await expect(wrapping).toHaveCount(1);
  await expect(wrapping).toContainText("crosses origin");
  await expect(wrapping.locator("td").nth(3)).toContainText("35");
  const mapOrf = main.getByRole("button", { name: "ORF 16, +1, 2,641–35, 81 bp" });
  await expect(mapOrf).toHaveCount(1);
  await expect(mapOrf.locator("rect")).toHaveCount(2);

  // Select row 1: the bar shows 1-based coordinates.
  await rows.first().getByRole("button", { name: "Select" }).click();
  const bar = page.getByTestId("selected-orf-bar");
  await expect(bar).toContainText("1,626–2,486 · 861 bp · 286 aa · genetic code 11");
  await expect(bar).toContainText("Selected ORF: ORF 1 · − strand · 1,626–2,486");
  await expect(bar).toContainText("feeds RNA and Protein");
  await expect(rows.first()).toContainText("Selected");
  await expect(main.getByRole("button", { name: "ORF 1, −3, 1,626–2,486, 861 bp" })).toHaveAttribute("aria-pressed", "true");

  // Selecting from the map by keyboard.
  await mapOrf.focus();
  await page.keyboard.press("Enter");
  await expect(bar).toContainText("ORF 16 · + strand · 2,641–35 · 81 bp · 26 aa · genetic code 11");
  await rows.first().getByRole("button", { name: "Select" }).click();
  await expect(bar).toContainText("ORF 1 ·");

  // CSV export: the downloaded file, 1-based coordinates.
  const download = page.waitForEvent("download");
  await main.getByRole("button", { name: "CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
  const path = info.outputPath("orfs.csv");
  await file.saveAs(path);
  const lines = readFileSync(path, "utf8").split("\n");
  expect(lines[0]).toBe("rank,strand,frame,start,end,crosses_origin,length_bp,length_aa,start_codon,stop_codon,genetic_code,status");
  expect(lines[1].startsWith("1,-,-3,1626,2486,false,861,286,ATG,TAA,11,")).toBe(true);
  expect(lines.filter((l) => l.startsWith("16,"))[0]).toBe("16,+,1,2641,35,true,81,26,ATG,TGA,11,Complete");
  expect(lines.filter((l) => l.length > 0)).toHaveLength(18);

  // Clear removes the selection.
  await bar.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByTestId("selected-orf-bar")).toHaveCount(0);
});

test("filter and sort work on the table; the circular map has one arc per ORF", async ({ page }) => {
  test.setTimeout(180_000);
  const main = await openPuc19Orfs(page);
  const rows = main.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr");
  await expect(rows).toHaveCount(17);
  await main.getByRole("searchbox", { name: "Filter ORFs" }).fill("TAG");
  await expect(rows).toHaveCount(3);
  await main.getByRole("searchbox", { name: "Filter ORFs" }).fill("");
  await main.getByLabel("Strand").selectOption("-");
  await expect(rows).toHaveCount(7);
  await main.getByLabel("Strand").selectOption("");
  await main.getByRole("button", { name: "Sort by start" }).click();
  await expect(rows.first().locator("td").nth(2)).toHaveText("16");
  await main.getByRole("button", { name: "Sort by start" }).click();
  await expect(rows.first().locator("td").nth(2)).toHaveText("2,652");

  await main.getByRole("button", { name: "Circular map" }).click();
  const circle = main.getByRole("group", { name: "Circular ORF map of L09137.2" });
  await expect(circle).toBeVisible();
  await expect(circle.locator('path[role="button"]')).toHaveCount(17);
  await expect(circle.getByRole("button", { name: "ORF 16, +1, 2,641–35, 81 bp" })).toHaveCount(1);
  // A click on the arc itself (the middle of its bounding box is inside the ring, not on the arc).
  const arc = circle.getByRole("button", { name: "ORF 1, −3, 1,626–2,486, 861 bp" });
  const point = await arc.evaluate((el) => {
    const path = el as SVGPathElement;
    const p = path.getPointAtLength(path.getTotalLength() / 2);
    const m = path.getScreenCTM()!;
    return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f };
  });
  await page.mouse.click(point.x, point.y);
  await expect(page.getByTestId("selected-orf-bar")).toContainText("1,626–2,486");
  await expect(arc).toHaveAttribute("aria-pressed", "true");
});

test("the ORF screen has no serious or critical axe violations (linear and circular view)", async ({ page }) => {
  test.setTimeout(180_000);
  const main = await openPuc19Orfs(page);
  await main.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr").first().getByRole("button", { name: "Select" }).click();
  await expect(page.getByTestId("selected-orf-bar")).toBeVisible();
  const scan = async () =>
    (await new AxeBuilder({ page }).analyze()).violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`);
  expect(await scan()).toEqual([]);
  await main.getByRole("button", { name: "Circular map" }).click();
  await expect(main.getByRole("group", { name: "Circular ORF map of L09137.2" })).toBeVisible();
  expect(await scan()).toEqual([]);
});

test("more than 500 ORFs: the table pages through the bridge beyond the first 500", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("/app?test=1");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 30_000 });
  const text = await page.evaluate(() => {
    let seed = 99;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const parts: string[] = [];
    for (let i = 0; i < 100_000; i += 1) parts.push("ACGT"[Math.floor(rand() * 4)]);
    return [">random100k", parts.join(""), ""].join(String.fromCharCode(10));
  });
  await page.evaluate((t) => (window as any).__session.loadText("random100k.fasta", t), text);
  const main = page.locator("main");
  await expect(main.getByTestId("kpi-cards").getByText("100,000 bp")).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "ORFs" }).click();
  // Opening the module runs the search with the engine defaults.
  await expect(kpi(main, "Genetic code")).toHaveText("1", { timeout: 90_000 });
  const total = await page.evaluate(() => (window as any).__session.results.orfs.data.orf_total as number);
  expect(total).toBeGreaterThan(500);
  expect(await page.evaluate(() => (window as any).__session.results.orfs.data.orfs.length)).toBe(500);
  await expect(kpi(main, "ORFs found")).toHaveText(total.toLocaleString("en-US"));
  await main.getByRole("button", { name: "Last page" }).click();
  const rows = main.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr");
  await expect(rows.last().locator("td").first()).toHaveText(String(total), { timeout: 30_000 });
  await expect(main.getByText(new RegExp(`of ${total.toLocaleString("en-US")} ·`))).toBeVisible();
  // The CSV holds every ORF, not only the first 500.
  const download = page.waitForEvent("download");
  await main.getByRole("button", { name: "CSV" }).click();
  const csv = readFileSync(await (await download).path(), "utf8").split("\n").filter((l) => l.length > 0);
  expect(csv).toHaveLength(total + 1);
});

test("a protein record is not searched automatically; Find ORFs shows the engine's type error", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/app?test=1");
  await page.locator('input[type="file"]').setInputFiles({
    name: "prot.fasta",
    mimeType: "text/plain",
    buffer: Buffer.from(">prot1\nMKTAYIAKQRQISFVKSHFSRQLEERLGLIEVQAPILSRVGDGTQDNLSGAEKAVQVKVKALPDAQFEVV\n"),
  });
  await expect(page.getByRole("combobox", { name: "Record" }).locator("option")).toHaveCount(1, { timeout: 60_000 });
  await page.getByRole("link", { name: "ORFs" }).click();
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "ORFs", level: 1 })).toBeVisible();
  await expect(main.getByRole("form", { name: "Search settings" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__session.statusOf("orfs"))).toBe("idle");
  await main.getByRole("button", { name: "Find ORFs" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("ERROR");
  await expect(alert).toContainText("DNA or RNA");
});
