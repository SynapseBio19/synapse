// SPDX-License-Identifier: AGPL-3.0-or-later
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PAGES = ["/", "/features/", "/validation/", "/docs/", "/download/", "/about/", "/impressum/", "/privacy/", "/404.html"];
const NAV = ["Features", "Validation", "Documentation", "Download", "About"];

const DESKTOP = { viewport: { width: 1440, height: 900 } };
const TABLET = { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true };
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };

for (const [name, options] of [["1440x900", DESKTOP], ["768x1024 touch", TABLET], ["360x740 touch", PHONE]] as const) {
  test.describe(`landing page at ${name}`, () => {
    test.use(options);

    test("has no horizontal scroll", async ({ page }) => {
      await page.goto("/");
      const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
      expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
    });

    test("shows 'Open the app' only on a computer", async ({ page }) => {
      await page.goto("/");
      const open = page.getByRole("link", { name: "Open the app" }).first();
      const download = page.getByRole("link", { name: "Download", exact: true });
      const note = page.getByText("The app runs in a browser on a computer.");
      if (name === "1440x900") {
        await expect(open).toBeVisible();
        await expect(download).toBeVisible();
        await expect(note).toBeHidden();
      } else {
        await expect(open).toBeHidden();
        await expect(download).toBeHidden();
        await expect(note).toBeVisible();
      }
    });
  });
}

for (const [name, options] of [["1440x900", DESKTOP], ["360x740 touch", PHONE]] as const) {
  test.describe(`the left edge of the page at ${name}`, () => {
    test.use(options);
    test("brand, main content and footer start at the same x", async ({ page }) => {
      await page.goto("/");
      const left = (selector: string) => page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().left);
      const brand = await left(".brand");
      const main = await left("main .section-inner");
      const footer = await left(".footer-inner p");
      expect(Math.abs(brand - main), `brand ${brand} vs main ${main}`).toBeLessThanOrEqual(1);
      expect(Math.abs(footer - main), `footer ${footer} vs main ${main}`).toBeLessThanOrEqual(1);
    });
  });
}

