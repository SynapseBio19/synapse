// SPDX-License-Identifier: AGPL-3.0-or-later
// Local stand-ins for the literature providers and NCBI BLAST, serving the recordings in tests/fixtures/network.
// No test contacts a live service. The rules are the ones of web/engine/tests/recorded_open_request.py (its docstring).
import { readFileSync } from "node:fs";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";

const FIXTURES = fileURLToPath(new URL("../fixtures/network/", import.meta.url));

/** Fixed ports: the test build bakes the stand-in URLs into the page at build time (PUBLIC_SYNAPSE_TEST_ENDPOINTS). */
export const LITERATURE_PORT = 4391;
export const NCBI_PORT = 4392;
/** The relay's development server (web/relay/dev-server.mjs) in front of the NCBI stand-in, for the BLAST specs. */
export const RELAY_PORT = 4393;
export const NCBI_BLAST_URL = "https://blast.ncbi.nlm.nih.gov/Blast.cgi";

type Entry = { file: string; status: number; content_type: string };
type Recording = {
  query: string;
  literature: Record<string, Entry>;
  blast: { rid: string; waiting_recorded: boolean; query: string; program: string; database: string };
};

export function loadRecording(): Recording {
  return JSON.parse(readFileSync(`${FIXTURES}recording.json`, "utf-8")) as Recording;
}

const fixture = (relative: string): Buffer => readFileSync(`${FIXTURES}${relative}`);

/**
 * The test map for a test build: original provider and BLAST URLs (origin + path) to the stand-ins. Pass it as
 * `PUBLIC_SYNAPSE_TEST_ENDPOINTS` (JSON) when building.
 */
export function standinEndpoints(
  literatureBase = `http://127.0.0.1:${LITERATURE_PORT}`,
  ncbiBase = `http://127.0.0.1:${NCBI_PORT}`,
  /** Where the page sends BLAST requests: the NCBI stand-in itself (default) or the relay in front of it. */
  blastBase = ncbiBase,
): Record<string, string> {
  const map: Record<string, string> = { [NCBI_BLAST_URL]: `${blastBase}/Blast.cgi` };
  for (const key of Object.keys(loadRecording().literature)) {
    const url = new URL(key.split(" ", 2)[1]);
    map[`${url.origin}${url.pathname}`] = `${literatureBase}/${url.host}${url.pathname}`;
  }
  return map;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "Retry-After",
};

function reply(res: ServerResponse, status: number, contentType: string, body: Buffer | string): void {
  res.writeHead(status, { ...CORS, "Content-Type": contentType });
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf-8");
}

export type NcbiCalls = {
  /** Every request as `METHOD CMD`, in order. */
  log: string[];
  put: number;
  status: number;
  xml: number;
  total: number;
  /** The form fields of every request (the query string and the body together), in order: what NCBI received. */
  forms: Record<string, string>[];
};

export type Standins = {
  /** Base URL of the literature stand-in: `<base>/<host>/<path>` answers like the provider. */
  literatureBase: string;
  /** Base URL of the BLAST stand-in: `<base>/Blast.cgi`. */
  ncbiBase: string;
  /** The NCBI stand-in's counters since the last `resetNcbi`. */
  ncbiCalls(): NcbiCalls;
  /** Zeroes the counters and the WAITING sequence. */
  resetNcbi(): void;
  /** Every literature request URL (path and query) received. */
  literatureCalls(): string[];
  /** Delays every literature answer by `ms` (0 = none), for a search that stays under way while a test does other work. */
  delayLiterature(ms: number): void;
  /** Answers 503 to every literature request whose path contains `pathPart` (null = none): a provider that fails. */
  failLiterature(pathPart: string | null): void;
  close(): Promise<void>;
};

export type StandinOptions = {
  /** Status requests answered WAITING before READY (default 1). */
  waitingPolls?: number;
  /** 0 picks a free port (the test build needs the fixed defaults). */
  literaturePort?: number;
  ncbiPort?: number;
};

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });
}

