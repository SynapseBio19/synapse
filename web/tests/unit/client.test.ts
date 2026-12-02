// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it } from "vitest";
import { EngineClient, EngineError, type EngineStatus } from "../../src/app/engine/client";

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;
  posted: { id: number; kind: string; fn?: string; args?: string }[] = [];
  autoBoot = true;

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(message: { id: number; kind: string; fn?: string; args?: string }) {
    this.posted.push(message);
    if (message.kind === "boot" && this.autoBoot) {
      queueMicrotask(() => this.emit({ id: message.id, kind: "booted", ready_s: 1.25 }));
    }
  }

  terminate() {
    this.terminated = true;
  }

  emit(data: unknown) {
    if (!this.terminated) this.onmessage?.({ data });
  }

  /** Deliver a message even after terminate(), like a late message in flight. */
  emitLate(data: unknown) {
    this.onmessage?.({ data });
  }

  /** Reply to the call with this id like the Python dispatcher does. */
  reply(id: number, body: { ok: unknown } | { error: { kind: string; message: string } }) {
    this.emit({ id, kind: "result", json: JSON.stringify({ id, ...body }) });
  }

  calls() {
    return this.posted.filter((m) => m.kind === "call");
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeClient() {
  const client = new EngineClient(() => new FakeWorker() as unknown as Worker);
  const statuses: EngineStatus[] = [];
  client.onStatus((s) => statuses.push(s));
  return { client, statuses };
}

beforeEach(() => {
  FakeWorker.instances = [];
});

describe("EngineClient", () => {
  it("boots and reports the ready time", async () => {
    const { client, statuses } = makeClient();
    expect(client.status).toBe("loading");
    await expect(client.boot()).resolves.toEqual({ ready_s: 1.25 });
    expect(client.status).toBe("ready");
    expect(statuses).toEqual(["ready"]);
  });

  it("serializes calls first-in first-out and sends JSON string arguments", async () => {
    const { client, statuses } = makeClient();
    await client.boot();
    const worker = FakeWorker.instances[0];
    const first = client.call("a", { x: 1 });
    const second = client.call("b");
    await tick();
    expect(worker.calls().map((m) => m.fn)).toEqual(["a"]);
    expect(JSON.parse(worker.calls()[0].args!)).toEqual({ x: 1 });
    expect(client.status).toBe("busy");
    worker.reply(worker.calls()[0].id, { ok: "A" });
    await expect(first).resolves.toBe("A");
    await tick();
    expect(worker.calls().map((m) => m.fn)).toEqual(["a", "b"]);
    expect(JSON.parse(worker.calls()[1].args!)).toEqual({});
    worker.reply(worker.calls()[1].id, { ok: "B" });
    await expect(second).resolves.toBe("B");
    await tick();
    expect(client.status).toBe("ready");
    expect(statuses).toEqual(["ready", "busy", "ready"]);
  });

  it("holds calls made before boot until the engine is ready", async () => {
    const { client } = makeClient();
    const early = client.call("a");
    const booting = client.boot();
    await booting;
    await tick();
    const worker = FakeWorker.instances[0];
    expect(worker.calls().map((m) => m.fn)).toEqual(["a"]);
    worker.reply(worker.calls()[0].id, { ok: 1 });
    await expect(early).resolves.toBe(1);
  });

  it("rejects an error reply with an EngineError of that kind", async () => {
    const { client } = makeClient();
    await client.boot();
    const worker = FakeWorker.instances[0];
    const failing = client.call("select_record", { index: 9 });
    await tick();
    worker.reply(worker.calls()[0].id, { error: { kind: "input", message: "No record with index 9." } });
    const error = await failing.then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    expect(error).toBeInstanceOf(EngineError);
    expect(error.kind).toBe("input");
    expect(error.message).toBe("No record with index 9.");
    await tick();
    expect(client.status).toBe("ready");
  });

  it("cancel rejects the running call, restarts the worker and restores before queued calls", async () => {
    const { client, statuses } = makeClient();
    await client.boot();
    const state = { records: [{ filename: "x.fasta", text: ">x\nACGT\n" }] };
    client.setRestoreState(state);
    const first = client.call("run_overview");
    const queued = client.call("run_orfs", { genetic_code: 11 });
    const outcome = first.then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    const cancelling = client.cancel();
    expect(client.status).toBe("restarting");
    const error = await outcome;
    expect(error).toBeInstanceOf(EngineError);
    expect(error.kind).toBe("cancelled");

    await tick();
    const [old, fresh] = FakeWorker.instances;
    expect(old.terminated).toBe(true);
    expect(FakeWorker.instances).toHaveLength(2);
    expect(fresh.posted.map((m) => m.kind)).toEqual(["boot", "call"]);
    expect(fresh.calls()[0].fn).toBe("restore");
    expect(JSON.parse(fresh.calls()[0].args!)).toEqual({ state });
    fresh.reply(fresh.calls()[0].id, { ok: {} });
    await cancelling;
    expect(client.status).not.toBe("restarting");

    // The queued call survives and runs after the restore.
    await tick();
    expect(fresh.calls().map((m) => m.fn)).toEqual(["restore", "run_orfs"]);
    fresh.reply(fresh.calls()[1].id, { ok: "done" });
    await expect(queued).resolves.toBe("done");
    expect(statuses).toEqual(["ready", "busy", "restarting", "ready", "busy", "ready"]);
  });

  it("keeps the restore's warnings after a cancel and after a restart, once", async () => {
    const { client } = makeClient();
    await client.boot();
    client.setRestoreState({ records: [] });
    const running = client.call("run_overview").catch(() => undefined);
    await tick();
    const cancelling = client.cancel();
    await tick();
    const fresh = FakeWorker.instances[1];
    fresh.reply(fresh.calls()[0].id, { ok: { warnings: ["The variant set could not be fully restored (step 2: variants_add)."] } });
    await cancelling;
    await running;
    expect(client.takeRestoreWarnings()).toEqual(["The variant set could not be fully restored (step 2: variants_add)."]);
    expect(client.takeRestoreWarnings()).toEqual([]);
    // A fatal reply restarts the engine the same way.
    const next = client.call("run_orfs").catch((e: EngineError) => e);
    await tick();
    fresh.emit({ id: fresh.calls()[1].id, kind: "fatal", message: "boom" });
    const error = (await next) as EngineError;
    await tick();
    const third = FakeWorker.instances[2];
    third.reply(third.calls()[0].id, { ok: { warnings: ["The declared type of record 2 could not be restored."] } });
    await error.restart;
    expect(client.takeRestoreWarnings()).toEqual(["The declared type of record 2 could not be restored."]);
  });

  it("cancel without a stored state skips the restore", async () => {
    const { client } = makeClient();
    await client.boot();
    const running = client.call("run_overview").then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    await client.cancel();
    expect((await running).kind).toBe("cancelled");
    expect(FakeWorker.instances[1].calls()).toEqual([]);
    expect(client.status).toBe("ready");
  });

  it("cancel with nothing running does nothing", async () => {
    const { client } = makeClient();
    await client.boot();
    await client.cancel();
    expect(FakeWorker.instances).toHaveLength(1);
    expect(client.status).toBe("ready");
  });

  it("goes to failed when the worker cannot boot and rejects held calls", async () => {
    const client = new EngineClient(() => {
      const worker = new FakeWorker();
      worker.autoBoot = false;
      const post = worker.postMessage.bind(worker);
      worker.postMessage = (m) => {
        post(m);
        queueMicrotask(() => worker.emit({ id: m.id, kind: "fatal", message: "no pyodide" }));
      };
      return worker as unknown as Worker;
    });
    const held = client.call("a").then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await expect(client.boot()).rejects.toMatchObject({ kind: "internal", message: "no pyodide" });
    expect(client.status).toBe("failed");
    expect((await held).kind).toBe("internal");
    await expect(client.call("b")).rejects.toBeInstanceOf(EngineError);
  });

  it("goes to failed when the restart after a cancel fails", async () => {
    let count = 0;
    const client = new EngineClient(() => {
      const worker = new FakeWorker();
      if (++count === 2) {
        worker.autoBoot = false;
        const post = worker.postMessage.bind(worker);
        worker.postMessage = (m) => {
          post(m);
          queueMicrotask(() => worker.emit({ id: m.id, kind: "fatal", message: "boom" }));
        };
      }
      return worker as unknown as Worker;
    });
    await client.boot();
    const running = client.call("a").then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    await expect(client.cancel()).rejects.toMatchObject({ kind: "internal", message: "boom" });
    expect((await running).kind).toBe("cancelled");
    expect(client.status).toBe("failed");
  });
  it("a worker crash during a call fails the engine and rejects the call as internal", async () => {
    const { client } = makeClient();
    await client.boot();
    const running = client.call("a").then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    FakeWorker.instances[0].onerror?.({ message: "worker died" });
    const error = await running;
    expect(error).toBeInstanceOf(EngineError);
    expect(error.kind).toBe("internal");
    expect(client.status).toBe("failed");
    await tick();
    expect(client.status).toBe("failed");
  });

  it("a restore error reply rejects cancel as internal, keeps the engine ready and still runs queued calls", async () => {
    const { client } = makeClient();
    await client.boot();
    client.setRestoreState({ records: [] });
    const running = client.call("a").catch(() => undefined);
    const queued = client.call("b");
    await tick();
    const cancelling = client.cancel().then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    const fresh = FakeWorker.instances[1];
    fresh.reply(fresh.calls()[0].id, { error: { kind: "input", message: "bad state" } });
    const error = await cancelling;
    await running;
    expect(error).toBeInstanceOf(EngineError);
    expect(error.kind).toBe("internal");
    expect(error.message).toBe("The session could not be restored after cancelling: bad state");
    expect(client.status).not.toBe("failed");
    await tick();
    expect(fresh.calls().map((m) => m.fn)).toEqual(["restore", "b"]);
    fresh.reply(fresh.calls()[1].id, { ok: "B" });
    await expect(queued).resolves.toBe("B");
    await tick();
    expect(client.status).toBe("ready");
  });

  it("a crash during the restore ends failed, not ready, and cancel rejects as internal", async () => {
    const { client } = makeClient();
    await client.boot();
    client.setRestoreState({ records: [] });
    const running = client.call("a").catch(() => undefined);
    const queued = client.call("b").then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    const cancelling = client.cancel().then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    FakeWorker.instances[1].onerror?.({ message: "died while restoring" });
    const error = await cancelling;
    await running;
    expect(error).toBeInstanceOf(EngineError);
    expect(error.kind).toBe("internal");
    expect(client.status).toBe("failed");
    expect((await queued).kind).toBe("internal");
    const later = await client.call("c").then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    expect(later).toBeInstanceOf(EngineError);
    expect(client.status).toBe("failed");
  });

  it("a fatal reply to a call rejects it, restarts the worker, restores and runs the next call", async () => {
    const { client, statuses } = makeClient();
    await client.boot();
    const state = { records: [{ filename: "x.fasta", text: ">x\nACGT\n" }] };
    client.setRestoreState(state);
    const running = client.call("run_orfs").then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    const queued = client.call("list_records");
    await tick();
    const old = FakeWorker.instances[0];
    old.emit({ id: old.calls()[0].id, kind: "fatal", message: "RangeError: out of memory" });
    const error = await running;
    expect(error).toBeInstanceOf(EngineError);
    expect(error.kind).toBe("internal");
    expect(error.message).toBe("The engine stopped and was restarted: RangeError: out of memory");
    expect(error.restart).toBeInstanceOf(Promise);
    await tick();
    expect(old.terminated).toBe(true);
    const fresh = FakeWorker.instances[1];
    expect(fresh.posted.map((m) => m.kind)).toEqual(["boot", "call"]);
    expect(fresh.calls()[0].fn).toBe("restore");
    expect(JSON.parse(fresh.calls()[0].args!)).toEqual({ state });
    fresh.reply(fresh.calls()[0].id, { ok: {} });
    await error.restart;
    // The queued call runs on the new worker after the restore; later calls work too.
    await tick();
    expect(fresh.calls().map((m) => m.fn)).toEqual(["restore", "list_records"]);
    fresh.reply(fresh.calls()[1].id, { ok: "listed" });
    await expect(queued).resolves.toBe("listed");
    const next = client.call("session_state");
    await tick();
    fresh.reply(fresh.calls()[2].id, { ok: "state" });
    await expect(next).resolves.toBe("state");
    await tick();
    expect(client.status).toBe("ready");
    expect(statuses).toEqual(["ready", "busy", "restarting", "ready", "busy", "ready", "busy", "ready"]);
  });

  it("a fatal reply whose restart fails leaves the engine failed", async () => {
    let count = 0;
    const client = new EngineClient(() => {
      const worker = new FakeWorker();
      if (++count === 2) {
        worker.autoBoot = false;
        const post = worker.postMessage.bind(worker);
        worker.postMessage = (m) => {
          post(m);
          queueMicrotask(() => worker.emit({ id: m.id, kind: "fatal", message: "no pyodide" }));
        };
      }
      return worker as unknown as Worker;
    });
    await client.boot();
    const running = client.call("a").then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    const old = FakeWorker.instances[0];
    old.emit({ id: old.calls()[0].id, kind: "fatal", message: "wasm trap" });
    const error = await running;
    expect(error.message).toBe("The engine stopped and was restarted: wasm trap");
    await expect(error.restart).rejects.toMatchObject({ kind: "internal", message: "no pyodide" });
    expect(client.status).toBe("failed");
    await expect(client.call("b")).rejects.toBeInstanceOf(EngineError);
  });

  it("a fatal reply to the restore after a restart fails the engine", async () => {
    let count = 0;
    const client = new EngineClient(() => {
      const worker = new FakeWorker();
      count += 1;
      return worker as unknown as Worker;
    });
    await client.boot();
    client.setRestoreState({ records: [] });
    const running = client.call("a").catch((e: EngineError) => e);
    await tick();
    const cancelling = client.cancel().then(() => { throw new Error("expected a rejection"); }, (e: EngineError) => e);
    await tick();
    const fresh = FakeWorker.instances[1];
    fresh.emit({ id: fresh.calls()[0].id, kind: "fatal", message: "wasm trap" });
    expect((await cancelling).kind).toBe("internal");
    await running;
    expect(count).toBe(2);
    expect(client.status).toBe("failed");
  });

  it("ignores a reply delivered by the old worker after the cancel", async () => {
    const { client } = makeClient();
    await client.boot();
    const old = FakeWorker.instances[0];
    const running = client.call("a").catch((e: EngineError) => e);
    await tick();
    const callId = old.calls()[0].id;
    const cancelling = client.cancel();
    old.emitLate({ id: callId, kind: "result", json: JSON.stringify({ id: callId, ok: "late" }) });
    await cancelling;
    expect(((await running) as EngineError).kind).toBe("cancelled");
    expect(client.status).toBe("ready");
  });
});
