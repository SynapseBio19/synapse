// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from "@playwright/test";
import { RELAY_PORT, standinEndpoints } from "./tests/e2e/net-standins";

const STANDIN_SPECS = /(literature|blast)\.spec\.ts/;
const NETWORK_CASES = /@network/;

// Locally PW_CHANNEL=msedge uses the installed Edge; in CI it is unset and
// the Chromium installed by `playwright install` runs.
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:4321" },
  // The specs that start the network stand-ins (fixed ports, baked into the test build) must not overlap: they are
  // projects that depend on one another, so they run one after the other, after everything else.
  projects: [
    { name: "chromium", testIgnore: STANDIN_SPECS, grepInvert: NETWORK_CASES, use: { channel: process.env.PW_CHANNEL || undefined } },
    { name: "literature", testMatch: /literature\.spec\.ts/, dependencies: ["chromium"], use: { channel: process.env.PW_CHANNEL || undefined } },
    { name: "blast", testMatch: /blast\.spec\.ts/, dependencies: ["literature"], use: { channel: process.env.PW_CHANNEL || undefined } },
    // The identity cases that need the stand-ins and the relay (tagged @network in identity-modules.spec.ts) run last.
    { name: "identity-network", testMatch: /identity-modules\.spec\.ts/, grep: NETWORK_CASES, dependencies: ["blast"], use: { channel: process.env.PW_CHANNEL || undefined } },
  ],
  webServer: {
    command: "npm run build && npm run preview",
    url: "http://localhost:4321",
    // A test build: the test endpoint map (provider URLs to the local stand-ins, which a spec starts with
    // startStandins; NCBI's BLAST URL to the relay's development server in front of the NCBI stand-in, which the BLAST
    // spec starts with startRelay) is honoured only when PUBLIC_SYNAPSE_TEST_BUILD is set; a production build ignores both.
    env: {
      PUBLIC_SYNAPSE_TEST_BUILD: "1",
      // The hero film slot is switched on in the test build (honoured only together with PUBLIC_SYNAPSE_TEST_BUILD); hero.spec.ts serves the media.
      PUBLIC_SYNAPSE_TEST_HERO_FILM: "1",
      PUBLIC_SYNAPSE_TEST_ENDPOINTS: JSON.stringify(standinEndpoints(undefined, undefined, `http://127.0.0.1:${RELAY_PORT}`)),
    },
    // Never reuse a running server: one on port 4321 may be a production build or a stale test build, which would
    // silently skip the test map. A busy port fails the run instead.
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
