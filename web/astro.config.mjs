// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from "astro/config";
import svelte from "@astrojs/svelte";

export default defineConfig({
  site: "https://synapse-gen.com",
  integrations: [svelte()],
  output: "static",
  // The user guide's code blocks are styled by the app (contrast); no Shiki colors.
  markdown: { syntaxHighlight: false },
});
