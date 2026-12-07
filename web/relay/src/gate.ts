// SPDX-License-Identifier: AGPL-3.0-or-later
// The limits NCBI asks of every client, enforced for all users together: one submission per 10 seconds overall,
// one status request per minute and RID, and (our own) 30 requests per minute and client address.
// The state is rate-limit timestamps and terminal statuses by RID. No sequence and no request body ever gets here.

export const SUBMISSION_GAP_MS = 10_000;
export const STATUS_GAP_MS = 60_000;
export const TERMINAL_TTL_MS = 3_600_000;
export const CLIENT_WINDOW_MS = 60_000;
export const CLIENT_LIMIT = 30;
export const RESULT_FETCHES_PER_HOUR = 3;

export const TERMINAL_STATUSES = ["READY", "FAILED", "UNKNOWN"] as const;

export type StatusDecision =
  | { kind: "cached"; status: string }
  | { kind: "limited"; retryAfter: number }
  | { kind: "forward"; allowedByReady?: boolean };

export interface Gate {
  /** Counts one request of this client address; `retryAfter` (seconds) when the per-address limit is exceeded. */
  client(ip: string, now: number): Promise<{ retryAfter: number } | null>;
  /** Reserves a submission slot; `retryAfter` (seconds) when the last submission overall was under 10 s ago. */
  submission(now: number): Promise<{ retryAfter: number } | null>;
  /** Decides a status request for this RID and, when it is forwarded, reserves the slot. */
  status(rid: string, now: number): Promise<StatusDecision>;
  /** Decides a result fetch: allowed (3 an hour) once READY was seen for this RID, otherwise a status request. */
  result(rid: string, now: number): Promise<StatusDecision>;
  /** Remembers a terminal status (READY, FAILED, UNKNOWN) seen for this RID. */
  terminal(rid: string, status: string, now: number): Promise<void>;
}

/** Minimal asynchronous key-value storage: a Map in Node, the Durable Object's storage in Cloudflare. */
export interface Store {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<Map<string, unknown>>;
}

export class MemoryStore implements Store {
  private readonly data = new Map<string, unknown>();
  async get(key: string): Promise<unknown> { return this.data.get(key); }
  async put(key: string, value: unknown): Promise<void> { this.data.set(key, value); }
  async delete(key: string): Promise<void> { this.data.delete(key); }
  async list(prefix: string): Promise<Map<string, unknown>> {
    return new Map([...this.data].filter(([key]) => key.startsWith(prefix)));
  }
}

const seconds = (ms: number): number => Math.max(1, Math.ceil(ms / 1000));

