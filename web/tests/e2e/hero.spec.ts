// SPDX-License-Identifier: AGPL-3.0-or-later
// The hero film slot on the landing page, in the test build (PUBLIC_SYNAPSE_TEST_BUILD=1 with PUBLIC_SYNAPSE_TEST_HERO_FILM=1, see
// playwright.config.ts). The film itself does not exist yet: these specs serve the 2-second test film from tests/fixtures/media.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const FILM = readFileSync(fileURLToPath(new URL("../fixtures/media/test-film.webm", import.meta.url)));
const DESKTOP = { viewport: { width: 1440, height: 900 } };

/** Serve the test film at the paths the test build uses; the mp4 source is never needed in Edge or Chromium. */
async function serveFilm(page: Page): Promise<void> {
  await page.route("**/media/hero.webm", (route) => route.fulfill({ status: 200, contentType: "video/webm", body: FILM }));
  await page.route("**/media/hero.mp4", (route) => route.abort());
}
async function watchLayoutShift(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!entry.hadRecentInput) (window as unknown as { __cls: number }).__cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
}
const cls = (page: Page) => page.evaluate(() => (window as unknown as { __cls: number }).__cls);
const state = (page: Page, wanted: string) => page.waitForSelector(`[data-hero-media][data-hero-state="${wanted}"]`, { timeout: 20_000 });
const video = (page: Page) => page.locator("[data-hero-media] video");

test.describe("with a film on a computer", () => {
  test.use(DESKTOP);

  test("plays once muted and stays on its last frame", async ({ page }) => {
    await serveFilm(page);
    await page.goto("/");
    await state(page, "ended");
    const info = await video(page).evaluate((v: HTMLVideoElement) => ({ ended: v.ended, time: v.currentTime, duration: v.duration, loop: v.loop, muted: v.muted }));
    expect(info.ended).toBe(true);
    expect(info.loop).toBe(false);
    expect(info.muted).toBe(true);
    expect(Math.abs(info.time - info.duration)).toBeLessThan(0.25);
    // A loop would have restarted by now: the film is 2 s long.
    await page.waitForTimeout(2500);
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.ended)).toBe(true);
    await expect(page.getByRole("button", { name: "Replay film" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn sound on" })).toBeVisible();
    await page.locator("[data-hero-media]").screenshot({ path: "../.superpowers/sdd/2026-12-08-web-05-website-release/task-8-film-end.png" });
  });

  test("shows the film playing, with Pause and sound buttons that stay off the picture's center", async ({ page }) => {
    await serveFilm(page);
    await page.goto("/");
    await state(page, "playing");
    const pause = page.getByRole("button", { name: "Pause film" });
    await expect(pause).toBeVisible();
    const media = (await page.locator("[data-hero-media]").boundingBox())!;
    const center = { x: media.x + media.width / 2, y: media.y + media.height / 2 };
    for (const button of [pause, page.getByRole("button", { name: "Turn sound on" })]) {
      const box = (await button.boundingBox())!;
      const covers = center.x >= box.x && center.x <= box.x + box.width && center.y >= box.y && center.y <= box.y + box.height;
      expect(covers).toBe(false);
      expect(box.x).toBeGreaterThanOrEqual(media.x);
      expect(box.x + box.width).toBeLessThanOrEqual(media.x + media.width);
    }
    await page.locator("[data-hero-media]").screenshot({ path: "../.superpowers/sdd/2026-12-08-web-05-website-release/task-8-film-playing.png" });
  });

  test("Pause stops the film, Play continues it, Replay starts it again from the beginning", async ({ page }) => {
    // Start the film slowly, so that it cannot end before the click on a slow machine; speed it up after the pause.
    await page.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { if (this.currentTime === 0) this.playbackRate = 0.1; return play.call(this); };
    });
    await serveFilm(page);
    await page.goto("/");
    await state(page, "playing");
    await page.getByRole("button", { name: "Pause film" }).click();
    await state(page, "paused");
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.paused && !v.ended)).toBe(true);
    await video(page).evaluate((v: HTMLVideoElement) => { v.playbackRate = 4; });
    await page.getByRole("button", { name: "Play film" }).click();
    await state(page, "ended");
    await page.getByRole("button", { name: "Replay film" }).click();
    await state(page, "playing");
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.ended)).toBe(false);
    await video(page).evaluate((v: HTMLVideoElement) => { v.playbackRate = 4; });
    await state(page, "ended");
  });

  test("the sound button turns the sound on and off", async ({ page }) => {
    await serveFilm(page);
    await page.goto("/");
    await state(page, "playing");
    await page.getByRole("button", { name: "Turn sound on" }).click();
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
    await page.getByRole("button", { name: "Turn sound off" }).click();
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  });

  test("both buttons can be reached and used with the keyboard and show a focus ring", async ({ page }) => {
    await serveFilm(page);
    await page.goto("/");
    await state(page, "ended");
    const replay = page.getByRole("button", { name: "Replay film" });
    await replay.focus();
    expect(await replay.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Turn sound on" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await state(page, "playing");
  });

  test("the page does not shift while the film loads and plays (CLS <= 0.01), and the box keeps its 16:9 shape", async ({ page }) => {
    await watchLayoutShift(page);
    await serveFilm(page);
    await page.goto("/");
    const before = (await page.locator("[data-hero-media]").boundingBox())!;
    await state(page, "ended");
    const after = (await page.locator("[data-hero-media]").boundingBox())!;
    expect(after).toEqual(before);
    expect(await cls(page)).toBeLessThanOrEqual(0.01);
  });

  test("has no axe violation while the film plays and at its end", async ({ page }) => {
    await serveFilm(page);
    await page.goto("/");
    await state(page, "playing");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await state(page, "ended");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test("falls back to the still, with no error and no shift, when the media files are missing", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await watchLayoutShift(page);
    await page.route("**/media/**", (route) => route.fulfill({ status: 404, body: "" }));
    await page.goto("/");
    await state(page, "failed");
    await expect(video(page)).toHaveCount(0);
    await expect(page.locator("[data-hero-media] img")).toBeVisible();
    await expect(page.locator("[data-hero-controls]")).toBeHidden();
    expect(errors).toEqual([]);
    expect(await cls(page)).toBeLessThanOrEqual(0.01);
  });
});

