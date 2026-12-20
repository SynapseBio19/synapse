// SPDX-License-Identifier: AGPL-3.0-or-later
// The hero film of the landing page. The owner's film does not exist yet: HERO_FILM is null, and the hero shows the logo still.
// When the film is committed, set HERO_FILM to {webm: "/media/hero.webm", mp4: "/media/hero.mp4", poster: "/media/hero-poster.jpg",
// width: 1920, height: 1080, durationSeconds} and put the three files into web/public/media/ (tests/build/site.test.ts checks their sizes).

export interface HeroFilm {
  webm: string;
  mp4: string;
  poster: string;
  width: number;
  height: number;
  durationSeconds: number;
}

/**
 * The slot's test film: the paths the real film will have, so the e2e test serves the 2-second fixture there. Its poster is the logo
 * still (which exists in public/), so a spec that serves no media sees a normal still, not a broken image.
 */
export const TEST_HERO_FILM: HeroFilm = {
  webm: "/media/hero.webm",
  mp4: "/media/hero.mp4",
  poster: "/brand/logo-mark.svg",
  width: 1920,
  height: 1080,
  durationSeconds: 2,
};

/** The film still to come: null until the owner's film is committed. */
const OWNER_FILM: HeroFilm | null = null;

interface Env {
  PUBLIC_SYNAPSE_TEST_BUILD?: string;
  PUBLIC_SYNAPSE_TEST_HERO_FILM?: string;
}

/** The test film counts only together with the test-build flag (the same two-step rule as the endpoint map). */
export function heroFilmFrom(env: Env): HeroFilm | null {
  if (env.PUBLIC_SYNAPSE_TEST_BUILD === "1" && env.PUBLIC_SYNAPSE_TEST_HERO_FILM === "1") return TEST_HERO_FILM;
  return OWNER_FILM;
}

// Static `import.meta.env.PUBLIC_...` accesses, replaced at build time: a production build sees two constants that are undefined.
export const HERO_FILM: HeroFilm | null = heroFilmFrom({
  PUBLIC_SYNAPSE_TEST_BUILD: import.meta.env.PUBLIC_SYNAPSE_TEST_BUILD,
  PUBLIC_SYNAPSE_TEST_HERO_FILM: import.meta.env.PUBLIC_SYNAPSE_TEST_HERO_FILM,
});
