// SPDX-License-Identifier: AGPL-3.0-or-later
import { spawnSync } from "node:child_process";
import { defineConfig } from "@playwright/test";

const PORT = 4321;

// A busy port stops the run with a clear message: Playwright's own check can miss a server that listens on one
// address family only, and astro preview would then quietly move to another port.
// (The workers load this file again while the server runs, so only the main process probes.)
const probe = process.env.TEST_WORKER_INDEX !== undefined ? undefined : spawnSync(process.execPath, ["-e", `
  const net = require("node:net");
  let open = false, left = 2;
  for (const host of ["127.0.0.1", "::1"]) {
    const socket = net.connect({ port: ${PORT}, host });
    const done = () => { socket.destroy(); if (--left === 0) process.exit(open ? 3 : 0); };
    socket.on("connect", () => { open = true; done(); });
    socket.on("error", done);
  }
`], { timeout: 10_000 });
if (probe && probe.status !== 0 && probe.status !== 3) {
  // A probe that did not run (no exit status, a timeout, a crash) proves nothing about the port: stop.
  throw new Error(`The check whether port ${PORT} is free did not finish (status ${probe.status}, ${probe.error?.message ?? "no error message"}). Run again.`);
}
if (probe?.status === 3) {
  throw new Error(`Port ${PORT} is already in use. "npm run screens" never reuses a running server: stop whatever listens on port ${PORT} and run it again.`);
}

// `npm run screens`: builds the production site, serves it on port 4321 and takes the screenshots of public/screens.
// Run by hand; the normal configuration (playwright.config.ts, testDir tests/e2e) never picks this folder up.
// The build is the production build: PUBLIC_SYNAPSE_TEST* variables of the environment are removed.
const env: Record<string, string> = {};
for (const [name, value] of Object.entries(process.env)) {
  if (value !== undefined && !name.startsWith("PUBLIC_SYNAPSE_TEST")) env[name] = value;
}

export default defineConfig({
  testDir: "tests/screens",
  workers: 1,
  timeout: 280_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PW_CHANNEL || undefined,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  },
  webServer: {
    command: "npm run build && npm run preview",
    url: `http://localhost:${PORT}`,
    env,
    // A busy port stops the run: a server that is already there may be a test build or a stale build, and the pictures
    // must show the production build made from this commit.
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