test.describe("when the film must not play", () => {
  test.describe("with reduced motion", () => {
    test.use({ ...DESKTOP, reducedMotion: "reduce" });
    test("no video exists, the still shows and there are no buttons", async ({ page }) => {
      await serveFilm(page);
      await watchLayoutShift(page);
      await page.goto("/");
      await state(page, "skipped");
      await expect(video(page)).toHaveCount(0);
      await expect(page.locator("[data-hero-media] img")).toBeVisible();
      await expect(page.locator("[data-hero-controls]")).toBeHidden();
      expect(await cls(page)).toBeLessThanOrEqual(0.01);
    });
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    test("no video exists", async ({ page }) => {
      await serveFilm(page);
      await page.goto("/");
      await state(page, "skipped");
      await expect(video(page)).toHaveCount(0);
      await expect(page.locator("[data-hero-media] img")).toBeVisible();
    });
  });

  test.describe("without JavaScript", () => {
    test.use({ ...DESKTOP, javaScriptEnabled: false });
    test("the still shows in the box, and the buttons are hidden", async ({ page }) => {
      await serveFilm(page);
      await page.goto("/");
      await expect(page.locator("[data-hero-media] img")).toBeVisible();
      await expect(page.locator("[data-hero-media] video")).toHaveCount(0);
      await expect(page.locator("[data-hero-controls]")).toBeHidden();
      const box = (await page.locator("[data-hero-media]").boundingBox())!;
      expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
      await page.locator("[data-hero-media]").screenshot({ path: "../.superpowers/sdd/2026-12-08-web-05-website-release/task-8-fallback.png" });
    });
  });
});
