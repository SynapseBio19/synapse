// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from "vitest/config";

// The BLAST relay's tests (`npm run test:relay`): plain Node, no DOM, no Svelte.
export default defineConfig({
  test: { include: ["relay/test/**/*.test.ts"], environment: "node", testTimeout: 30_000 },
});
