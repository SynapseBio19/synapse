// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

// The top bar and the module menu stay in the window while the page scrolls. Everything is measured in the real page
// after real scrolling.
// Scrollbars are shown as on a desktop: a horizontal one takes the bottom of a low window from the menu.
test.use({ viewport: { width: 1280, height: 600 }, launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const header = (page: Page) => page.locator("header");
const menu = (page: Page) => page.getByRole("navigation", { name: "Modules" });
const entry = (page: Page, name: string) => menu(page).getByRole("link", { name });
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
const rect = (locator: Locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });
/** The part of the menu that moves with the window (the column behind it is as tall as the page). */
const menuBox = (page: Page) =>
  menu(page).evaluate((el) => {
    const r = (el.querySelector(":scope > div") ?? el).getBoundingClientRect();
    return { top: r.top, bottom: r.bottom };
  });
const barBottom = async (page: Page) => (await rect(header(page))).bottom;
const scrollToEnd = async (page: Page) => {
  await page.mouse.move(700, 300);
  await page.mouse.wheel(0, 100_000);
  await expect.poll(() => page.evaluate(() => Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight)).toBe(true);
  // The wheel scrolls with an animation: what is left of it would move whatever the test does next.
  await page.evaluate(() => new Promise<void>((done) => {
    let last = -1;
    const look = () => (window.scrollY === last ? done() : ((last = window.scrollY), setTimeout(look, 300)));
    look();
  }));
};
/** The element that is painted at a point belongs to `selector`. */
const hits = (page: Page, x: number, y: number, selector: string) =>
  page.evaluate(([x, y, selector]) => !!document.elementFromPoint(x as number, y as number)?.closest(selector as string), [x, y, selector]);

async function openPuc19(page: Page) {
  await page.goto("/app?test=1");
  await page.getByRole("button", { name: "pUC19 plasmid (example)" }).click();
  await expect(page.locator("main").getByTestId("kpi-cards").getByText("2,686 bp")).toBeVisible({ timeout: 90_000 });
}

/** Restriction & cloning after a run: a module much longer than the window, with sticky table headers. */
async function openLongModule(page: Page) {
  await openPuc19(page);
  await entry(page, "Restriction & cloning").click();
  const main = page.locator("main");
  const form = main.getByRole("form", { name: "Restriction settings" });
  await form.getByLabel("Enzymes", { exact: true }).fill("EcoRI,BamHI,HindIII,XhoI,SalI,PstI,KpnI,SacI,SphI,NdeI,NcoI,XbaI,SpeI,ClaI,EcoRV,SmaI,AluI,HaeIII,MspI,TaqI");
  await form.getByRole("button", { name: "Run analysis" }).click();
  await expect(main.getByTestId("restriction-source")).toBeVisible({ timeout: 120_000 });
  await main.getByRole("tab", { name: "Complete Restriction Report" }).click();
  await expect(main.getByRole("table", { name: "Restriction enzymes" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeGreaterThan(300);
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("the bar and the menu stay where they are to the end of a long module; choosing a module there starts at its top", async ({ page }) => {
  test.setTimeout(240_000);
  await openLongModule(page);
  const before = { bar: await rect(header(page)), menu: await menuBox(page) };
  expect(before.bar.top).toBe(0);
  expect(before.menu.top).toBeCloseTo(before.bar.bottom, 0);
  // The menu column is as wide as it always was: 230 px, 8 px of space on each side and the border.
  expect((await rect(menu(page))).right).toBe(247);
  await scrollToEnd(page);
  expect(await scrollY(page)).toBeGreaterThan(300);
  expect(await rect(header(page))).toEqual(before.bar);
  const after = await menuBox(page);
  expect(after.top).toBeCloseTo(before.menu.top, 0);
  expect(after.bottom).toBeLessThanOrEqual(600.5);

  // The module that is already open goes to its top.
  await entry(page, "Restriction & cloning").click();
  await expect.poll(() => scrollY(page)).toBe(0);
  // Another module starts at its top, not at the old scroll position.
  await scrollToEnd(page);
  await entry(page, "Help").click();
  await expect(page.locator("main").getByRole("heading", { level: 1, name: "Synapse user guide" })).toBeVisible();
  expect(await scrollY(page)).toBe(0);
  // So does "Load sequence", which could only be pressed at the top before.
  await scrollToEnd(page);
  await page.getByRole("button", { name: "Load sequence" }).click();
  await expect(page.getByRole("button", { name: "pUC19 plasmid (example)" })).toBeVisible();
  expect(await scrollY(page)).toBe(0);

  // The bar's own controls take the focus without moving the page.
  await entry(page, "Help").click();
  await expect(page.locator("main").getByRole("heading", { level: 2 }).first()).toBeAttached();
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.getByRole("button", { name: "Load sequence" }).focus();
  expect(await scrollY(page)).toBe(900);
  // Nor do the menu's entries.
  await entry(page, "Sequence overview").focus();
  await entry(page, "Help").focus();
  expect(await scrollY(page)).toBe(900);
});

test("a window of 700 x 480 with a long record name: the menu scrolls by itself and its last entry is reachable", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 700, height: 480 });
  await openPuc19(page);
  await page.evaluate(() => (window as any).__session.loadText("long.fasta", `>${"very_long_record_name_".repeat(6)}\n${"ACGTTGCA".repeat(40)}\n`));
  await expect(page.getByRole("combobox", { name: "Record" }).locator("option")).toHaveCount(2);
  await page.getByRole("combobox", { name: "Record" }).selectOption("1");
  await expect(page.getByRole("combobox", { name: "Record" })).toContainText("very_long_record_name_");
  // The bar's own background reaches under all of its controls, also where they are wider than the window.
  expect((await rect(header(page))).right).toBeGreaterThanOrEqual((await rect(page.getByRole("button", { name: "Save project" }))).right);
  const help = entry(page, "Help");
  const inWindow = async () => {
    const box = await rect(help);
    const visible = await page.evaluate(() => document.documentElement.clientHeight);
    expect(box.top).toBeGreaterThanOrEqual(await barBottom(page));
    expect(box.bottom).toBeLessThanOrEqual(visible);
  };
  // By mouse: the wheel over the menu moves the menu, not the page.
  const area = await menuBox(page);
  await page.mouse.move(100, (area.top + area.bottom) / 2);
  await page.mouse.wheel(0, 2000);
  await expect.poll(async () => (await rect(help)).bottom).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientHeight));
  await inWindow();
  // By keyboard, from the menu's first entry.
  await menu(page).locator(":scope > div").evaluate((el) => (el.scrollTop = 0));
  await entry(page, "Sequence overview").focus();
  for (let i = 0; i < 30 && !(await help.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(help).toBeFocused();
  await inWindow();
  await page.keyboard.press("Enter");
  await expect(page.locator("main").getByRole("heading", { level: 1, name: "Synapse user guide" })).toBeVisible();
  // The links after the last module, by keyboard. They open a new tab: the app and its page stay as they are.
  await help.focus();
  for (const name of ["Website", "Privacy policy", "Impressum"]) {
    await page.keyboard.press("Tab");
    const link = menu(page).getByRole("link", { name: `${name} (opens in a new tab)` });
    await expect(link).toBeFocused();
    const box = await rect(link);
    expect(box.top).toBeGreaterThanOrEqual(await barBottom(page));
    expect(box.bottom).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientHeight));
  }
  const [policy] = await Promise.all([page.context().waitForEvent("page"), menu(page).getByRole("link", { name: /^Privacy policy/ }).click()]);
  await expect(policy.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  expect(await policy.evaluate(() => window.opener)).toBeNull();
  await policy.close();
  await expect(page.locator("main").getByRole("heading", { level: 1, name: "Synapse user guide" })).toBeVisible();
});

test("the bar's height is followed by the menu and by jumps when the text is enlarged", async ({ page }) => {
  await page.goto("/app?test=1");
  await entry(page, "Help").click();
  const small = await barBottom(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = "32px"));
  await expect.poll(() => barBottom(page)).toBeGreaterThan(small + 5);
  await page.evaluate(() => window.scrollTo(0, 800));
  await expect.poll(async () => (await menuBox(page)).top - (await barBottom(page))).toBeCloseTo(0, 0);
  const heading = await jumpToTutorial(page);
  expect((await rect(heading)).top).toBeGreaterThanOrEqual(await barBottom(page));
});

