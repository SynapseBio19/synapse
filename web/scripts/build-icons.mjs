// SPDX-License-Identifier: AGPL-3.0-or-later
// Renders the brand images from the two SVGs with Playwright. Run by hand (`npm run icons`); the outputs are committed.
//   favicon-32.png        32x32    favicon.svg (rounded dark tile, transparent corners)
//   apple-touch-icon.png  180x180  the mark on a full dark square (the system rounds the corners itself)
//   icon-192.png, icon-512.png     the same square, for the web app manifest
//   og-image.png          1200x630 scripts/og-image.html with the slogan and the subline of src/site/content/site.ts
// The browser comes from PW_CHANNEL (for example msedge); unset, Playwright's own Chromium is used.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const BRAND = join(WEB, "public", "brand");
const BACKGROUND = "#060b14";

const read = (...parts) => readFileSync(join(WEB, ...parts), "utf-8");
/** An SVG file as inline markup (without its comments), sized by CSS. */
const inlineSvg = (name) => read("public", "brand", name).replace(/<!--[\s\S]*?-->\s*/g, "");

/** The slogan's parts and the subline are written in site.ts; reading them from there keeps one source for the text. */
function slogan() {
  const match = /^export const SLOGAN_PARTS = \[([^\]]+)\];/m.exec(read("src", "site", "content", "site.ts"));
  if (!match) throw new Error("SLOGAN_PARTS not found in src/site/content/site.ts");
  return [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}
function subline() {
  const match = /^\s*subline:\s*"([^"]+)"/m.exec(read("src", "site", "content", "site.ts"));
  if (!match) throw new Error("subline not found in src/site/content/site.ts");
  return match[1];
}

const squareHtml = (markHeightPercent) => `<!doctype html><html><head><style>
  html, body { margin: 0; width: 100%; height: 100%; background: ${BACKGROUND}; }
  body { display: grid; place-items: center; }
  svg { height: ${markHeightPercent}%; width: auto; }
</style></head><body>${inlineSvg("logo-mark.svg")}</body></html>`;

const faviconHtml = `<!doctype html><html><head><style>
  html, body { margin: 0; width: 32px; height: 32px; background: transparent; }
  svg { display: block; width: 32px; height: 32px; }
</style></head><body>${inlineSvg("favicon.svg")}</body></html>`;

/** An <img> whose file is missing still lets a screenshot succeed, with an empty hole; so fail when any image did not load. */
async function assertImagesLoaded(page, name) {
  await page.waitForLoadState("load");
  const broken = await page.evaluate(() => {
    const images = [...document.images];
    return images.length === 0 ? ["(no image in the page)"] : images.filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.getAttribute("src"));
  });
  if (broken.length > 0) throw new Error(`${name}: the image did not load: ${broken.join(", ")}; no PNG was written for it`);
}

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
try {
  async function shoot(file, width, height, load, options = {}) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    try {
      await load(page);
      await page.screenshot({ path: join(BRAND, file), ...options });
      console.log(`wrote ${file} (${width}x${height})`);
    } finally {
      await page.close();
    }
  }
  await shoot("favicon-32.png", 32, 32, (page) => page.setContent(faviconHtml), { omitBackground: true });
  for (const [file, size] of [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
    await shoot(file, size, size, (page) => page.setContent(squareHtml(78)));
  }
  await shoot("og-image.png", 1200, 630, async (page) => {
    await page.goto(pathToFileURL(join(WEB, "scripts", "og-image.html")).href);
    await assertImagesLoaded(page, "og-image.html");
    // One inline-block per part, so ::first-letter colors the initial of each (the same markup rule as the site's hero).
    await page.locator("#slogan").evaluate((el, parts) => {
      el.replaceChildren(...parts.flatMap((part, i) => {
        const word = document.createElement("span");
        word.className = "word";
        word.textContent = part;
        return i > 0 ? [document.createTextNode(" "), word] : [word];
      }));
    }, slogan());
    await page.locator("#subline").evaluate((el, text) => { el.textContent = text; }, subline());
  });
} finally {
  await browser.close();
}