/** Short one-way tag of a client address, so the address itself is never stored. */
async function tag(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return [...new Uint8Array(digest).slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The gate logic, written once over a `Store`. */
export class StoreGate implements Gate {
  private readonly store: Store;
  private tail: Promise<unknown> = Promise.resolve();
  constructor(store: Store) { this.store = store; }

  /** Runs calls one after the other, so each check-and-set is atomic. */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.then(work, work);
    this.tail = result.catch(() => undefined);
    return result;
  }

  client(ip: string, now: number): Promise<{ retryAfter: number } | null> {
    return this.serial(() => this.clientNow(ip, now));
  }
  submission(now: number): Promise<{ retryAfter: number } | null> {
    return this.serial(() => this.submissionNow(now));
  }
  status(rid: string, now: number): Promise<StatusDecision> {
    return this.serial(() => this.statusNow(rid, now));
  }
  result(rid: string, now: number): Promise<StatusDecision> {
    return this.serial(() => this.resultNow(rid, now));
  }
  terminal(rid: string, status: string, now: number): Promise<void> {
    return this.serial(() => this.terminalNow(rid, status, now));
  }

  private async clientNow(ip: string, now: number): Promise<{ retryAfter: number } | null> {
    await this.prune(now);
    const key = `ip:${await tag(ip)}`;
    const stamps = ((await this.store.get(key)) as number[] | undefined ?? []).filter((t) => now - t < CLIENT_WINDOW_MS);
    if (stamps.length >= CLIENT_LIMIT) {
      await this.store.put(key, stamps);
      return { retryAfter: seconds(CLIENT_WINDOW_MS - (now - stamps[0])) };
    }
    stamps.push(now);
    await this.store.put(key, stamps);
    return null;
  }

  private async submissionNow(now: number): Promise<{ retryAfter: number } | null> {
    const last = (await this.store.get("submission")) as number | undefined;
    if (last !== undefined && now - last < SUBMISSION_GAP_MS) return { retryAfter: seconds(SUBMISSION_GAP_MS - (now - last)) };
    await this.store.put("submission", now);
    return null;
  }

  private async statusNow(rid: string, now: number): Promise<StatusDecision> {
    const terminal = (await this.store.get(`done:${rid}`)) as { status: string; at: number } | undefined;
    if (terminal && now - terminal.at < TERMINAL_TTL_MS) return { kind: "cached", status: terminal.status };
    const last = (await this.store.get(`status:${rid}`)) as number | undefined;
    if (last !== undefined && now - last < STATUS_GAP_MS) return { kind: "limited", retryAfter: seconds(STATUS_GAP_MS - (now - last)) };
    await this.store.put(`status:${rid}`, now);
    return { kind: "forward" };
  }

  private async resultNow(rid: string, now: number): Promise<StatusDecision> {
    const terminal = (await this.store.get(`done:${rid}`)) as { status: string; at: number } | undefined;
    if (!terminal || now - terminal.at >= TERMINAL_TTL_MS || terminal.status !== "READY") return this.statusNow(rid, now);
    const stamps = ((await this.store.get(`result:${rid}`)) as number[] | undefined ?? []).filter((t) => now - t < TERMINAL_TTL_MS);
    if (stamps.length >= RESULT_FETCHES_PER_HOUR) return { kind: "limited", retryAfter: seconds(TERMINAL_TTL_MS - (now - stamps[0])) };
    stamps.push(now);
    await this.store.put(`result:${rid}`, stamps);
    return { kind: "forward", allowedByReady: true };
  }

  private async terminalNow(rid: string, status: string, now: number): Promise<void> {
    await this.store.put(`done:${rid}`, { status, at: now });
  }

  /** Drops expired entries, at most once a minute. */
  private async prune(now: number): Promise<void> {
    const last = (await this.store.get("pruned")) as number | undefined;
    if (last !== undefined && now - last < 60_000) return;
    await this.store.put("pruned", now);
    for (const [key, value] of await this.store.list("ip:")) {
      if ((value as number[]).every((t) => now - t >= CLIENT_WINDOW_MS)) await this.store.delete(key);
    }
    for (const [key, value] of await this.store.list("status:")) {
      if (now - (value as number) >= STATUS_GAP_MS) await this.store.delete(key);
    }
    for (const [key, value] of await this.store.list("result:")) {
      if ((value as number[]).every((t) => now - t >= TERMINAL_TTL_MS)) await this.store.delete(key);
    }
    for (const [key, value] of await this.store.list("done:")) {
      if (now - (value as { at: number }).at >= TERMINAL_TTL_MS) await this.store.delete(key);
    }
  }
}

/** For the Node development server and the tests. */
export class MemoryGate extends StoreGate {
  constructor() { super(new MemoryStore()); }
}

/** The Durable Object's state, as far as the relay uses it. */
export interface DurableStorage {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean | void>;
  list(options: { prefix: string }): Promise<Map<string, unknown>>;
}

/**
 * Cloudflare Durable Object: one global instance, the same logic as `MemoryGate`, state in its storage.
 * It answers small JSON calls from `worker.ts` (`RemoteGate`).
 */
export class NcbiGateObject {
  private readonly gate: StoreGate;
  constructor(state: { storage: DurableStorage }) {
    const storage = state.storage;
    this.gate = new StoreGate({
      get: (key) => storage.get(key),
      put: (key, value) => storage.put(key, value),
      delete: async (key) => { await storage.delete(key); },
      list: (prefix) => storage.list({ prefix }),
    });
  }

  async fetch(request: Request): Promise<Response> {
    const call = (await request.json()) as { op: string; ip?: string; rid?: string; status?: string; now: number };
    let result: unknown = null;
    if (call.op === "client") result = await this.gate.client(call.ip ?? "", call.now);
    else if (call.op === "submission") result = await this.gate.submission(call.now);
    else if (call.op === "status") result = await this.gate.status(call.rid ?? "", call.now);
    else if (call.op === "result") result = await this.gate.result(call.rid ?? "", call.now);
    else if (call.op === "terminal") await this.gate.terminal(call.rid ?? "", call.status ?? "", call.now);
    else return new Response("Unknown call.", { status: 400 });
    return Response.json(result);
  }
}