async function jumpToTutorial(page: Page) {
  const name = "5. Tutorial: the plasmid pUC19 from start to report";
  const main = page.locator("main");
  // The contents list is at the top of the page; a dispatched click leaves the scrolling to the jump itself.
  await main.getByRole("navigation", { name: "Contents of the user guide" }).getByRole("link", { name }).dispatchEvent("click");
  return main.getByRole("heading", { level: 2, name });
}

test("a Help jump lands below the bar", async ({ page }) => {
  await page.goto("/app?test=1");
  await entry(page, "Help").click();
  const heading = await jumpToTutorial(page);
  await expect.poll(() => scrollY(page)).toBeGreaterThan(300);
  const top = (await rect(heading)).top;
  expect(top).toBeGreaterThanOrEqual(await barBottom(page));
  expect(top).toBeLessThan((await barBottom(page)) + 40);
});

test("a control that gets the focus by Tab or Shift+Tab is not covered by the bar", async ({ page }) => {
  test.setTimeout(240_000);
  await openLongModule(page);
  const covered = async (key: string, presses: number) => {
    const bad: string[] = [];
    let checked = 0;
    for (let i = 0; i < presses; i++) {
      await page.keyboard.press(key);
      const found = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || el.closest("header, nav[aria-label='Modules']")) return null;
        const r = el.getBoundingClientRect();
        const bar = document.querySelector("header")!.getBoundingClientRect().bottom;
        return { covered: r.top < bar && r.height < window.innerHeight - bar, name: `${el.tagName} ${el.textContent?.trim().slice(0, 30)} top ${r.top} bar ${bar}` };
      });
      if (found) checked++;
      if (found?.covered) bad.push(found.name);
    }
    expect(checked).toBeGreaterThan(5);
    return bad;
  };
  await scrollToEnd(page);
  await page.locator("main").locator("summary, button, a[href], input, [tabindex='0']").last().focus();
  expect(await covered("Shift+Tab", 30)).toEqual([]);
  expect(await covered("Tab", 30)).toEqual([]);
});