test.describe("the menu", () => {
  test.use(PHONE);
  test("opens with the keyboard and its links are then visible", async ({ page }) => {
    await page.goto("/");
    const features = page.getByRole("link", { name: "Features", exact: true });
    await expect(features).toBeHidden();
    await page.getByText("Menu", { exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(features).toBeVisible();
    await expect(page.getByRole("link", { name: "About", exact: true })).toBeVisible();
  });
});

test.describe("the menu on a wide screen", () => {
  test.use(DESKTOP);
  test("is always open and has no button", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Menu", { exact: true })).toBeHidden();
    for (const label of NAV) await expect(page.getByRole("link", { name: label, exact: true })).toBeVisible();
  });
});

test.describe("the computer/phone rule in CSS", () => {
  // Same rule as isComputer in app/device/gate.ts: width >= 700, height >= 480, a fine pointer.
  for (const [width, height, shown] of [[1280, 590, true], [1366, 650, true], [700, 480, true], [700, 479, false], [699, 900, false], [844, 390, false]] as const) {
    test(`${width}x${height} with a mouse: 'Open the app' ${shown ? "shown" : "hidden"}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      const open = page.getByRole("link", { name: "Open the app" }).first();
      if (shown) await expect(open).toBeVisible();
      else await expect(open).toBeHidden();
      expect(await page.evaluate(() => matchMedia("(max-width: 699px), (max-height: 479px), not (any-pointer: fine)").matches)).toBe(!shown);
    });
  }
});

test.describe("content pages", () => {
  test.use(DESKTOP);
  for (const path of PAGES) {
    test(`${path} requests only its own origin and never the engine`, async ({ page, baseURL }) => {
      const urls: string[] = [];
      page.on("request", (request) => urls.push(request.url()));
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const origin = new URL(baseURL!).origin;
      expect(urls.filter((url) => !url.startsWith(origin) && !url.startsWith("data:"))).toEqual([]);
      expect(urls.filter((url) => url.includes("/app/engine/"))).toEqual([]);
    });

    test(`${path} has no axe violation at 1440x900`, async ({ page }) => {
      await page.goto(path);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  }
});

test.describe("content pages on a phone", () => {
  test.use(PHONE);
  for (const path of PAGES) {
    test(`${path} has no axe violation at 360x740`, async ({ page }) => {
      await page.goto(path);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  }
});

test.describe("the phone menu", () => {
  test.use(PHONE);
  for (const path of PAGES) {
    test(`${path} has no axe violation with the menu open`, async ({ page }) => {
      await page.goto(path);
      await page.getByText("Menu", { exact: true }).click();
      await expect(page.getByRole("link", { name: "Features", exact: true })).toBeVisible();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  }
});

test.describe("without JavaScript on a phone", () => {
  test.use({ ...PHONE, javaScriptEnabled: false });
  test("the menu opens and a link works", async ({ page }) => {
    await page.goto("/");
    await page.getByText("Menu", { exact: true }).click();
    await page.getByRole("link", { name: "About", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "About" })).toBeVisible();
  });
});

test.describe("without JavaScript", () => {
  test.use({ ...DESKTOP, javaScriptEnabled: false });
  for (const label of NAV) {
    test(`the '${label}' link works`, async ({ page }) => {
      await page.goto("/");
      await page.getByRole("link", { name: label, exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: label })).toBeVisible();
    });
  }
});

test.describe("the documentation page", () => {
  test.describe("on a phone", () => {
    test.use(PHONE);
    test("has no horizontal scroll, and its table of contents opens and jumps to a section", async ({ page }) => {
      await page.goto("/docs/");
      const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
      expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
      const link = page.getByRole("navigation", { name: "Contents of the user guide" }).getByRole("link", { name: "Using Synapse in the browser" });
      await expect(link).toBeHidden();
      await page.getByText("On this page", { exact: true }).click();
      await link.click();
      await expect(page.getByRole("heading", { level: 3, name: "Using Synapse in the browser" })).toBeInViewport();
    });

    test("lets the keyboard reach a code block that scrolls", async ({ page }) => {
      await page.goto("/docs/");
      const scrolling = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".guide pre, .guide .table-scroll")].filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.getAttribute("tabindex")),
      );
      expect(scrolling.length).toBeGreaterThan(0);
      expect(scrolling.every((tabindex) => tabindex === "0")).toBe(true);
    });
  });

  test.describe("on a wide screen", () => {
    test.use(DESKTOP);
    test("shows the table of contents without a button, beside the guide", async ({ page }) => {
      await page.goto("/docs/");
      await expect(page.getByText("On this page", { exact: true })).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Contents of the user guide" }).getByRole("link", { name: "Using Synapse in the browser" })).toBeVisible();
    });
  });

  test.describe("without JavaScript", () => {
    test.use({ ...DESKTOP, javaScriptEnabled: false });
    test("a table-of-contents link scrolls to its section", async ({ page }) => {
      await page.goto("/docs/");
      await page.getByRole("navigation", { name: "Contents of the user guide" }).getByRole("link", { name: "Using Synapse in the browser" }).click();
      await expect(page).toHaveURL(/#using-synapse-in-the-browser$/);
      await expect(page.getByRole("heading", { level: 3, name: "Using Synapse in the browser" })).toBeInViewport();
    });
  });
});

test.describe("the app is unchanged", () => {
  test("/app and /app?test=1 still render the app root", async ({ page }) => {
    await page.goto("/app");
    await expect(page.locator('[data-testid="app-root"]')).toBeVisible();
    await page.goto("/app?test=1");
    await expect(page.locator('[data-testid="app-root"]')).toBeVisible();
  });
});

const FOUR = ["/features/", "/validation/", "/download/", "/about/"];

test.describe("Features, Validation, Download and About on a phone", () => {
  test.use(PHONE);
  for (const path of FOUR) {
    test(`${path} has no horizontal scroll at 360 px`, async ({ page }) => {
      await page.goto(path);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
      expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
    });
  }

  test("the menu has no 'Download' on a phone", async ({ page }) => {
    await page.goto("/features/");
    await page.getByText("Menu", { exact: true }).click();
    await expect(page.getByRole("link", { name: "About", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download", exact: true })).toBeHidden();
  });

  test("the validation page shows each caveat next to its number, at normal size", async ({ page }) => {
    await page.goto("/validation/");
    const caveat = page.getByText("4,294 single-segment CDS");
    await expect(caveat).toBeVisible();
    expect(await caveat.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
    const row = page.locator("tr", { has: caveat });
    await expect(row.getByText("4,250 of 4,250")).toBeVisible();
  });
});

test.describe("Features, Validation, Download and About on a computer", () => {
  test.use(DESKTOP);
  test("the Planner card has no link into the app and CRISPR shows its limits", async ({ page }) => {
    await page.goto("/features/");
    const planner = page.locator("li", { hasText: "AI Experiment Planner" });
    await expect(planner.getByText("Coming soon")).toBeVisible();
    await expect(planner.locator('a[href^="/app"]')).toHaveCount(0);
    const crispr = page.locator("li", { has: page.getByRole("heading", { name: "CRISPR" }) });
    await expect(crispr.getByText("Limited")).toBeVisible();
    await expect(crispr.getByText("No CFD score and no genome-wide off-target search.")).toBeVisible();
  });

  test("the screenshots load", async ({ page }) => {
    await page.goto("/features/");
    for (const img of await page.locator("figure img").all()) {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(1440);
    }
  });

  test("Download shows the install commands and About keeps the #cite anchor", async ({ page }) => {
    await page.goto("/download/");
    await expect(page.locator("pre code")).toContainText("pip install .");
    await page.goto("/about/#cite");
    await expect(page.locator("#cite")).toContainText("@software{synapse,");
  });
});

test.describe("the claims table where the layout switches (860 px)", () => {
  for (const width of [900, 859, 860]) {
    test(`/validation/ has no horizontal scroll at ${width} px and keeps each caveat beside its number`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/validation/");
      const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
      expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
      const caveat = page.getByText("4,294 single-segment CDS");
      await expect(caveat).toBeVisible();
      await expect(page.locator("tr", { has: caveat }).getByText("4,250 of 4,250")).toBeVisible();
      // Every table and every cell ends inside the content column: nothing sticks out to the right.
      const overflow = await page.evaluate(() => {
        const edge = document.querySelector("main .section-inner")!.getBoundingClientRect().right + 1;
        return [...document.querySelectorAll("table.claims, table.claims th, table.claims td")].filter((el) => el.getBoundingClientRect().right > edge).length;
      });
      expect(overflow).toBe(0);
      expect(await page.locator("table.claims").count()).toBe(3);
    });
  }
});

const SECTIONS = [
  "From sequence to insight", "Tools in one environment", "See Synapse in action", "Validated & transparent", "Privacy as a feature",
  "Reproducible reports", "Open source", "Built for research, education and biotechnology",
];

test.describe("the landing page on a computer", () => {
  test.use(DESKTOP);

  test("has the h1 and the eight section headings in order", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("SYNAPSE");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(SECTIONS);
  });

  test("'Open the app' goes to /app, and 'Validated methods' leads to the validation page", async ({ page }) => {
    await page.goto("/");
    for (const link of await page.getByRole("link", { name: "Open the app" }).all()) await expect(link).toHaveAttribute("href", "/app");
    await expect(page.getByRole("link", { name: "Open the app" })).toHaveCount(2);
    await page.getByRole("link", { name: "Validated methods" }).click();
    await expect(page).toHaveURL(/\/validation\/$/);
  });

  test("every tool card except the Planner links to an existing guide anchor, the Planner card has no link", async ({ page }) => {
    await page.goto("/");
    const guide = await (await page.request.get("/docs/")).text();
    const cards = page.locator("li.tool-card");
    expect(await cards.count()).toBe(10);
    for (const card of await cards.all()) {
      const name = (await card.getByRole("heading").textContent())!;
      if (name === "AI Experiment Planner") {
        await expect(card.getByText("Coming soon")).toBeVisible();
        await expect(card.getByRole("link")).toHaveCount(0);
        expect(await card.locator("a, [tabindex]").count()).toBe(0);
      } else {
        const href = (await card.getByRole("link").getAttribute("href"))!;
        expect(href, name).toMatch(/^\/docs\/#/);
        expect(guide, name).toContain(`id="${href.split("#")[1]}"`);
      }
    }
  });

  test("the CRISPR card says Limited and states both limits", async ({ page }) => {
    await page.goto("/");
    const crispr = page.locator("li.tool-card", { has: page.getByRole("heading", { name: "CRISPR" }) });
    await expect(crispr.getByText("Limited")).toBeVisible();
    await expect(crispr.getByText("No CFD score and no genome-wide off-target search.")).toBeVisible();
  });

  test("the tab order is skip link, logo, menu, header button, hero 'Open the app', 'Explore features', each with a visible focus outline", async ({ page }) => {
    await page.goto("/");
    const expected = ["Skip to content", "Synapse, home", "Features", "Validation", "Documentation", "Download", "About", "Open the app", "Open the app", "Explore features"];
    for (const name of expected) {
      await page.keyboard.press("Tab");
      const focused = page.locator(":focus");
      expect(await focused.evaluate((el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim()), name).toBe(name);
      expect(await focused.evaluate((el) => getComputedStyle(el).outlineStyle), `${name}: outline`).not.toBe("none");
    }
  });

  test("the slogan reads as normal words and its initials are in the logo's cyan", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".slogan")).toHaveText("Analyze. Trace. Go further.");
    const initials = await page.locator(".slogan .word").evaluateAll((els) => els.map((el) => getComputedStyle(el, "::first-letter").color));
    expect(initials).toEqual(["rgb(6, 244, 244)", "rgb(6, 244, 244)", "rgb(6, 244, 244)"]);
    // The rest of each word keeps the text color.
    expect(await page.locator(".slogan .word").first().evaluate((el) => getComputedStyle(el).color)).toBe("rgb(230, 237, 246)");
  });

  test("the hero media box is 16:9", async ({ page }) => {
    await page.goto("/");
    const box = await page.locator("[data-hero-media]").boundingBox();
    expect(Math.abs(box!.width / box!.height - 16 / 9)).toBeLessThan(0.02);
  });

  test("the page does not shift while it loads and scrolls (layout-shift entries add up to 0)", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!entry.hadRecentInput) (window as unknown as { __cls: number }).__cls += entry.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    });
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBe(0);
  });

  test("the section intros run to a comfortable measure and every section keeps a gap between its head and its content", async ({ page }) => {
    await page.goto("/");
    for (const intro of await page.locator("p.section-intro").all()) {
      const width = (await intro.boundingBox())!.width;
      expect(width, "intro width").toBeGreaterThanOrEqual(600);
      expect(width).toBeLessThanOrEqual(900);
    }
    const gap = async (above: string, below: string) =>
      page.evaluate(([a, b]) => document.querySelector(b!)!.getBoundingClientRect().top - document.querySelector(a!)!.getBoundingClientRect().bottom, [above, below]);
    expect(await gap("#privacy ~ p.section-intro", "#privacy ~ ul.duo")).toBeGreaterThanOrEqual(24);
    expect(await gap("#audience", "#audience ~ ul.trio")).toBeGreaterThanOrEqual(24);
    expect(await gap("#workflow ~ p.section-intro", "#workflow ~ ol.chain")).toBeGreaterThanOrEqual(24);
    expect(await gap("#tools ~ p.section-intro", "#tools ~ ul.tool-grid")).toBeGreaterThanOrEqual(24);
  });

  test("buttons and linked cards show a hover state; the Planner card does not react", async ({ page }) => {
    await page.goto("/");
    const look = (loc: import("@playwright/test").Locator) => loc.evaluate((el) => { const s = getComputedStyle(el); return `${s.backgroundColor}|${s.borderColor}`; });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const secondary = page.getByRole("link", { name: "Explore features" });
    const before = await look(secondary);
    await secondary.hover();
    expect(await look(secondary)).not.toBe(before);
    const card = page.locator("li.tool-card.linked").first();
    const cardBefore = await look(card);
    await card.hover();
    expect(await look(card)).not.toBe(cardBefore);
    const planner = page.locator("li.tool-card.planned");
    const plannerBefore = await look(planner);
    await planner.hover();
    expect(await look(planner)).toBe(plannerBefore);
  });

  test("the whole linked card is the click area of its one link; the Planner card is not", async ({ page }) => {
    await page.goto("/");
    // A real click on the spot: the stretched link sits on top of the summary, so the element-level click would refuse it.
    const clickAt = async (loc: import("@playwright/test").Locator) => {
      await loc.scrollIntoViewIfNeeded();
      const box = (await loc.boundingBox())!;
      await page.mouse.click(box.x + 20, box.y + box.height / 2);
    };
    const card = page.locator("li.tool-card.linked").first();
    const href = (await card.getByRole("link").getAttribute("href"))!;
    expect(await card.getByRole("link").count()).toBe(1);
    await clickAt(card.locator("p").first()); // the summary, away from the link text
    await expect(page).toHaveURL(new RegExp(`${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
    await page.goto("/");
    const before = page.url();
    await clickAt(page.locator("li.tool-card.planned").locator("p").first());
    expect(page.url()).toBe(before);
  });

  test("each heading and the slogan are read whole (accent spans leave the words intact)", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(SECTIONS);
    const colors = await page.locator("h2 .accent").evaluateAll((els) => els.map((el) => getComputedStyle(el).color));
    expect(new Set(colors)).toEqual(new Set(["rgb(34, 211, 238)"]));
    expect(await page.locator("h2 .accent").count()).toBe(4);
  });
});

test.describe("the landing page on a phone", () => {
  test.use(PHONE);
  test("shows the note once, no 'Open the app', and no horizontal scroll over the whole page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("The app runs in a browser on a computer.")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Open the app" })).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.inner);
  });
});

test.describe("the landing page on a tablet", () => {
  test.use(TABLET);
  test("has no axe violation at 768x1024", async ({ page }) => {
    await page.goto("/");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
});

test.describe("the content pages keep nothing in the browser", () => {
  test.use(DESKTOP);
  for (const path of PAGES) {
    test(`${path} sets no cookie and writes no localStorage or sessionStorage`, async ({ page, context }) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await context.cookies()).toEqual([]);
      expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))).toEqual({ local: 0, session: 0 });
    });
  }
});
