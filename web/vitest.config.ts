// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    // Let ?raw imports of CSS return the real text instead of an empty module.
    css: { include: [/.+/] },
  },
});