test("a sticky table header does not cover the bar, and a scrolled page has no axe violation", async ({ page }) => {
  test.setTimeout(240_000);
  await openLongModule(page);
  const table = page.locator("main").getByRole("table", { name: "Restriction enzymes" });
  const th = table.locator("thead th").first();
  // Scroll inside the table so its header is stuck, then scroll the page until that header lies where the bar is.
  await table.evaluate((el) => (el.parentElement!.scrollTop = 200));
  await th.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 10));
  const box = await rect(th);
  expect(box.top).toBeLessThan(await barBottom(page));
  expect(box.bottom).toBeGreaterThan(20);
  expect(await hits(page, (box.left + box.right) / 2, 20, "header")).toBe(true);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
});

// Nothing is sent: the dialog is opened and cancelled.
test("the consent dialog opens below the bar with the focus and passes under it like the rest of the page", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 480 });
  await openPuc19(page);
  await entry(page, "Literature").click();
  const form = page.locator("main").getByRole("form", { name: "Literature search settings" });
  await expect(form.getByLabel("Search query")).not.toHaveValue("", { timeout: 30_000 });
  await form.getByLabel("Search query").fill("pUC19 cloning vector");
  // Opened from a scrolled page: the button that opens the dialog is just below the bar.
  const open = form.getByRole("button", { name: "Search literature" });
  await page.evaluate(() => (document.querySelector("main")!.style.paddingBottom = "1000px"));
  await open.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 70));
  expect(await scrollY(page)).toBeGreaterThan(0);
  await open.click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeFocused();
  const shown = await rect(dialog);
  expect(shown.top).toBeGreaterThanOrEqual(await barBottom(page));
  expect(shown.bottom).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientHeight));
  await dialog.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 10));
  const box = await rect(dialog);
  expect(box.top).toBeLessThan(await barBottom(page));
  expect(await hits(page, box.left + 30, 20, "header")).toBe(true);
  await dialog.getByRole("button", { name: "Cancel" }).click();
});

