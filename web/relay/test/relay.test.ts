// SPDX-License-Identifier: AGPL-3.0-or-later
import { spawn, type ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startStandins, loadRecording, type Standins } from "../../tests/e2e/net-standins";
import { MemoryGate, NcbiGateObject } from "../src/gate";
import { handle, type Env } from "../src/handler";

const ORIGIN = "https://synapse.test";
const ENV: Env = { NCBI_URL: "https://ncbi.test/Blast.cgi", TOOL: "synapse-test", EMAIL: "", ALLOWED_ORIGINS: `${ORIGIN}, https://synapse-gen.com` };
const SEQUENCE = "ACGTACGTTTGACCA";

type Seen = { url: string; method: string; body: string };

function setup(reply: (seen: Seen) => Response = () => new Response("ok", { status: 200, headers: { "Content-Type": "text/html" } })) {
  const seen: Seen[] = [];
  const logs: string[] = [];
  let clock = 1_000_000;
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const entry = { url: String(input), method: init?.method ?? "GET", body: String(init?.body ?? "") };
    seen.push(entry);
    return reply(entry);
  }) as typeof fetch;
  const gate = new MemoryGate();
  const call = (request: Request, env: Env = ENV) => handle(request, env, gate, () => clock, fetchImpl, (line) => logs.push(line));
  return { seen, logs, gate, call, advance: (ms: number) => { clock += ms; } };
}

const put = (fields: Record<string, string> = {}, extra: Record<string, string> = {}) =>
  new Request("https://relay.test/Blast.cgi", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded", ...extra },
    body: new URLSearchParams({ CMD: "Put", PROGRAM: "blastn", DATABASE: "nt", QUERY: SEQUENCE, ...fields }).toString(),
  });

const status = (rid: string, extra: Record<string, string> = {}) =>
  new Request(`https://relay.test/Blast.cgi?CMD=Get&RID=${rid}&FORMAT_OBJECT=SearchInfo`, { headers: { Origin: ORIGIN, ...extra } });

