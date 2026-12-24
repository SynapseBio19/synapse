// SPDX-License-Identifier: AGPL-3.0-or-later
// The site's configuration with the owner data of legal.ts replaced, for the build tests only (tests/build/buildSite.ts).
// The replacement happens in memory while the site is built; legal.ts on disk is never touched.
import { defineConfig } from "astro/config";
import base from "../../astro.config.mjs";

const OWNER_OBJECT = /export const OWNER(: Owner)? = \{[\s\S]*?\n\}( as const)?;/;

/** @returns {import("vite").Plugin} */
function injectOwner(json) {
  return {
    name: "synapse-test-owner",
    enforce: "pre",
    transform(code, id) {
      if (!id.replaceAll("\\", "/").endsWith("src/site/content/legal.ts")) return undefined;
      if (!OWNER_OBJECT.test(code)) throw new Error("the OWNER object of legal.ts was not found");
      return { code: code.replace(OWNER_OBJECT, () => `export const OWNER = ${json};`), map: null };
    },
  };
}

const json = process.env.SYNAPSE_TEST_OWNER;
if (!json) throw new Error("SYNAPSE_TEST_OWNER is not set");

export default defineConfig({ ...base, vite: { plugins: [injectOwner(json)] } });
