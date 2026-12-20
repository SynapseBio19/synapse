// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// The hero film module: what it does on a computer, on a phone, with reduced motion, and when the film cannot play.
// jsdom has no media playback: play/pause are stubbed and the media state (paused, ended, currentTime) is faked per video.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heroFilmFrom, TEST_HERO_FILM } from "../../src/site/content/heroFilm";
import { initHeroFilm, type FilmEnv } from "../../src/site/hero-film";

const MARKUP = `
<div data-hero-media>
  <img data-hero-still src="/brand/logo-mark.svg" alt="" />
  <template data-hero-template>
    <video muted playsinline preload="metadata" poster="/brand/logo-mark.svg" aria-label="Synapse film">
      <source src="/media/hero.webm" type="video/webm" />
      <source src="/media/hero.mp4" type="video/mp4" />
    </video>
  </template>
  <div data-hero-controls hidden>
    <button type="button" data-hero-toggle>Pause film</button>
    <button type="button" data-hero-sound>Turn sound on</button>
  </div>
</div>`;

let loadCallbacks: (() => void)[];
let playImpl: () => Promise<void>;
const play = vi.fn(function (this: HTMLMediaElement) { return playImpl(); });
const pause = vi.fn();

function env(over: Partial<FilmEnv> = {}): FilmEnv {
  return { reducedMotion: false, computer: true, load: (cb) => { loadCallbacks.push(cb); }, ...over };
}
function root(): HTMLElement { return document.querySelector<HTMLElement>("[data-hero-media]")!; }
function video(): HTMLVideoElement | null { return root().querySelector("video"); }
function toggle(): HTMLButtonElement { return root().querySelector("[data-hero-toggle]")!; }
function sound(): HTMLButtonElement { return root().querySelector("[data-hero-sound]")!; }
function controls(): HTMLElement { return root().querySelector("[data-hero-controls]")!; }

/** Give the video its own writable media state, as a browser would have. */
function fake(v: HTMLVideoElement, state: { paused: boolean; ended: boolean; currentTime: number }): void {
  for (const key of ["paused", "ended", "currentTime"] as const) {
    Object.defineProperty(v, key, { configurable: true, writable: true, value: state[key] });
  }
}
/** Start the film the way a browser does: `playing` after play(). */
async function start(): Promise<HTMLVideoElement> {
  for (const cb of loadCallbacks) cb();
  await Promise.resolve();
  const v = video()!;
  fake(v, { paused: false, ended: false, currentTime: 0 });
  v.dispatchEvent(new Event("playing"));
  return v;
}
function finish(v: HTMLVideoElement): void {
  (v as unknown as { currentTime: number }).currentTime = 1.98;
  (v as unknown as { paused: boolean }).paused = true;
  (v as unknown as { ended: boolean }).ended = true;
  v.dispatchEvent(new Event("pause"));
  v.dispatchEvent(new Event("ended"));
}

beforeEach(() => {
  document.body.innerHTML = MARKUP;
  loadCallbacks = [];
  playImpl = () => Promise.resolve();
  play.mockClear();
  pause.mockClear();
  HTMLMediaElement.prototype.play = play as unknown as typeof HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.pause = pause;
});
afterEach(() => { document.body.innerHTML = ""; });

describe("when the film must not play", () => {
  it("does nothing with reduced motion: no video, the still stays, no buttons, nothing to wait for", () => {
    initHeroFilm(root(), env({ reducedMotion: true }));
    expect(loadCallbacks).toHaveLength(0);
    expect(video()).toBeNull();
    expect(root().querySelector("[data-hero-still]")).not.toBeNull();
    expect(controls().hidden).toBe(true);
    expect(play).not.toHaveBeenCalled();
    expect(root().getAttribute("data-hero-state")).toBe("skipped");
  });

  it("does nothing on a phone", () => {
    initHeroFilm(root(), env({ computer: false }));
    expect(loadCallbacks).toHaveLength(0);
    expect(video()).toBeNull();
    expect(controls().hidden).toBe(true);
  });
});