export async function startStandins(options: StandinOptions = {}): Promise<Standins> {
  const recording = loadRecording();
  const waitingPolls = options.waitingPolls ?? 1;
  const byEndpoint = new Map<string, string>();
  for (const key of Object.keys(recording.literature)) {
    const url = new URL(key.split(" ", 2)[1]);
    if (!byEndpoint.has(url.host + url.pathname)) byEndpoint.set(url.host + url.pathname, key);
  }

  const literatureLog: string[] = [];
  let literatureDelay = 0;
  let literatureFailure: string | null = null;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const pause = (ms: number) => new Promise<void>((resolve) => {
    const timer = setTimeout(() => { timers.delete(timer); resolve(); }, ms);
    timers.add(timer);
  });
  const serveLiterature = async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === "OPTIONS") return reply(res, 204, "text/plain", "");
    const incoming = new URL(req.url ?? "/", "http://127.0.0.1");
    literatureLog.push(incoming.pathname + incoming.search);
    if (literatureDelay > 0) await pause(literatureDelay);
    if (literatureFailure !== null && incoming.pathname.includes(literatureFailure)) {
      return reply(res, 503, "text/plain", "Service unavailable");
    }
    // `/<host>/<path>?<query>`: the recorded key is `GET https://<host><path>?<query>`.
    const original = `https://${incoming.pathname.slice(1)}${incoming.search}`;
    let key = `${req.method} ${original}`;
    if (!(key in recording.literature)) key = byEndpoint.get(incoming.pathname.slice(1)) ?? "";
    const entry = recording.literature[key];
    if (!entry) return reply(res, 404, "text/plain", "No recording for this request.");
    reply(res, entry.status, entry.content_type, fixture(entry.file));
  };
  // A request that fails or whose connection was closed during the delay must not become an unhandled rejection.
  const literature = createServer((req, res) => {
    serveLiterature(req, res).catch(() => {
      if (!res.headersSent) reply(res, 500, "text/plain", "Stand-in error.");
      else res.destroy();
    });
  });

  let calls: NcbiCalls = { log: [], put: 0, status: 0, xml: 0, total: 0, forms: [] };
  const ncbi = createServer(async (req, res) => {
    if (req.method === "OPTIONS") return reply(res, 204, "text/plain", "");
    const incoming = new URL(req.url ?? "/", "http://127.0.0.1");
    if (incoming.pathname !== "/Blast.cgi") return reply(res, 404, "text/plain", "No recording for this request.");
    const fields = new URLSearchParams(incoming.search);
    if (req.method === "POST") for (const [name, value] of new URLSearchParams(await readBody(req))) fields.set(name, value);
    const command = fields.get("CMD") ?? "";
    calls.forms.push(Object.fromEntries(fields));
    calls.log.push(`${req.method} ${command}`);
    calls.total += 1;
    const html = "text/html; charset=UTF-8";
    if (req.method === "POST" && command === "Put") {
      calls.put += 1;
      return reply(res, 200, html, fixture("blast/put.txt"));
    }
    if (req.method === "GET" && command === "Get") {
      if (fields.get("RID") !== recording.blast.rid) return reply(res, 200, html, "\n\tStatus=UNKNOWN\n");
      if (fields.get("FORMAT_OBJECT") === "SearchInfo") {
        calls.status += 1;
        const waiting = calls.status <= waitingPolls && recording.blast.waiting_recorded;
        return reply(res, 200, html, fixture(waiting ? "blast/waiting.txt" : "blast/ready.txt"));
      }
      if (fields.get("FORMAT_TYPE") === "XML") {
        calls.xml += 1;
        return reply(res, 200, "application/xml", fixture("blast/result.xml"));
      }
    }
    reply(res, 400, "text/plain", "Unsupported BLAST request.");
  });

  const literaturePort = await listen(literature, options.literaturePort ?? LITERATURE_PORT);
  let ncbiPort: number;
  try {
    ncbiPort = await listen(ncbi, options.ncbiPort ?? NCBI_PORT);
  } catch (error) {
    literature.close();
    throw error;
  }

  const closeServer = (server: Server) => new Promise<void>((resolve) => { for (const timer of timers) clearTimeout(timer); timers.clear(); server.closeAllConnections(); server.close(() => resolve()); });
  return {
    literatureBase: `http://127.0.0.1:${literaturePort}`,
    ncbiBase: `http://127.0.0.1:${ncbiPort}`,
    ncbiCalls: () => ({ ...calls, log: [...calls.log], forms: calls.forms.map((form) => ({ ...form })) }),
    resetNcbi: () => { calls = { log: [], put: 0, status: 0, xml: 0, total: 0, forms: [] }; },
    literatureCalls: () => [...literatureLog],
    delayLiterature: (ms) => { literatureDelay = ms; },
    failLiterature: (pathPart) => { literatureFailure = pathPart; },
    close: async () => { await Promise.all([closeServer(literature), closeServer(ncbi)]); },
  };
}

export type Relay = {
  /** Base URL of the relay: `<base>/Blast.cgi`. */
  base: string;
  /** Moves the relay's own clock forward (its limits are in its time, not the page's). */
  advance(ms: number): Promise<void>;
  close(): Promise<void>;
};

/**
 * Starts the relay's development server on its fixed port in front of the NCBI stand-in, with its fake clock
 * (`RELAY_FAKE_CLOCK=1`, `POST /__advance?ms=N`). The page's time is moved with Playwright's `page.clock`.
 */
export async function startRelay(ncbiBase = `http://127.0.0.1:${NCBI_PORT}`, port = RELAY_PORT): Promise<Relay> {
  const script = fileURLToPath(new URL("../../relay/dev-server.mjs", import.meta.url));
  const child: ChildProcess = spawn(process.execPath, [script, String(port), `${ncbiBase}/Blast.cgi`], {
    env: { ...process.env, RELAY_FAKE_CLOCK: "1", RELAY_EMAIL: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The relay did not start.")), 20_000);
    child.once("error", reject);
    child.once("exit", (code) => reject(new Error(`The relay exited with code ${code}.`)));
    child.stdout!.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("relay listening")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr!.on("data", () => undefined);
  });
  const base = `http://127.0.0.1:${port}`;
  return {
    base,
    advance: async (ms) => {
      const answer = await fetch(`${base}/__advance?ms=${ms}`, { method: "POST" });
      if (answer.status !== 204) throw new Error(`The relay's clock was not advanced (${answer.status}).`);
    },
    close: () => new Promise<void>((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.removeAllListeners("exit");
      child.once("exit", () => resolve());
      child.kill();
    }),
  };
}
