// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from "vitest/config";

// The build checks (`npm run test:build`): each runs a full site build, so they stay out of `test:unit`.
export default defineConfig({
  test: { include: ["tests/build/**/*.test.ts"], fileParallelism: false },
});