describe("on a computer", () => {
  it("waits for the window load event, then inserts the video once and plays it once, without a loop", async () => {
    initHeroFilm(root(), env());
    expect(video()).toBeNull();
    expect(loadCallbacks).toHaveLength(1);
    loadCallbacks[0]!();
    await Promise.resolve();
    const v = video()!;
    expect(v).not.toBeNull();
    expect(root().querySelectorAll("video")).toHaveLength(1);
    expect(v.hasAttribute("loop")).toBe(false);
    expect(v.muted).toBe(true);
    expect(v.getAttribute("aria-label")).toBe("Synapse film");
    expect(play).toHaveBeenCalledTimes(1);
    expect(root().querySelector("[data-hero-still]")).not.toBeNull();
  });

  it("shows the buttons only once the film plays", async () => {
    initHeroFilm(root(), env());
    loadCallbacks[0]!();
    await Promise.resolve();
    expect(controls().hidden).toBe(true);
    fake(video()!, { paused: false, ended: false, currentTime: 0 });
    video()!.dispatchEvent(new Event("playing"));
    expect(controls().hidden).toBe(false);
    expect(toggle().textContent).toBe("Pause film");
  });

  it("holds the last frame when the film ends and names the button Replay film", async () => {
    initHeroFilm(root(), env());
    const v = await start();
    finish(v);
    expect(video()).toBe(v);
    expect(v.currentTime).toBeCloseTo(1.98);
    expect(toggle().textContent).toBe("Replay film");
    expect(controls().hidden).toBe(false);
  });

  it("replays from the start", async () => {
    initHeroFilm(root(), env());
    const v = await start();
    finish(v);
    toggle().click();
    expect(v.currentTime).toBe(0);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("pauses, and plays again, with the label following the video's state", async () => {
    initHeroFilm(root(), env());
    const v = await start();
    toggle().click();
    expect(pause).toHaveBeenCalledTimes(1);
    (v as unknown as { paused: boolean }).paused = true;
    v.dispatchEvent(new Event("pause"));
    expect(toggle().textContent).toBe("Play film");
    toggle().click();
    expect(play).toHaveBeenCalledTimes(2);
    (v as unknown as { paused: boolean }).paused = false;
    v.dispatchEvent(new Event("playing"));
    expect(toggle().textContent).toBe("Pause film");
  });

  it("starts without sound and toggles it; the label names the action and there is no aria-pressed", async () => {
    initHeroFilm(root(), env());
    const v = await start();
    expect(v.muted).toBe(true);
    expect(sound().textContent).toBe("Turn sound on");
    sound().click();
    expect(v.muted).toBe(false);
    expect(sound().textContent).toBe("Turn sound off");
    sound().click();
    expect(v.muted).toBe(true);
    expect(sound().textContent).toBe("Turn sound on");
    expect(sound().hasAttribute("aria-pressed")).toBe(false);
    expect(toggle().hasAttribute("aria-pressed")).toBe(false);
  });
});

describe("when the film cannot play, the still shows and no button is left", () => {
  function expectStill(): void {
    expect(video()).toBeNull();
    expect(root().querySelector("[data-hero-still]")).not.toBeNull();
    expect((root().querySelector("[data-hero-still]") as HTMLElement).hidden).toBe(false);
    expect(controls().hidden).toBe(true);
    expect(root().getAttribute("data-hero-state")).toBe("failed");
  }

  it("does not treat an AbortError (paused while starting) as a failure", async () => {
    playImpl = () => Promise.reject(new DOMException("interrupted", "AbortError"));
    initHeroFilm(root(), env());
    loadCallbacks[0]!();
    await new Promise((r) => setTimeout(r, 0));
    expect(video()).not.toBeNull();
  });

  it("restores the still when play() is rejected (autoplay blocked)", async () => {
    playImpl = () => Promise.reject(new DOMException("blocked", "NotAllowedError"));
    initHeroFilm(root(), env());
    loadCallbacks[0]!();
    await new Promise((r) => setTimeout(r, 0));
    expectStill();
  });

  it("restores the still on a media error of the video, before it plays", async () => {
    initHeroFilm(root(), env());
    loadCallbacks[0]!();
    await Promise.resolve();
    video()!.dispatchEvent(new Event("error"));
    expectStill();
  });

  it("restores the still on a media error after the film played", async () => {
    initHeroFilm(root(), env());
    const v = await start();
    expect(controls().hidden).toBe(false);
    v.dispatchEvent(new Event("error"));
    expectStill();
  });

  it("restores the still when the last source fails (404), but not when only the first source fails", async () => {
    initHeroFilm(root(), env());
    loadCallbacks[0]!();
    await Promise.resolve();
    const sources = video()!.querySelectorAll("source");
    sources[0]!.dispatchEvent(new Event("error"));
    expect(video()).not.toBeNull();
    sources[1]!.dispatchEvent(new Event("error"));
    expectStill();
  });

  it("keeps the last frame and the right buttons when play() is rejected on Replay", async () => {
    initHeroFilm(root(), env());
    const v = await start();
    finish(v);
    playImpl = () => Promise.reject(new DOMException("blocked", "NotAllowedError"));
    toggle().click();
    await new Promise((r) => setTimeout(r, 0));
    expect(video()).toBe(v);
    expect(v.currentTime).toBeCloseTo(1.98);
    expect(toggle().textContent).toBe("Replay film");
    expect(controls().hidden).toBe(false);
  });
});

describe("which film the page gets", () => {
  it("has no film in a production environment, with or without the test-film variable on its own", () => {
    expect(heroFilmFrom({})).toBeNull();
    expect(heroFilmFrom({ PUBLIC_SYNAPSE_TEST_HERO_FILM: "1" })).toBeNull();
    expect(heroFilmFrom({ PUBLIC_SYNAPSE_TEST_BUILD: "1" })).toBeNull();
  });

  it("uses the test film only when both variables are set, and the film's paths are the documented ones", () => {
    const film = heroFilmFrom({ PUBLIC_SYNAPSE_TEST_BUILD: "1", PUBLIC_SYNAPSE_TEST_HERO_FILM: "1" });
    expect(film).toEqual(TEST_HERO_FILM);
    expect(film).toMatchObject({ webm: "/media/hero.webm", mp4: "/media/hero.mp4", width: 1920, height: 1080 });
  });
});
