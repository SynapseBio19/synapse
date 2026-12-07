// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "@playwright/test";

test("from boot through loading pUC19 and running ORFs, every request stays on the app's own origin", async ({ page, context, baseURL }) => {
  test.setTimeout(180_000);
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  // The context also sees the requests of the engine worker (Pyodide, the wheel, the bridge files).
  context.on("request", (request) => requests.push(request.url()));
  const sockets: string[] = [];
  page.on("websocket", (socket) => sockets.push(socket.url()));

  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  const main = page.locator("main");
  await expect(main.getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "ORFs" }).click();
  const form = main.getByRole("form", { name: "Search settings" });
  await form.getByLabel("Genetic code").selectOption("11");
  await form.getByRole("button", { name: "Find ORFs" }).click();
  await expect(main.getByTestId("orf-kpis").locator(".kpi", { hasText: "ORFs found" }).locator(".v")).toHaveText("17", {
    timeout: 60_000,
  });

  const paths = requests.map((url) => (url.startsWith(origin) ? new URL(url).pathname : url));
  // The recording covers the worker: the engine files it fetches are in the list.
  expect(paths).toContain("/app/engine/manifest.json");
  expect(paths.some((p) => /^\/app\/engine\/pyodide\/.+\.wasm$/.test(p))).toBe(true);
  expect(paths.some((p) => /^\/app\/engine\/.+\.whl$/.test(p))).toBe(true);
  expect(paths).toContain("/app/examples/pUC19.fasta");
  const foreign = requests.filter((url) => !url.startsWith("data:") && !url.startsWith("blob:") && new URL(url).origin !== origin);
  expect(foreign).toEqual([]);
  expect(sockets).toEqual([]);
});

test("Literature: opening the module, typing a query and opening the consent dialog send nothing; Cancel on the dialog sends nothing and starts no network worker", async ({ page, context, baseURL }) => {
  test.setTimeout(180_000);
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  context.on("request", (request) => requests.push(request.url()));

  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  const main = page.locator("main");
  await expect(main.getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "Literature" }).click();
  const form = main.getByRole("form", { name: "Literature search settings" });
  await expect(form.getByLabel("Search query")).not.toHaveValue("", { timeout: 30_000 });
  // Everything that happens from here on: typing, the dialog and its Cancel.
  const before = requests.length;
  await form.getByLabel("Search query").fill("pUC19 cloning vector");
  await form.getByRole("button", { name: "Search literature" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText("The query will be sent to PubMed, Europe PMC and OpenAlex.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await main.getByRole("tab", { name: "Data Sources & Scientific Limitations" }).click();
  await expect(main.getByTestId("sources-info")).toBeVisible();

  const foreign = requests.filter((url) => !url.startsWith("data:") && !url.startsWith("blob:") && new URL(url).origin !== origin);
  expect(foreign).toEqual([]);
  expect(requests.slice(before).filter((url) => !url.startsWith("data:") && !url.startsWith("blob:"))).toEqual([]);
  expect(await page.evaluate(() => (window as any).__network.started)).toBe(false);
});

test("BLAST: opening the module, choosing the program, typing and opening the consent dialog send nothing; Cancel on the dialog sends nothing", async ({ page, context, baseURL }) => {
  test.setTimeout(180_000);
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  context.on("request", (request) => requests.push(request.url()));

  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  const main = page.locator("main");
  await expect(main.getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: "BLAST (NCBI)" }).click();
  const form = main.getByRole("form", { name: "BLAST search settings" });
  await expect(form.getByTestId("blast-query")).toBeVisible({ timeout: 30_000 });
  // Everything that happens from here on: the form, the dialog and its Cancel, the resume form and its dialog.
  const before = requests.length;
  await form.getByLabel("Program").selectOption("blastx");
  await form.getByLabel("E-value threshold").fill("0.001");
  await form.getByRole("button", { name: "Review and send" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog.getByText("The query sequence will be sent to NCBI (blast.ncbi.nlm.nih.gov) and processed on NCBI servers.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await main.getByRole("tab", { name: "Resume Search by Request ID" }).click();
  await main.getByLabel("Request ID (RID)").fill("ABC123");
  await main.getByRole("button", { name: "Resume search" }).click();
  await expect(dialog.getByText("Contact NCBI for request ABC123?")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await main.getByRole("tab", { name: "Supported Programs & Databases" }).click();
  await expect(main.getByRole("table", { name: "Programs" })).toBeVisible();

  const foreign = requests.filter((url) => !url.startsWith("data:") && !url.startsWith("blob:") && new URL(url).origin !== origin);
  expect(foreign).toEqual([]);
  expect(requests.slice(before).filter((url) => !url.startsWith("data:") && !url.startsWith("blob:"))).toEqual([]);
  expect(await page.evaluate(() => (window as any).__network.started)).toBe(false);
});