describe("relay rules", () => {
  it("answers an origin that is not allowed with 403 and forwards nothing", async () => {
    const { seen, call } = setup();
    const wrong = await call(new Request("https://relay.test/Blast.cgi?CMD=Get&RID=X", { headers: { Origin: "https://evil.test" } }));
    const none = await call(new Request("https://relay.test/Blast.cgi?CMD=Get&RID=X"));
    expect([wrong.status, none.status]).toEqual([403, 403]);
    expect(wrong.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(seen).toEqual([]);
  });

  it("accepts the real origin and localhost or 127.0.0.1 with a port, and rejects look-alikes", async () => {
    const { seen, call } = setup();
    let n = 0;
    const ask = (origin: string) => call(new Request(`https://relay.test/Blast.cgi?CMD=Get&RID=X${n++}&FORMAT_TYPE=XML`, { headers: { Origin: origin } }));
    for (const good of ["https://synapse-gen.com", "http://localhost:4321", "http://127.0.0.1:8080", "http://localhost:1"]) {
      expect((await ask(good)).status, good).toBe(200);
    }
    const sent = seen.length;
    for (const bad of [
      "https://synapse-gen.com.evil.com", "http://localhost.evil.com", "https://xsynapse-gen.com", "http://localhost", "http://127.0.0.1",
      "https://localhost:4321", "http://localhost:4321.evil.com", "http://localhost:123456", "http://evil.com/http://localhost:4321", "http://localhost:4321/",
    ]) {
      const refused = await ask(bad);
      expect(refused.status, bad).toBe(403);
      expect(refused.headers.get("Vary")).toBe("Origin");
      expect(refused.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
    expect(seen.length).toBe(sent);
  });

  it("answers a preflight with CORS headers for an allowed origin", async () => {
    const { seen, call } = setup();
    const response = await call(new Request("https://relay.test/Blast.cgi", { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } }));
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain("POST");
    expect(response.headers.get("Access-Control-Expose-Headers")).toContain("Retry-After");
    const refused = await call(new Request("https://relay.test/Blast.cgi", { method: "OPTIONS", headers: { Origin: "https://evil.test" } }));
    expect(refused.status).toBe(403);
    expect(seen).toEqual([]);
  });

  it("answers a path other than /Blast.cgi with 404", async () => {
    const { seen, call } = setup();
    const response = await call(new Request("https://relay.test/other?CMD=Get&RID=X", { headers: { Origin: ORIGIN } }));
    expect(response.status).toBe(404);
    expect(seen).toEqual([]);
  });

  it("answers a method other than GET or POST with 405", async () => {
    const { seen, call } = setup();
    for (const method of ["PUT", "DELETE", "PATCH"]) {
      const response = await call(new Request("https://relay.test/Blast.cgi?CMD=Get&RID=X", { method, headers: { Origin: ORIGIN } }));
      expect(response.status).toBe(405);
    }
    expect(seen).toEqual([]);
  });

  it("answers a CMD other than Put or Get with 400", async () => {
    const { seen, call } = setup();
    expect((await call(put({ CMD: "Delete" }))).status).toBe(400);
    expect((await call(new Request("https://relay.test/Blast.cgi?RID=X", { headers: { Origin: ORIGIN } }))).status).toBe(400);
    expect(seen).toEqual([]);
  });

  it("answers a body over 100 kB with 413", async () => {
    const { seen, call } = setup();
    const response = await call(put({ QUERY: "A".repeat(100_001) }));
    expect(response.status).toBe(413);
    const exact = await call(put({ QUERY: "A".repeat(99_000) }));
    expect(exact.status).toBe(200);
    expect(seen).toHaveLength(1);
  });

  it("applies the status rule to every Get that is not a result fetch", async () => {
    const { seen, call, advance } = setup(() => new Response("\n\tStatus=WAITING\n"));
    const plain = () => call(new Request("https://relay.test/Blast.cgi?CMD=Get&RID=X", { headers: { Origin: ORIGIN } }));
    expect((await plain()).status).toBe(200);
    advance(5_000);
    expect((await plain()).status).toBe(429);
    const other = () => call(new Request("https://relay.test/Blast.cgi?CMD=Get&RID=X&FORMAT_OBJECT=Alignment", { headers: { Origin: ORIGIN } }));
    expect((await other()).status).toBe(429);
    expect(seen).toHaveLength(1);
    // SearchInfo together with FORMAT_TYPE is still a status request, in any case.
    for (const word of ["SearchInfo", "searchinfo", "SEARCHINFO"]) {
      const both = await call(new Request(`https://relay.test/Blast.cgi?CMD=Get&RID=X&FORMAT_TYPE=XML&FORMAT_OBJECT=${word}`, { headers: { Origin: ORIGIN } }));
      expect(both.status).toBe(429);
    }
  });

  it("treats a result fetch before READY like a status request, in the same one-per-minute slot", async () => {
    const { seen, call, advance } = setup(() => new Response("\n\tStatus=WAITING\n"));
    const result = (format = "XML") => call(new Request(`https://relay.test/Blast.cgi?CMD=Get&RID=X&FORMAT_TYPE=${format}`, { headers: { Origin: ORIGIN } }));
    expect((await result()).status).toBe(200);
    advance(10_000);
    expect((await result("Text")).status).toBe(429);
    expect((await call(status("X"))).status).toBe(429);
    expect(seen).toHaveLength(1);
    advance(51_000);
    expect((await result()).status).toBe(200);
  });

  it("allows a result fetch after a status poll saw READY, without the minute slot, at most 3 an hour", async () => {
    const { seen, call, advance } = setup((s) => new Response(s.url.includes("FORMAT_TYPE") ? "<BlastOutput/>" : "\n\tStatus=READY\n"));
    const result = () => call(new Request("https://relay.test/Blast.cgi?CMD=Get&RID=X&FORMAT_TYPE=XML", { headers: { Origin: ORIGIN } }));
    expect((await call(status("X"))).status).toBe(200);
    advance(1_000);
    // resume(): an immediate status is served from the cache, then the result.
    expect(await (await call(status("X"))).text()).toContain("Status=READY");
    for (let i = 0; i < 3; i++) {
      const fetched = await result();
      expect(fetched.status).toBe(200);
      expect(await fetched.text()).toBe("<BlastOutput/>");
      advance(1_000);
    }
    const fourth = await result();
    expect(fourth.status).toBe(429);
    expect(Number(fourth.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(seen).toHaveLength(4);
    advance(3_600_000);
    // After an hour the READY entry is gone too: the fetch is a status request again.
    expect((await result()).status).toBe(200);
    expect(seen).toHaveLength(5);
  });

  it("answers 502 with CORS headers when the connection drops while reading NCBI's body", async () => {
    const { call } = setup(() => new Response(new ReadableStream({ start(controller) { controller.error(new Error("dropped")); } })));
    const response = await call(put());
    expect(response.status).toBe(502);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
  });

  it("rejects a duplicate CMD, RID, FORMAT_OBJECT or FORMAT_TYPE with 400, in the query and the body", async () => {
    const { seen, call } = setup();
    const get = (query: string) => call(new Request(`https://relay.test/Blast.cgi?${query}`, { headers: { Origin: ORIGIN } }));
    expect((await get("CMD=Get&CMD=Put")).status).toBe(400);
    expect((await get("CMD=Get&RID=A&RID=B")).status).toBe(400);
    expect((await get("CMD=Get&RID=A&FORMAT_OBJECT=SearchInfo&FORMAT_OBJECT=Other")).status).toBe(400);
    expect((await get("CMD=Get&RID=A&FORMAT_TYPE=XML&FORMAT_TYPE=Text")).status).toBe(400);
    const post = (body: string, query = "") => call(new Request(`https://relay.test/Blast.cgi${query}`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded" }, body }));
    expect((await post("CMD=Put&CMD=Get&QUERY=ACGT")).status).toBe(400);
    expect((await post("CMD=Put&QUERY=ACGT", "?CMD=Get")).status).toBe(400);
    expect(seen).toEqual([]);
  });

  it("rejects other spellings of guarded names, TOOL and EMAIL with 400, in the query and the body", async () => {
    const { seen, call } = setup();
    const get = (query: string) => call(new Request(`https://relay.test/Blast.cgi?${query}`, { headers: { Origin: ORIGIN } }));
    expect((await get("CMD=Get&cmd=Put&RID=A")).status).toBe(400);
    expect((await get("CMD=Get&rid=X&RID=A")).status).toBe(400);
    expect((await get("CMD=Get&RID=A&Format_Type=XML")).status).toBe(400);
    expect((await get("CMD=Get&RID=A&tool=x")).status).toBe(400);
    expect((await get("CMD=Get&RID=A&email=x")).status).toBe(400);
    const post = (body: string) => call(new Request("https://relay.test/Blast.cgi", { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded" }, body }));
    expect((await post("CMD=Put&QUERY=ACGT&Cmd=Get")).status).toBe(400);
    expect((await post("CMD=Put&QUERY=ACGT&Tool=x")).status).toBe(400);
    expect(seen).toEqual([]);
  });

  it("validates the RID", async () => {
    const { seen, call } = setup();
    const get = (rid: string) => call(new Request(`https://relay.test/Blast.cgi?CMD=Get&RID=${rid}&FORMAT_TYPE=XML`, { headers: { Origin: ORIGIN } }));
    expect((await get("A".repeat(2048))).status).toBe(400);
    expect((await get("A".repeat(41))).status).toBe(400);
    expect((await get("A%26CMD%3DPut")).status).toBe(400);
    expect((await get("")).status).toBe(400);
    expect((await call(new Request("https://relay.test/Blast.cgi?CMD=Get&FORMAT_TYPE=XML", { headers: { Origin: ORIGIN } }))).status).toBe(400);
    expect(seen).toEqual([]);
    expect((await get("A".repeat(40))).status).toBe(200);
    expect((await get("HDHFY8D5014_A-B")).status).toBe(200);
    expect((await get("hdhfy8d5014")).status).toBe(400);
    expect((await get("Abc")).status).toBe(400);
  });

  it("reads the body as a stream and stops at 100 kB, with or without a Content-Length", async () => {
    const make = (bytes: number, headers: Record<string, string> = {}, chunk = 10_000) => {
      let left = bytes;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (left <= 0) return controller.close();
          const size = Math.min(chunk, left);
          left -= size;
          controller.enqueue(new TextEncoder().encode("A".repeat(size)));
        },
      });
      return new Request("https://relay.test/Blast.cgi", {
        method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded", ...headers }, body: stream, duplex: "half",
      } as RequestInit);
    };
    const prefix = "CMD=Put&QUERY=";
    const { seen, call, advance } = setup();
    expect((await call(make(100_000 - 0, {}))).status).toBe(400); // exactly 100,000 bytes of "AAAA": accepted by the size rule, no CMD here
    const body = (bytes: number) => prefix + "A".repeat(bytes - prefix.length);
    const plain = (bytes: number, headers: Record<string, string> = {}) => new Request("https://relay.test/Blast.cgi", {
      method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded", ...headers }, body: body(bytes),
    });
    expect((await call(plain(100_000))).status).toBe(200);
    advance(11_000);
    expect((await call(plain(100_001))).status).toBe(413);
    expect((await call(make(500_000))).status).toBe(413);
    expect((await call(make(500_000, { "Content-Length": "10" }))).status).toBe(413);
    expect(seen).toHaveLength(1);
  });

  it("answers two simultaneous submissions with one success and one 429", async () => {
    const { seen, call } = setup();
    const results = await Promise.all([call(put()), call(put())]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(seen).toHaveLength(1);
  });

  it("marks responses nosniff", async () => {
    const { call } = setup();
    for (const response of [
      await call(put()),
      await call(put()),
      await call(new Request("https://relay.test/Blast.cgi", { headers: { Origin: "https://evil.test" } })),
      await call(new Request("https://relay.test/Blast.cgi", { method: "OPTIONS", headers: { Origin: ORIGIN } })),
    ]) expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("sets TOOL to the configured value and replaces the client's", async () => {
    const { seen, call } = setup();
    await call(put({ TOOL: "client-tool" }));
    const sent = new URLSearchParams(seen[0].body);
    expect(sent.getAll("TOOL")).toEqual(["synapse-test"]);
  });

  it("sets EMAIL when configured, replacing the client's, and drops a client EMAIL otherwise", async () => {
    const withEmail = setup();
    await withEmail.call(put({ EMAIL: "client@client.invalid" }), { ...ENV, EMAIL: "owner@example.invalid" });
    expect(new URLSearchParams(withEmail.seen[0].body).getAll("EMAIL")).toEqual(["owner@example.invalid"]);
    const without = setup();
    await without.call(put({ EMAIL: "client@client.invalid" }));
    expect(new URLSearchParams(without.seen[0].body).has("EMAIL")).toBe(false);
  });

  it("forwards a Put as a POST to NCBI_URL with the other fields unchanged", async () => {
    const { seen, call } = setup();
    await call(put({ EXPECT: "0.05", HITLIST_SIZE: "10" }));
    expect(seen[0].method).toBe("POST");
    expect(seen[0].url).toBe(ENV.NCBI_URL);
    const sent = new URLSearchParams(seen[0].body);
    expect(Object.fromEntries(sent)).toEqual({
      CMD: "Put", PROGRAM: "blastn", DATABASE: "nt", QUERY: SEQUENCE, EXPECT: "0.05", HITLIST_SIZE: "10", TOOL: "synapse-test",
    });
  });

  it("forwards a Get as a GET with the query unchanged except TOOL", async () => {
    const { seen, call } = setup();
    await call(new Request("https://relay.test/Blast.cgi?CMD=Get&RID=ABC123&FORMAT_TYPE=XML", { headers: { Origin: ORIGIN } }));
    expect(seen[0].method).toBe("GET");
    const url = new URL(seen[0].url);
    expect(`${url.origin}${url.pathname}`).toBe(ENV.NCBI_URL);
    expect(Object.fromEntries(url.searchParams)).toEqual({ CMD: "Get", RID: "ABC123", FORMAT_TYPE: "XML", TOOL: "synapse-test" });
  });

  it("allows one submission per 10 s overall and answers 429 with Retry-After otherwise", async () => {
    const { seen, call, advance } = setup();
    expect((await call(put())).status).toBe(200);
    advance(4_000);
    const second = await call(put(), ENV);
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toBe("6");
    expect(second.headers.get("Access-Control-Expose-Headers")).toContain("Retry-After");
    expect(seen).toHaveLength(1);
    advance(6_000);
    expect((await call(put())).status).toBe(200);
    expect(seen).toHaveLength(2);
  });

  it("counts submissions of different clients together", async () => {
    const { call } = setup();
    expect((await call(put({}, { "CF-Connecting-IP": "10.0.0.1" }))).status).toBe(200);
    expect((await call(put({}, { "CF-Connecting-IP": "10.0.0.2" }))).status).toBe(429);
  });

  it("answers a status request per RID at most once a minute, others 429", async () => {
    const { seen, call, advance } = setup(() => new Response("\n\tStatus=WAITING\n", { status: 200 }));
    expect((await call(status("RID1"))).status).toBe(200);
    advance(30_000);
    const early = await call(status("RID1"));
    expect(early.status).toBe(429);
    expect(early.headers.get("Retry-After")).toBe("30");
    expect((await call(status("RID2"))).status).toBe(200);
    advance(30_000);
    expect((await call(status("RID1"))).status).toBe(200);
    expect(seen).toHaveLength(3);
  });

  it("answers a terminal status seen within the last hour from the cache without contacting NCBI", async () => {
    for (const terminal of ["READY", "FAILED", "UNKNOWN"]) {
      const { seen, call, advance } = setup(() => new Response(`junk\n\tStatus=${terminal}\n`, { status: 200 }));
      expect((await call(status("RID1"))).status).toBe(200);
      for (let i = 0; i < 3; i++) {
        advance(1_000);
        const cached = await call(status("RID1"));
        expect(cached.status).toBe(200);
        expect(await cached.text()).toContain(`Status=${terminal}`);
      }
      expect(seen).toHaveLength(1);
      advance(3_600_000);
      expect((await call(status("RID1"))).status).toBe(200);
      expect(seen).toHaveLength(2);
    }
  });

  it("does not cache WAITING and does not let cache hits count against the one-per-minute rule", async () => {
    let answer = "\n\tStatus=WAITING\n";
    const { seen, call, advance } = setup(() => new Response(answer, { status: 200 }));
    await call(status("RID1"));
    advance(61_000);
    answer = "\n\tStatus=READY\n";
    await call(status("RID1"));
    advance(1_000);
    expect((await call(status("RID1"))).status).toBe(200);
    expect(seen).toHaveLength(2);
  });

  it("limits one client address to 30 requests a minute", async () => {
    const { seen, call, advance } = setup();
    let n = 0;
    const get = (ip: string) => call(new Request(`https://relay.test/Blast.cgi?CMD=Get&RID=X${n++}&FORMAT_TYPE=XML`, { headers: { Origin: ORIGIN, "CF-Connecting-IP": ip } }));
    for (let i = 0; i < 30; i++) expect((await get("10.0.0.1")).status).toBe(200);
    const over = await get("10.0.0.1");
    expect(over.status).toBe(429);
    expect(Number(over.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await get("10.0.0.2")).status).toBe(200);
    expect(seen).toHaveLength(31);
    advance(61_000);
    expect((await get("10.0.0.1")).status).toBe(200);
  });

  it("passes NCBI's status and body through", async () => {
    const { call } = setup(() => new Response("<html>no such thing</html>", { status: 503, headers: { "Content-Type": "text/html; charset=UTF-8" } }));
    const response = await call(new Request("https://relay.test/Blast.cgi?CMD=Get&RID=X&FORMAT_TYPE=XML", { headers: { Origin: ORIGIN } }));
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("<html>no such thing</html>");
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=UTF-8");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);
  });

  it("writes no request or response body to the log", async () => {
    const { logs, call } = setup(() => new Response("RESPONSE-BODY-MARKER Status=READY", { status: 200 }));
    await call(put({ QUERY: SEQUENCE, EMAIL: "client@client.invalid" }, { "CF-Connecting-IP": "203.0.113.9" }));
    await call(status("RID-LOG"));
    await call(put({ CMD: "Bad" }));
    expect(logs.length).toBe(3);
    const text = logs.join("\n");
    for (const secret of [SEQUENCE, "RESPONSE-BODY-MARKER", "client@client.invalid", "203.0.113.9", "RID-LOG", "QUERY"]) expect(text).not.toContain(secret);
  });
});

describe("Durable Object gate", () => {
  it("behaves like the memory gate, with its state in storage", async () => {
    const data = new Map<string, unknown>();
    const storage = {
      get: async (key: string) => data.get(key),
      put: async (key: string, value: unknown) => { data.set(key, value); },
      delete: async (key: string) => data.delete(key),
      list: async ({ prefix }: { prefix: string }) => new Map([...data].filter(([key]) => key.startsWith(prefix))),
    };
    const object = new NcbiGateObject({ storage });
    const ask = async (body: Record<string, unknown>) => (await object.fetch(new Request("https://gate.invalid/", { method: "POST", body: JSON.stringify(body) }))).json();
    expect(await ask({ op: "submission", now: 100_000 })).toBeNull();
    expect(await ask({ op: "submission", now: 104_000 })).toEqual({ retryAfter: 6 });
    expect(await ask({ op: "status", rid: "R", now: 100_000 })).toEqual({ kind: "forward" });
    expect(await ask({ op: "status", rid: "R", now: 130_000 })).toEqual({ kind: "limited", retryAfter: 30 });
    await ask({ op: "terminal", rid: "R", status: "READY", now: 131_000 });
    expect(await ask({ op: "status", rid: "R", now: 132_000 })).toEqual({ kind: "cached", status: "READY" });
    for (let i = 0; i < 30; i++) expect(await ask({ op: "client", ip: "1.2.3.4", now: 140_000 })).toBeNull();
    expect(((await ask({ op: "client", ip: "1.2.3.4", now: 140_000 })) as { retryAfter: number }).retryAfter).toBeGreaterThan(0);
    expect([...data.keys()].some((key) => key.includes("1.2.3.4"))).toBe(false);
    // Expired entries are dropped.
    await ask({ op: "client", ip: "5.6.7.8", now: 140_000 + 4_000_000 });
    expect([...data.keys()].filter((key) => key.startsWith("done:") || key.startsWith("status:"))).toEqual([]);
  });
});

describe("dev server against the NCBI stand-in", () => {
  let standins: Standins;
  let relay: ChildProcess;
  let base = "";

  beforeAll(async () => {
    standins = await startStandins({ waitingPolls: 1, literaturePort: 0, ncbiPort: 0 });
    relay = spawn(process.execPath, ["relay/dev-server.mjs", "0", `${standins.ncbiBase}/Blast.cgi`, ORIGIN], { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, RELAY_FAKE_CLOCK: "1" } });
    base = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("The relay did not start.")), 20_000);
      let text = "";
      relay.stdout!.on("data", (chunk: Buffer) => {
        text += chunk.toString();
        const match = /listening on (\d+)/.exec(text);
        if (match) { clearTimeout(timer); resolve(`http://127.0.0.1:${match[1]}`); }
      });
      relay.once("exit", () => reject(new Error("The relay exited.")));
    });
  });

  afterAll(async () => {
    relay?.kill();
    await standins?.close();
  });

  it("relays the engine's sequence: Put, WAITING, READY, then resume()'s cached status and its XML fetch", async () => {
    const rid = loadRecording().blast.rid;
    const headers = { Origin: ORIGIN };
    const advance = (ms: number) => fetch(`${base}/__advance?ms=${ms}`, { method: "POST" });
    const submitted = await fetch(`${base}/Blast.cgi`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ CMD: "Put", PROGRAM: "blastn", DATABASE: "nt", QUERY: SEQUENCE }).toString(),
    });
    expect(submitted.status).toBe(200);
    expect(await submitted.text()).toContain(`RID = ${rid}`);
    expect(submitted.headers.get("Access-Control-Allow-Origin")).toBe(ORIGIN);

    const query = `${base}/Blast.cgi?CMD=Get&RID=${rid}&FORMAT_OBJECT=SearchInfo`;
    const xmlQuery = `${base}/Blast.cgi?CMD=Get&RID=${rid}&FORMAT_TYPE=XML`;
    expect(await (await fetch(query, { headers })).text()).toContain("Status=WAITING");
    expect((await fetch(query, { headers })).status).toBe(429);
    // Before READY a result fetch is a status request and finds the minute slot taken.
    expect((await fetch(xmlQuery, { headers })).status).toBe(429);
    expect(standins.ncbiCalls().log).toEqual(["POST Put", "GET Get"]);

    await advance(61_000);
    expect(await (await fetch(query, { headers })).text()).toContain("Status=READY");
    // resume(): one immediate status (from the cache), then the XML (allowed by READY).
    const cached = await fetch(query, { headers });
    expect(cached.headers.get("X-Relay-Cache")).toBe("terminal-status");
    expect(await cached.text()).toContain("Status=READY");
    const xml = await fetch(xmlQuery, { headers });
    expect(xml.status).toBe(200);
    expect(await xml.text()).toContain("<BlastOutput");
    expect(standins.ncbiCalls()).toMatchObject({ put: 1, status: 2, xml: 1, total: 4 });

    const refused = await fetch(query, { headers: { Origin: "https://evil.test" } });
    expect(refused.status).toBe(403);
    expect(standins.ncbiCalls().total).toBe(4);
  });
});
