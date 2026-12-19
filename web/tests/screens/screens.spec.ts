// SPDX-License-Identifier: AGPL-3.0-or-later
// `npm run screens`: real screenshots of the production build of the app for the public website (public/screens).
// Nothing is staged: the bundled pUC19 example is loaded and the modules are used as a visitor would use them. Allowed
// before a picture: waiting until the result is complete and the autosave label has settled, moving the pointer to a
// corner, scrolling to the part with the result, and Playwright's own option that hides the text caret.
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";

const OUT = process.env.SCREENS_OUT ?? fileURLToPath(new URL("../../public/screens/", import.meta.url));
const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const MAX_BYTES = 350 * 1024;
// Paths that may be dirty: the pictures and the manifest, this spec and its configuration (they do not change what the
// app shows), Playwright's output and what is never committed.
const NEVER_COMMITTED = /^(web\/public\/screens\/|web\/tests\/screens\/|web\/playwright\.screens\.config\.ts$|web\/test-results\/|\.claude\/|HANDOFF_NEXT_SESSION\.md$|Synapse_Website\/|\.superpowers\/)/;

const git = (...args: string[]): string => execFileSync("git", args, { cwd: REPO, encoding: "utf-8" }).trimEnd();

interface Entry {
  file: string; title: string; alt: string; module: string; input: string;
  synapseVersion: string; commit: string; date: string; viewport: string;
}

/** Scrolls the element to the top of the visible area. */
async function scrollTo(target: Locator): Promise<void> {
  await target.evaluate((el) => el.scrollIntoView({ block: "start" }));
}

