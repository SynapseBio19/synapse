// SPDX-License-Identifier: AGPL-3.0-or-later
// Cloudflare Worker entry: wires the environment and the Durable Object into `handle`.
// The minimal Cloudflare interfaces are declared here, so no type package is needed.
import { NcbiGateObject, type DurableStorage, type Gate, type StatusDecision } from "./gate.ts";
import { handle, type Env } from "./handler.ts";

export { NcbiGateObject };

interface DurableObjectStub { fetch(request: Request): Promise<Response> }
interface DurableObjectNamespace { idFromName(name: string): unknown; get(id: unknown): DurableObjectStub }

type WorkerEnv = Env & { GATE: DurableObjectNamespace };

/** The `Gate` as seen from the Worker: small JSON calls to the one global Durable Object. */
class RemoteGate implements Gate {
  private readonly stub: DurableObjectStub;
  constructor(stub: DurableObjectStub) { this.stub = stub; }

  private async call<T>(body: Record<string, unknown>): Promise<T> {
    const response = await this.stub.fetch(new Request("https://gate.invalid/", { method: "POST", body: JSON.stringify(body) }));
    return (await response.json()) as T;
  }

  client(ip: string, now: number) { return this.call<{ retryAfter: number } | null>({ op: "client", ip, now }); }
  submission(now: number) { return this.call<{ retryAfter: number } | null>({ op: "submission", now }); }
  status(rid: string, now: number) { return this.call<StatusDecision>({ op: "status", rid, now }); }
  result(rid: string, now: number) { return this.call<StatusDecision>({ op: "result", rid, now }); }
  async terminal(rid: string, status: string, now: number) { await this.call({ op: "terminal", rid, status, now }); }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const gate = new RemoteGate(env.GATE.get(env.GATE.idFromName("ncbi")));
    return handle(request, env, gate, () => Date.now(), fetch);
  },
};

export type { DurableStorage };
