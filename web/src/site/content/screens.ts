// SPDX-License-Identifier: AGPL-3.0-or-later
// The real screenshots of the app (public/screens, made by `npm run screens`) as the pages use them. The manifest is the
// only source of file names, alt texts, sizes and the version they show.
import manifest from "../../../public/screens/manifest.json";

export interface Screen {
  file: string;
  title: string;
  module: string;
  alt: string;
  synapseVersion: string;
  width: number;
  height: number;
}

export const SCREENS: Screen[] = manifest.map((entry) => {
  const [width, height] = entry.viewport.split("x").map(Number) as [number, number];
  return { file: entry.file, title: entry.title, module: entry.module, alt: entry.alt, synapseVersion: entry.synapseVersion, width, height };
});

export function screen(file: string): Screen {
  const found = SCREENS.find((s) => s.file === file);
  if (!found) throw new Error(`no screenshot ${file} in public/screens/manifest.json`);
  return found;
}

/** The caption of every screenshot. */
export const caption = (s: Screen): string => `Screenshot of Synapse ${s.synapseVersion} with the pUC19 example`;
