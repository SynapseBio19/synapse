// SPDX-License-Identifier: AGPL-3.0-or-later
// The BLAST relay: forwards to NCBI's Blast.cgi only, and keeps NCBI's usage limits for all users together.
// It stores and logs no sequence and no request body.
import { TERMINAL_STATUSES, type Gate } from "./gate.ts";

export type Env = { NCBI_URL: string; TOOL: string; EMAIL: string; ALLOWED_ORIGINS: string };

/** Receives one short line per request (method, path, status). Never a body, a query or an address. */
export type Log = (line: string) => void;

export const MAX_BODY_BYTES = 100_000;
const PATH = "/Blast.cgi";

const BASE_HEADERS = { "X-Content-Type-Options": "nosniff", Vary: "Origin" };
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}$/;
const RID_PATTERN = /^[A-Z0-9_-]{1,40}$/;
/** Parameters the relay decides on; each may appear once only. */
const GUARDED = ["CMD", "RID", "FORMAT_OBJECT", "FORMAT_TYPE"];
/** Names whose other spellings (cmd, Rid, tool, email) are refused, so NCBI never sees a second, differently spelled copy. */
const RESERVED = new Set([...GUARDED, "TOOL", "EMAIL"]);

/** The configured origins exactly, or http://localhost / http://127.0.0.1 with a port (for development). */
function originAllowed(origin: string | null, configured: string): origin is string {
  if (!origin) return false;
  return LOCAL_ORIGIN.test(origin) || configured.split(",").map((item) => item.trim()).filter(Boolean).includes(origin);
}

/** Reads a request body, stopping as soon as it passes the limit; null when it is too large. */
async function readLimited(request: Request): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { body.set(part, offset); offset += part.byteLength; }
  return body;
}

function reply(status: number, text: string, origin: string | null, extra: Record<string, string> = {}): Response {
  const headers: Record<string, string> = { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8", ...extra };
  if (origin) Object.assign(headers, corsHeaders(origin));
  return new Response(text, { status, headers });
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After",
    ...BASE_HEADERS,
  };
}

const limited = (origin: string, retryAfter: number, what: string): Response =>
  reply(429, `Too many ${what}. Try again in ${retryAfter} s.`, origin, { "Retry-After": String(retryAfter) });

export async function handle(
  request: Request,
  env: Env,
  gate: Gate,
  now: () => number,
  fetchImpl: typeof fetch,
  log: Log = () => {},
): Promise<Response> {
  const response = await route(request, env, gate, now, fetchImpl);
  log(`${request.method} ${new URL(request.url).pathname} ${response.status}`);
  return response;
}

async function route(request: Request, env: Env, gate: Gate, now: () => number, fetchImpl: typeof fetch): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (!originAllowed(origin, env.ALLOWED_ORIGINS)) return reply(403, "Origin not allowed.", null);

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...corsHeaders(origin), "Access-Control-Max-Age": "86400" } });
  if (new URL(request.url).pathname !== PATH) return reply(404, "Not found.", origin);
  if (request.method !== "GET" && request.method !== "POST") return reply(405, "Method not allowed.", origin, { Allow: "GET, POST, OPTIONS" });

  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const overClient = await gate.client(ip, now());
  if (overClient) return limited(origin, overClient.retryAfter, "requests");

  const pairs: [string, string][] = [...new URL(request.url).searchParams];
  if (request.method === "POST") {
    if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_BYTES) return reply(413, "Request too large.", origin);
    const body = await readLimited(request);
    if (body === null) return reply(413, "Request too large.", origin);
    pairs.push(...new URLSearchParams(new TextDecoder().decode(body)));
  }
  for (const [key] of pairs) {
    if (key !== key.toUpperCase() && RESERVED.has(key.toUpperCase())) return reply(400, `${key.toUpperCase()} must be written in upper case.`, origin);
  }
  for (const name of GUARDED) {
    if (pairs.filter(([key]) => key === name).length > 1) return reply(400, `${name} may appear only once.`, origin);
  }
  const params = new URLSearchParams(pairs);

  const command = params.get("CMD");
  if (command !== "Put" && command !== "Get") return reply(400, "CMD must be Put or Get.", origin);

  let rid: string | null = null;
  if (command === "Put") {
    const wait = await gate.submission(now());
    if (wait) return limited(origin, wait.retryAfter, "submissions");
  } else {
    rid = params.get("RID");
    if (rid === null || !RID_PATTERN.test(rid)) return reply(400, "RID is missing or invalid.", origin);
    // A result fetch (FORMAT_TYPE, FORMAT_OBJECT not SearchInfo) is allowed only after a status poll saw READY for this
    // RID (and then at most 3 times an hour); before that NCBI answers it with the WAITING page, so it is a status request.
    const resultFetch = params.has("FORMAT_TYPE") && (params.get("FORMAT_OBJECT") ?? "").toLowerCase() !== "searchinfo";
    const decision = resultFetch ? await gate.result(rid, now()) : await gate.status(rid, now());
    if (decision.kind === "cached") {
      return new Response(`\n\tStatus=${decision.status}\n`, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=UTF-8", "X-Relay-Cache": "terminal-status", ...corsHeaders(origin) },
      });
    }
    if (decision.kind === "limited") return limited(origin, decision.retryAfter, resultFetch ? "result requests" : "status requests");
    // A result allowed by the READY cache is not parsed for a status again.
    if (resultFetch && decision.allowedByReady) rid = null;
  }

  params.set("TOOL", env.TOOL);
  if (env.EMAIL) params.set("EMAIL", env.EMAIL);
  else params.delete("EMAIL");

  // A GET carries its query in the URL, so it is bounded by the platform's URL limit, not by the 100 kB body limit.
  let upstream: Response;
  let text: string;
  try {
    upstream =
      request.method === "POST"
        ? await fetchImpl(env.NCBI_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: params.toString(),
          })
        : await fetchImpl(`${env.NCBI_URL}?${params.toString()}`, { method: "GET" });
    text = await upstream.text();
  } catch {
    return reply(502, "NCBI could not be reached.", origin);
  }

  if (rid !== null) {
    const status = /Status\s*=\s*([A-Za-z]+)/i.exec(text)?.[1]?.toUpperCase();
    if (status && (TERMINAL_STATUSES as readonly string[]).includes(status)) await gate.terminal(rid, status, now());
  }
  return new Response(text, {
    status: upstream.status,
    headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "text/plain", ...corsHeaders(origin) },
  });
}
