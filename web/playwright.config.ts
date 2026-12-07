// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from "@playwright/test";
import { standinEndpoints } from "./tests/e2e/net-standins";

// Locally PW_CHANNEL=msedge uses the installed Edge; in CI it is unset and
// the Chromium installed by `playwright install` runs.
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:4321" },
  projects: [{ name: "chromium", use: { channel: process.env.PW_CHANNEL || undefined } }],
  webServer: {
    command: "npm run build && npm run preview",
    url: "http://localhost:4321",
    // A test build: the test endpoint map (provider and BLAST URLs to the local stand-ins, which a spec starts with
    // startStandins) is honoured only when PUBLIC_SYNAPSE_TEST_BUILD is set; a production build ignores both.
    env: { PUBLIC_SYNAPSE_TEST_BUILD: "1", PUBLIC_SYNAPSE_TEST_ENDPOINTS: JSON.stringify(standinEndpoints()) },
    // Never reuse a running server: one on port 4321 may be a production build or a stale test build, which would
    // silently skip the test map. A busy port fails the run instead.
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