async function shot(page: Page, file: string): Promise<void> {
  // The autosave label says "Saving…" for a moment after each change; the picture waits for the settled label.
  await expect(page.getByTestId("save-status")).toHaveText("Saved in this browser");
  await page.mouse.move(1430, 890); // the pointer rests in a corner, away from every control
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/${file}`, type: "jpeg", quality: 82, caret: "hide" });
  expect(statSync(`${OUT}/${file}`).size, `${file} size`).toBeLessThanOrEqual(MAX_BYTES);
}

const kpi = async (scope: Locator, label: string): Promise<string> =>
  ((await scope.locator(".kpi", { hasText: label }).locator(".v").first().textContent()) ?? "").trim();

test("screenshots of the app", async ({ page }) => {
  // The pictures show the production build of the commit that is checked out; any change in the repository would make
  // the manifest's commit untrue. Only the pictures themselves, the test output and files that are never committed
  // may differ.
  const dirty = git("status", "--porcelain", "--untracked-files=all").split("\n").filter((line) => line.trim() !== "")
    .filter((line) => !NEVER_COMMITTED.test(line.slice(3).replace(/^"|"$/g, "")));
  expect(dirty, "the working tree has uncommitted changes").toEqual([]);
  const commit = git("rev-parse", "--short", "HEAD");
  const date = new Date().toISOString().slice(0, 10); // UTC, like the app's own timestamps
  const entries: Omit<Entry, "commit" | "date" | "input" | "viewport" | "synapseVersion">[] = [];
  const add = (file: string, title: string, module: string, alt: string) => entries.push({ file, title, module, alt });

  await page.goto("/app");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  const main = page.locator("main");
  const cards = main.getByTestId("kpi-cards");
  await expect(cards.getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  await expect(main.getByText("Method & limits")).toBeVisible();
  const version = ((await main.locator("dt", { hasText: "Synapse version" }).locator("+ dd").first().textContent()) ?? "").trim();
  expect(version).toMatch(/^\d+\.\d+\.\d+/);
  const [length, gc, topology, cpg] = [await kpi(cards, "Length"), await kpi(cards, "GC content"), await kpi(cards, "Topology"), await kpi(cards, "CpG islands")];
  // The expected values of the pUC19 example: any other result stops the run, so a wrong number never reaches a picture.
  expect([length, gc, topology, cpg], "sequence overview").toEqual(["2,686 bp", "50.63 %", "circular", "2"]);
  await shot(page, "sequence-overview.jpg");
  add("sequence-overview.jpg", "Sequence overview", "Sequence overview",
    `The Sequence overview of the pUC19 example in Synapse: a ${topology} sequence of ${length} with ${gc} GC content and ${cpg} CpG islands, `
    + "a composition chart, the GC profile along the sequence and a Method & limits box that records the input checksum and the Synapse version.");

  await page.getByRole("link", { name: "ORFs" }).click();
  await expect(main.getByRole("heading", { name: "ORFs", level: 1 })).toBeVisible();
  const orfForm = main.getByRole("form", { name: "Search settings" });
  await orfForm.getByLabel("Genetic code").selectOption("11");
  await orfForm.getByRole("button", { name: "Find ORFs" }).click();
  const orfKpis = main.getByTestId("orf-kpis");
  await expect(orfKpis.locator(".kpi", { hasText: "Genetic code" })).toContainText("11", { timeout: 60_000 });
  const rows = main.getByRole("table", { name: "Detected ORFs" }).locator("tbody tr");
  await rows.first().getByRole("button", { name: "Select" }).click();
  await expect(page.getByTestId("selected-orf-bar")).toContainText("ORF 1");
  const [found, longest] = [await kpi(orfKpis, "ORFs found"), await kpi(orfKpis, "Longest ORF")];
  const selected = ((await page.getByTestId("selected-orf-bar").textContent()) ?? "").replace(/\s+/g, " ");
  const orfRange = /ORF 1 · ([−-]) strand · ([\d,–]+) · (\d[\d,]* bp) · (\d+ aa)/.exec(selected);
  expect(orfRange, "selected ORF text").not.toBeNull();
  expect(orfRange![1], "ORF 1 lies on the reverse strand").toBe("−");
  expect([found, longest], "ORFs").toEqual(["17", "861 bp"]);
  expect(orfRange!.slice(2, 5), "ORF 1").toEqual(["1,626–2,486", "861 bp", "286 aa"]);
  await shot(page, "orf-map.jpg");
  add("orf-map.jpg", "ORF map and table", "ORFs",
    `The ORFs page for pUC19 with genetic code 11: ${found} ORFs found, the longest ${longest}, drawn in the linear map by reading frame, `
    + `with ORF 1 (reverse strand, ${orfRange![2]}, ${orfRange![3]}, ${orfRange![4]}) selected and highlighted.`);

  await page.getByRole("link", { name: "Restriction & cloning" }).click();
  const rform = main.getByRole("form", { name: "Restriction settings" });
  await rform.getByLabel("Enzymes", { exact: true }).fill("EcoRI,HindIII,BamHI");
  await rform.getByRole("button", { name: "Run analysis" }).click();
  await expect(main.getByTestId("restriction-source")).toContainText("Enzymes: EcoRI, HindIII, BamHI", { timeout: 120_000 });
  await main.getByRole("tab", { name: "Restriction Map" }).click();
  const cutMap = main.getByTestId("cut-map");
  await expect(cutMap).toBeVisible();
  await expect(cutMap.locator("text.site-label")).toHaveCount(3);
  const labels = (await cutMap.locator("text.site-label").allTextContents()).map((t) => t.trim());
  const [analyzed, cuts, fragments] = [await kpi(main, "Enzymes analyzed"), await kpi(main, "Cut events"), await kpi(main, "Fragments")];
  expect([analyzed, cuts, fragments], "restriction KPIs").toEqual(["3", "3", "3"]);
  expect(labels, "cut sites").toEqual(["EcoRI 396", "BamHI 417", "HindIII 447"]);
  await scrollTo(main.getByRole("tab", { name: "Restriction Map" }));
  await shot(page, "restriction-map.jpg");
  add("restriction-map.jpg", "Restriction map", "Restriction & cloning",
    `The Restriction Map tab for pUC19 with EcoRI, HindIII and BamHI: ${analyzed} enzymes analyzed, ${cuts} cut events and ${fragments} fragments, `
    + `shown on a circular map of the 2,686 bp plasmid with the sites ${labels.join(", ")} close together.`);

  await page.getByRole("link", { name: "Primer design" }).click();
  const pform = main.getByRole("form", { name: "Primer design settings" });
  await expect(pform.getByLabel("Na+ / salt (mM)")).not.toHaveValue("");
  await pform.getByLabel("Target region").fill("380–480");
  await pform.getByRole("button", { name: "Design primers" }).click();
  const pairs = main.getByRole("table", { name: "Ranked primer pairs" });
  await expect(pairs).toBeVisible({ timeout: 120_000 });
  const [evaluated, ranked, best] = [await kpi(main, "Pairs evaluated"), await kpi(main, "Pairs ranked"), await kpi(main, "Best pair score")];
  const first = pairs.getByTestId("pair-row").first();
  const [fwd, rev, ftm, rtm, size] = await Promise.all([
    first.locator("td").nth(1).textContent(), first.locator("td").nth(2).textContent(),
    first.getByTestId("forward-tm").textContent(), first.getByTestId("reverse-tm").textContent(), first.getByTestId("product-size").textContent(),
  ]);
  const [fwdSeq, revSeq, fwdTm, revTm, ampliconSize] = [fwd!.trim(), rev!.trim(), ftm!.trim(), rtm!.trim(), size!.trim()];
  expect([evaluated, ranked, best.replace(/\s+/g, " ").split(" ")[0]], "primer KPIs").toEqual(["1,498", "10", "90.74/100"]);
  expect([fwdSeq, revSeq, fwdTm, revTm, ampliconSize], "primer pair 1").toEqual(["TAAAACGACGGCCAGTGAA", "ACCATGATTACGCCAAGCT", "60.35", "60.20", "87"]);
  // The result cards on top, the ranked table under them: the cards of the result start at the top edge.
  await scrollTo(main.locator(".kpi", { hasText: "Pairs evaluated" }));
  const tableBox = await pairs.boundingBox();
  expect(tableBox!.y + 150, "the table starts well inside the picture").toBeLessThan(900);
  await shot(page, "primer-design.jpg");
  add("primer-design.jpg", "Primer design", "Primer design",
    `The result of a primer design for the pUC19 target region 380 to 480: ${evaluated} pairs evaluated, ${ranked} ranked, best pair score ${best.replace(/\s+/g, " ")}, `
    + `above the table of ranked pairs; the first rows list the scores, the primers and their melting temperatures, rank 1 being ${fwdSeq} and ${revSeq} at ${fwdTm} and ${revTm} °C.`);

  await page.getByRole("link", { name: "Reports & export" }).click();
  await expect(main.getByRole("heading", { name: "Reports & export", level: 1 })).toBeVisible();
  const status = main.getByTestId("status-analyses");
  await expect(status.locator('tr[data-key="primer"] td')).toContainText("COMPLETED");
  const statusRows = (await status.locator("tr[data-key]").allInnerTexts()).map((t) => t.split(/\t+/).map((s) => s.trim()));
  const done = statusRows.filter((r) => /^COMPLETED/.test(r[1] ?? "")).map((r) => r[0]!);
  const notRun = statusRows.filter((r) => r[1] === "NOT RUN").length;
  expect(done.length + notRun, "every status row is read").toBe(statusRows.length);
  expect([done.length, notRun], "analyses completed / not run").toEqual([4, 8]);
  await shot(page, "reports-export.jpg");
  add("reports-export.jpg", "Reports & export", "Reports & export",
    `The Reports & export page with the session status of the loaded pUC19 record: ${done.length} analyses are completed (${done.join(", ")}) and ${notRun} are not run.`);

  const manifest: Entry[] = entries.map((e) => ({
    ...e, input: "data/examples/pUC19.fasta", synapseVersion: version, commit, date, viewport: "1440x900",
  }));
  writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2) + "\n", "utf-8");
});
