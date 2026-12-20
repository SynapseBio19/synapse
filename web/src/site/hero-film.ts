// SPDX-License-Identifier: AGPL-3.0-or-later
// The only script on the content pages: plays the hero film once, muted, holds its last frame, and offers Pause/Play/Replay and sound.
// The page ships the still image and the video inside a <template>; this module inserts the video over the still after the window's
// `load` event, so the film never competes with the page's own loading and the box never changes size (the video fills it absolutely).
// Whatever goes wrong (autoplay blocked, a missing or unsupported file), the video is removed again and the still shows.
import { isComputer, readDeviceEnv } from "../app/device/gate";

export interface FilmEnv {
  reducedMotion: boolean;
  /** Width >= 700 px, height >= 480 px, a fine pointer: the same rule as the app's gate and the site's CSS. */
  computer: boolean;
  /** Calls `callback` once the window has loaded. */
  load: (callback: () => void) => void;
}

type State = "skipped" | "loading" | "playing" | "paused" | "ended" | "failed";

function isAbort(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === "AbortError";
}

export function initHeroFilm(root: HTMLElement, env: FilmEnv): void {
  const setState = (state: State) => root.setAttribute("data-hero-state", state);
  if (env.reducedMotion || !env.computer) {
    setState("skipped");
    return;
  }
  const template = root.querySelector<HTMLTemplateElement>("template[data-hero-template]");
  const controls = root.querySelector<HTMLElement>("[data-hero-controls]");
  const toggle = root.querySelector<HTMLButtonElement>("[data-hero-toggle]");
  const sound = root.querySelector<HTMLButtonElement>("[data-hero-sound]");
  const first = template?.content.firstElementChild;
  if (!template || !controls || !toggle || !sound || !(first instanceof HTMLVideoElement)) return;

  env.load(() => {
    const video = first.cloneNode(true) as HTMLVideoElement;
    video.muted = true;
    video.loop = false;
    let failed = false;

    const sync = () => {
      if (failed) return;
      controls.hidden = false;
      const state: State = video.ended ? "ended" : video.paused ? "paused" : "playing";
      toggle.textContent = state === "ended" ? "Replay film" : state === "paused" ? "Play film" : "Pause film";
      sound.textContent = video.muted ? "Turn sound on" : "Turn sound off";
      setState(state);
    };
    const fail = () => {
      if (failed) return;
      failed = true;
      // The focused button is about to vanish: keep the focus on the page's media box instead of letting it fall to <body>.
      if (controls.contains(document.activeElement)) {
        root.tabIndex = -1;
        root.focus();
      }
      video.remove();
      controls.hidden = true;
      setState("failed");
    };

    video.addEventListener("playing", () => {
      if (failed) return;
      controls.hidden = false;
      sync();
    });
    for (const type of ["pause", "ended", "volumechange"]) video.addEventListener(type, sync);
    video.addEventListener("error", fail);
    // With <source> children the error event fires on the source, not on the video; only the last source failing means no source works.
    const sources = [...video.querySelectorAll("source")];
    sources.at(-1)?.addEventListener("error", fail);

    toggle.addEventListener("click", () => {
      if (failed) return;
      if (video.ended) {
        const last = video.currentTime;
        video.currentTime = 0;
        void video.play().catch((error: unknown) => {
          // Replay was refused: put the last frame back, so the picture and the buttons agree again. An AbortError is the visitor's
          // own quick second click (Pause): the film stays where it is.
          if (!isAbort(error)) video.currentTime = last;
          sync();
        });
      } else if (video.paused) {
        void video.play().catch(sync);
      } else {
        video.pause();
      }
      // The label follows at once (play() and pause() change `paused` immediately), so a second quick click does what it says.
      sync();
    });
    sound.addEventListener("click", () => {
      video.muted = !video.muted;
      sync();
    });

    setState("loading");
    const still = root.querySelector("[data-hero-still]");
    if (still) still.after(video);
    else root.prepend(video);
    // An AbortError means the visitor paused while the film was still starting: that is no failure.
    void video.play().catch((error: unknown) => {
      if (isAbort(error)) sync();
      else fail();
    });
  });
}

/** Wires the page's real environment to the module. */
export function startHeroFilm(): void {
  const root = document.querySelector<HTMLElement>("[data-hero-media]");
  if (!root) return;
  initHeroFilm(root, {
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    computer: isComputer(readDeviceEnv()),
    load: (callback) => {
      if (document.readyState === "complete") callback();
      else window.addEventListener("load", callback, { once: true });
    },
  });
}
