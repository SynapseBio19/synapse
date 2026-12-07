// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from "@playwright/test";

// Locally PW_CHANNEL=msedge uses the installed Edge; in CI it is unset and
// the Chromium installed by `playwright install` runs.
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:4321" },
  projects: [{ name: "chromium", use: { channel: process.env.PW_CHANNEL || undefined } }],
  webServer: {
    command: "npm run build && npm run preview",
    url: "http://localhost:4321",
    // A test build: the test endpoint map is honoured only when this is set (a production build ignores it).
    env: { PUBLIC_SYNAPSE_TEST_BUILD: "1" },
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
});
