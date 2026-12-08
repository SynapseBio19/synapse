// SPDX-License-Identifier: AGPL-3.0-or-later
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

// The bytes 0x00..0xFF, so every value from 0x80 up must survive the x-user-defined decoding.
const ALL_BYTES = Buffer.from(Array.from({ length: 256 }, (_, i) => i));

let server: Server;
let base: string;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Retry-After, X-Probe" };
    if (req.url?.startsWith("/bytes")) {
      res.writeHead(200, { ...cors, "Content-Type": "application/octet-stream", "X-Probe": "yes" });
      res.end(ALL_BYTES);
    } else if (req.url?.startsWith("/limited")) {
      res.writeHead(429, { ...cors, "Retry-After": "7", "Content-Type": "text/plain" });
      res.end("slow down");
    } else {
      res.writeHead(404, cors).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

type Probe = { status?: number; headers?: Record<string, string>; body?: string; error?: string; reason?: string };

async function probe(page: import("@playwright/test").Page, url: string): Promise<Probe> {
  return page.evaluate(
    (u) => (window as unknown as { __network: { call(fn: string, args: object): Promise<unknown> } }).__network.call("__open_request", { url: u }),
    url,
  ) as Promise<Probe>;
}

test("the transport in the network worker: bytes round-trip, a 429 is an HTTPError, a closed port is a URLError", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/app?test=1");
  await page.waitForFunction(() => "__network" in window);

  const bytes = await probe(page, `${base}/bytes`);
  expect(bytes.status).toBe(200);
  expect(Buffer.from(bytes.body!, "base64").equals(ALL_BYTES)).toBe(true);
  expect(bytes.headers!["x-probe"] ?? bytes.headers!["X-Probe"]).toBe("yes");

  const limited = await probe(page, `${base}/limited`);
  expect(limited.error).toBe("HTTPError");
  expect(limited.status).toBe(429);
  const retry = Object.entries(limited.headers!).find(([name]) => name.toLowerCase() === "retry-after");
  expect(retry?.[1]).toBe("7");
  expect(Buffer.from(limited.body!, "base64").toString()).toBe("slow down");

  // A port that nothing listens on: ask the system for a free port, then close the server that held it.
  const closed = await new Promise<number>((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const port = (s.address() as AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
  const unreachable = await probe(page, `http://127.0.0.1:${closed}/`);
  expect(unreachable.error).toBe("URLError");
});
