// SPDX-License-Identifier: AGPL-3.0-or-later
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { svelteTesting } from "@testing-library/svelte/vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [svelte(), svelteTesting()],
  test: {
    include: ["tests/unit/**/*.test.ts"],
    // Let ?raw imports of CSS return the real text instead of an empty module.
    css: { include: [/.+/] },
  },
});
