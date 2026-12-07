// SPDX-License-Identifier: AGPL-3.0-or-later
// Node development server for the BLAST relay: `node relay/dev-server.mjs <port> <NCBI Blast.cgi URL> [allowed origins]`.
// Uses the in-memory gate. Tests pass the local NCBI stand-in as the URL; it never contacts NCBI on its own.
import { createServer } from "node:http";
import { MemoryGate } from "./src/gate.ts";
import { handle } from "./src/handler.ts";

const [portArg, ncbiUrl, origins = "http://localhost:4321,http://127.0.0.1:4321"] = process.argv.slice(2);
if (!portArg || !ncbiUrl) {
  console.error("Usage: node relay/dev-server.mjs <port> <NCBI Blast.cgi URL> [comma-separated allowed origins]");
  process.exit(2);
}

const env = { NCBI_URL: ncbiUrl, TOOL: "synapse-dev", EMAIL: process.env.RELAY_EMAIL ?? "", ALLOWED_ORIGINS: origins };
const gate = new MemoryGate();
// Test hook, only with RELAY_FAKE_CLOCK=1: `POST /__advance?ms=N` moves the relay's clock forward, so tests need not wait.
let offset = 0;
const clock = () => Date.now() + offset;

const server = createServer(async (req, res) => {
  try {
    await serve(req, res);
  } catch {
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("Relay error.");
  }
});

async function serve(req, res) {
  if (process.env.RELAY_FAKE_CLOCK === "1" && req.url?.startsWith("/__advance?ms=")) {
    offset += Number(req.url.slice("/__advance?ms=".length)) || 0;
    res.writeHead(204);
    res.end();
    return;
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) if (typeof value === "string") headers.set(name, value);
  headers.set("CF-Connecting-IP", req.socket.remoteAddress ?? "unknown");
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : req;
  const request = new Request(`http://${req.headers.host ?? "localhost"}${req.url}`, { method: req.method, headers, body, duplex: "half" });
  const response = await handle(request, env, gate, clock, fetch, (line) => console.log(line));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

server.listen(Number(portArg), "127.0.0.1", () => console.log(`relay listening on ${server.address().port}`));
