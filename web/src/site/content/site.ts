// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { OWNER_INPUT } from "../owner-input";

/** The release version, read from pyproject.toml when the site is built (one source of truth for the version). */
export function readVersion(): string {
  // The build runs with the web/ directory as the working directory (npm scripts, Playwright, the build test).
  const path = ["../pyproject.toml", "pyproject.toml"].map((p) => resolve(process.cwd(), p)).find((p) => existsSync(p));
  if (!path) throw new Error("pyproject.toml not found; run the build from web/");
  const match = /^version = "(.+)"$/m.exec(readFileSync(path, "utf-8"));
  if (!match) throw new Error("pyproject.toml has no version line");
  return match[1]!;
}

export interface NavItem {
  label: string;
  href: string;
  /** Hidden on phones (same rule as the app's gate). */
  computerOnly?: boolean;
}

export interface SiteInfo {
  name: string;
  slogan: string;
  subline: string;
  repository: string;
  licenseUrl: string;
  version: string;
  nav: NavItem[];
}

export const SITE_URL = "https://synapse-gen.com";
const REPOSITORY = "https://github.com/SynapseBio19/synapse";

export const SITE: SiteInfo = {
  name: "Synapse",
  slogan: OWNER_INPUT("hero slogan"),
  subline: "Analyze DNA, RNA and protein sequences in one transparent workflow, in your browser.",
  repository: REPOSITORY,
  licenseUrl: `${REPOSITORY}/blob/main/LICENSE`,
  version: readVersion(),
  nav: [
    { label: "Features", href: "/features/" },
    { label: "Validation", href: "/validation/" },
    { label: "Documentation", href: "/docs/" },
    { label: "Download", href: "/download/", computerOnly: true },
    { label: "About", href: "/about/" },
  ],
};