// The page is wider than this window, so a horizontal scrollbar takes its bottom.
test("700 x 480 at the end of a page: the menu stays below the bar, and Tab and Shift+Tab show each entry whole", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 480 });
  await page.goto("/app?test=1");
  await entry(page, "Help").click();
  await expect(page.locator("main").getByRole("navigation", { name: "Contents of the user guide" })).toBeVisible();
  const toEnd = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await toEnd();
  const sizes = await page.evaluate(() => ({ visible: document.documentElement.clientHeight, window: window.innerHeight }));
  expect(sizes.visible).toBeLessThan(sizes.window);
  expect((await menuBox(page)).top).toBeGreaterThanOrEqual((await barBottom(page)) - 0.5);
  expect((await menuBox(page)).bottom).toBeLessThanOrEqual(sizes.visible + 0.5);

  const names = await menu(page).getByRole("link").allInnerTexts();
  expect(names.length).toBeGreaterThan(10);
  const walk = async (key: string, first: Locator) => {
    await toEnd();
    await first.focus();
    const bad: string[] = [];
    for (let i = 0; i < names.length; i++) {
      if (i > 0) await page.keyboard.press(key);
      const found = await page.evaluate(() => {
        const el = document.activeElement!;
        const r = el.getBoundingClientRect();
        const bar = document.querySelector("header")!.getBoundingClientRect().bottom;
        return { inMenu: !!el.closest("nav[aria-label='Modules']"), top: r.top, bottom: r.bottom, bar, visible: document.documentElement.clientHeight, text: el.textContent!.trim() };
      });
      expect(found.inMenu).toBe(true);
      if (found.top < found.bar - 0.5 || found.bottom > found.visible + 0.5) bad.push(`${found.text}: ${found.top}-${found.bottom} not in ${found.bar}-${found.visible}`);
    }
    return bad;
  };
  expect(await walk("Tab", menu(page).getByRole("link").first())).toEqual([]);
  expect(await walk("Shift+Tab", menu(page).getByRole("link").last())).toEqual([]);
});

test("printing: the bar and the menu are printed once, at the top, as before", async ({ page }) => {
  await page.goto("/app?test=1");
  await entry(page, "Help").click();
  await page.evaluate(() => window.scrollTo(0, 800));
  await page.emulateMedia({ media: "print" });
  expect((await rect(header(page))).top).toBe(-800);
  expect((await menuBox(page)).top).toBeCloseTo((await barBottom(page)), 0);
  // The whole menu is printed, not only as much of it as the window holds.
  expect(await menu(page).locator(":scope > div").evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
});

test("Use as primer target, below the top of the page, opens Primer design at its top", async ({ page }) => {
  test.setTimeout(240_000);
  await openPuc19(page);
  const main = page.locator("main");
  await main.getByRole("tab", { name: "Sequence" }).click();
  const viewer = main.getByTestId("sequence-viewer");
  const range = viewer.getByRole("form", { name: "Select a range" });
  await range.getByLabel("From").fill("396");
  await range.getByLabel("To").fill("447");
  await range.getByRole("button", { name: "Select" }).click();
  const use = viewer.getByRole("button", { name: "Use as primer target" });
  // Both modules are longer than the window, so the browser cannot move to the top by itself.
  await page.evaluate(() => (document.querySelector("main")!.style.paddingBottom = "1000px"));
  await use.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 200));
  expect(await scrollY(page)).toBeGreaterThan(0);
  await use.click();
  await expect(main.getByRole("heading", { level: 1, name: "Primer design" })).toBeVisible();
  expect(await scrollY(page)).toBe(0);
});
