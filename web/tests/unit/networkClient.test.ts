// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it } from "vitest";
import { EngineError } from "../../src/app/engine/protocol";
import { NetworkClient } from "../../src/app/engine/networkClient";
import { blastAvailable, endpointsFrom } from "../../src/app/engine/endpoints";

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  static slowBoot = false;
  terminated = false;
  posted: { id: number; kind: string; fn?: string; args?: string }[] = [];

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(message: { id: number; kind: string; fn?: string; args?: string }) {
    this.posted.push(message);
    if (message.kind === "boot" && !FakeWorker.slowBoot) {
      queueMicrotask(() => this.emit({ id: message.id, kind: "booted", ready_s: 0.5 }));
    }
  }

  terminate() {
    this.terminated = true;
  }

  emit(data: unknown) {
    if (!this.terminated) this.onmessage?.({ data });
  }

  calls() {
    return this.posted.filter((m) => m.kind === "call");
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeClient() {
  return new NetworkClient(() => new FakeWorker() as unknown as Worker);
}

beforeEach(() => {
  FakeWorker.instances = [];
});

describe("NetworkClient", () => {
  it("starts no worker until the first call", async () => {
    const client = makeClient();
    expect(FakeWorker.instances).toHaveLength(0);
    expect(client.started).toBe(false);
    const result = client.call("search", { q: 1 });
    await tick();
    expect(FakeWorker.instances).toHaveLength(1);
    expect(client.started).toBe(true);
    const worker = FakeWorker.instances[0];
    expect(worker.calls().map((m) => m.fn)).toEqual(["search"]);
    worker.emit({ id: worker.calls()[0].id, kind: "result", json: JSON.stringify({ id: 1, ok: "R" }) });
    await expect(result).resolves.toBe("R");
  });

  it("cancel terminates the worker, rejects the pending call as cancelled and the next call starts a fresh worker", async () => {
    const client = makeClient();
    const pending = client.call("search");
    await tick();
    const first = FakeWorker.instances[0];
    const cancelled = client.cancel();
    await expect(pending).rejects.toMatchObject({ kind: "cancelled" });
    await cancelled;
    expect(first.terminated).toBe(true);
    expect(FakeWorker.instances).toHaveLength(2);
    const next = client.call("again");
    await tick();
    const second = FakeWorker.instances[1];
    expect(second.calls().map((m) => m.fn)).toEqual(["again"]);
    second.emit({ id: second.calls()[0].id, kind: "result", json: JSON.stringify({ id: 1, ok: 1 }) });
    await expect(next).resolves.toBe(1);
  });

  it("cancel while the worker is still booting waits for the boot and then cancels the queued call", async () => {
    FakeWorker.slowBoot = true;
    try {
      const client = makeClient();
      const pending = client.call("search");
      await tick();
      const first = FakeWorker.instances[0];
      const cancelled = client.cancel();
      FakeWorker.slowBoot = false;
      first.emit({ id: first.posted[0].id, kind: "booted", ready_s: 0.5 });
      await expect(pending).rejects.toMatchObject({ kind: "cancelled" });
      await cancelled;
      expect(first.terminated).toBe(true);
    } finally {
      FakeWorker.slowBoot = false;
    }
  });

  it("cancel without a running call does nothing", async () => {
    const client = makeClient();
    await client.cancel();
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it("reports an engine failure of a call with its kind", async () => {
    const client = makeClient();
    const pending = client.call("search");
    await tick();
    const worker = FakeWorker.instances[0];
    worker.emit({ id: worker.calls()[0].id, kind: "result", json: JSON.stringify({ id: 1, error: { kind: "input", message: "bad" } }) });
    await expect(pending).rejects.toBeInstanceOf(EngineError);
  });
});

describe("endpoints", () => {
  const NCBI = "https://blast.ncbi.nlm.nih.gov/Blast.cgi";

  it("has no mapping and no BLAST without a relay", () => {
    expect(endpointsFrom({})).toEqual({});
    expect(blastAvailable({})).toBe(false);
    expect(blastAvailable({ PUBLIC_BLAST_RELAY_URL: "  " })).toBe(false);
  });

  it("maps NCBI's BLAST URL to the relay", () => {
    const env = { PUBLIC_BLAST_RELAY_URL: "https://relay.example.test/blast" };
    expect(endpointsFrom(env)).toEqual({ [NCBI]: "https://relay.example.test/blast" });
    expect(blastAvailable(env)).toBe(true);
  });

  it("reads the test map only in a test build", () => {
    const map = JSON.stringify({ "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi": "http://127.0.0.1:9/e" });
    const test = { PUBLIC_SYNAPSE_TEST_BUILD: "1", PUBLIC_SYNAPSE_TEST_ENDPOINTS: map, PUBLIC_BLAST_RELAY_URL: "https://r.example.test/b" };
    expect(endpointsFrom(test)).toEqual({
      [NCBI]: "https://r.example.test/b",
      "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi": "http://127.0.0.1:9/e",
    });
    // A production build never honours it, whatever the variable holds.
    expect(endpointsFrom({ PUBLIC_SYNAPSE_TEST_ENDPOINTS: map })).toEqual({});
    expect(endpointsFrom({ PUBLIC_SYNAPSE_TEST_BUILD: "0", PUBLIC_SYNAPSE_TEST_ENDPOINTS: map })).toEqual({});
  });

  it("ignores a malformed or non-string test map", () => {
    expect(endpointsFrom({ PUBLIC_SYNAPSE_TEST_BUILD: "1", PUBLIC_SYNAPSE_TEST_ENDPOINTS: "{nope" })).toEqual({});
    expect(endpointsFrom({ PUBLIC_SYNAPSE_TEST_BUILD: "1", PUBLIC_SYNAPSE_TEST_ENDPOINTS: '{"a": 1, "b": "c"}' })).toEqual({ b: "c" });
    expect(endpointsFrom({ PUBLIC_SYNAPSE_TEST_BUILD: "1", PUBLIC_SYNAPSE_TEST_ENDPOINTS: "[1]" })).toEqual({});
  });
});
