// SPDX-License-Identifier: AGPL-3.0-or-later
// The BLAST relay: forwards to NCBI's Blast.cgi only, and keeps NCBI's usage limits for all users together.
// It stores and logs no sequence and no request body.
import { TERMINAL_STATUSES, type Gate } from "./gate.ts";

export type Env = { NCBI_URL: string; TOOL: string; EMAIL: string; ALLOWED_ORIGINS: string };

/** Receives one short line per request (method, path, status). Never a body, a query or an address. */
export type Log = (line: string) => void;

export const MAX_BODY_BYTES = 100_000;
const PATH = "/Blast.cgi";

function reply(status: number, text: string, origin: string | null, extra: Record<string, string> = {}): Response {
  const headers: Record<string, string> = { "Content-Type": "text/plain; charset=utf-8", ...extra };
  if (origin) Object.assign(headers, corsHeaders(origin));
  return new Response(text, { status, headers });
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After",
    Vary: "Origin",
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
  const allowed = env.ALLOWED_ORIGINS.split(",").map((item) => item.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return reply(403, "Origin not allowed.", null);

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...corsHeaders(origin), "Access-Control-Max-Age": "86400" } });
  if (new URL(request.url).pathname !== PATH) return reply(404, "Not found.", origin);
  if (request.method !== "GET" && request.method !== "POST") return reply(405, "Method not allowed.", origin, { Allow: "GET, POST, OPTIONS" });

  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const overClient = await gate.client(ip, now());
  if (overClient) return limited(origin, overClient.retryAfter, "requests");

  const params = new URLSearchParams(new URL(request.url).search);
  if (request.method === "POST") {
    if (Number(request.headers.get("Content-Length") ?? 0) > MAX_BODY_BYTES) return reply(413, "Request too large.", origin);
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.byteLength > MAX_BODY_BYTES) return reply(413, "Request too large.", origin);
    for (const [name, value] of new URLSearchParams(new TextDecoder().decode(body))) params.set(name, value);
  }

  const command = params.get("CMD");
  if (command !== "Put" && command !== "Get") return reply(400, "CMD must be Put or Get.", origin);

  let rid: string | null = null;
  if (command === "Put") {
    const wait = await gate.submission(now());
    if (wait) return limited(origin, wait.retryAfter, "submissions");
  } else if (params.get("FORMAT_OBJECT") === "SearchInfo") {
    rid = params.get("RID");
    if (!rid) return reply(400, "RID is required.", origin);
    const decision = await gate.status(rid, now());
    if (decision.kind === "cached") {
      return new Response(`\n\tStatus=${decision.status}\n`, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=UTF-8", "X-Relay-Cache": "terminal-status", ...corsHeaders(origin) },
      });
    }
    if (decision.kind === "limited") return limited(origin, decision.retryAfter, "status requests");
  }

  params.set("TOOL", env.TOOL);
  if (env.EMAIL) params.set("EMAIL", env.EMAIL);
  else params.delete("EMAIL");

  let upstream: Response;
  try {
    upstream =
      request.method === "POST"
        ? await fetchImpl(env.NCBI_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: params.toString(),
          })
        : await fetchImpl(`${env.NCBI_URL}?${params.toString()}`, { method: "GET" });
  } catch {
    return reply(502, "NCBI could not be reached.", origin);
  }

  const text = await upstream.text();
  if (rid !== null) {
    const status = /Status\s*=\s*([A-Za-z]+)/i.exec(text)?.[1]?.toUpperCase();
    if (status && (TERMINAL_STATUSES as readonly string[]).includes(status)) await gate.terminal(rid, status, now());
  }
  return new Response(text, {
    status: upstream.status,
    headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "text/plain", ...corsHeaders(origin) },
  });
}
