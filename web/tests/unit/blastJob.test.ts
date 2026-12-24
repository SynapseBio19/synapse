// SPDX-License-Identifier: AGPL-3.0-or-later
import { beforeEach, describe, expect, it } from "vitest";
import type { BlastJob } from "../../src/app/persistence/projectFile";
import {
  BlastStore,
  busyText,
  type BlastEngine,
  type BlastOptions,
  type BlastRequest,
  type Clock,
} from "../../src/app/state/blast.svelte";
import { BLAST_FOLLOW_UP } from "../../src/site/content/legal";

// The loop's timing is the unit under test: the engine is a script that answers each bridge call (the bridge itself is
// proven in web/engine/tests/test_blast_module.py). The numbers the loop reads from the engine (the poll interval and
// the number of status retries) are the options the script returns, never typed in the store.
const POLL = 60;
const RETRIES = 3;
const RID = "HDHFY8D5014";

const OPTIONS: BlastOptions = {
  programs: [{ name: "blastn", query_type: "DNA", database_type: "nucleotide", description: "x" }],
  remote_databases: [{ name: "nt", type: "nucleotide", description: "x" }],
  defaults: { evalue: 10, max_target_seqs: 50, word_size: null },
  relay_configured: true,
  status_retries: RETRIES,
  poll_interval: POLL,
  texts: {},
};

class FakeClock implements Clock {
  t = 0;
  private id = 0;
  private timers: { id: number; at: number; fn: () => void }[] = [];
  now(): number {
    return this.t;
  }
  setTimeout(fn: () => void, ms: number): unknown {
    this.id += 1;
    this.timers.push({ id: this.id, at: this.t + ms, fn });
    return this.id;
  }
  clearTimeout(handle: unknown): void {
    this.timers = this.timers.filter((timer) => timer.id !== handle);
  }
  get pending(): number {
    return this.timers.length;
  }
  /** Moves time forward, running every timer that falls due on the way, in order. */
  async advance(ms: number): Promise<void> {
    const end = this.t + ms;
    for (;;) {
      await settle();
      const due = this.timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      this.timers = this.timers.filter((timer) => timer !== due);
      this.t = Math.max(this.t, due.at);
      due.fn();
    }
    this.t = end;
    await settle();
  }
}

/** Lets every pending promise chain finish (the clock is fake; this is one real macrotask). */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

type Handler = (args: Record<string, any>, n: number) => unknown;

class FakeEngine implements BlastEngine {
  calls: { fn: string; args: Record<string, any>; at: number; changes?: boolean }[] = [];
  jobs: BlastJob[] = [];
  private counts: Record<string, number> = {};
  constructor(private clock: FakeClock, private handlers: Record<string, Handler> = {}) {}
  at(fn: string): number[] {
    return this.calls.filter((call) => call.fn === fn).map((call) => call.at / 1000);
  }
  count(fn: string): number {
    return this.calls.filter((call) => call.fn === fn).length;
  }
  async call<T>(fn: string, args: Record<string, any> = {}, changes?: boolean): Promise<T> {
    this.calls.push({ fn, args, at: this.clock.t, changes });
    this.counts[fn] = (this.counts[fn] ?? 0) + 1;
    const handler = this.handlers[fn];
    if (handler) {
      const value = handler(args, this.counts[fn]);
      if (value instanceof Error) throw value;
      return value as T;
    }
    switch (fn) {
      case "blast_options":
        return OPTIONS as T;
      case "blast_jobs":
        return this.jobs.map((job) => ({ ...job })) as T;
      case "blast_submit": {
        const job = jobOf({ rid: RID, rtoe: 67 });
        this.jobs = [job];
        return { rid: RID, rtoe: 67, submitted_at: job.submitted_at, query_name: "q", query_sha256: "00" } as T;
      }
      case "blast_status":
        return { status: "WAITING" } as T;
      case "blast_collect":
        return { result_id: "blast-1", module: "blast", data: {} } as T;
      case "blast_job_update":
        this.jobs = this.jobs.map((job) => (job.rid === args.rid ? { ...job, ...args } : job));
        return this.jobs.find((job) => job.rid === args.rid) as T;
      case "blast_resume_rid":
        this.jobs = [jobOf({ rid: args.rid, program: null, database: null, query_name: null, rtoe: null })];
        return this.jobs[0] as T;
      case "blast_job_remove":
        this.jobs = this.jobs.filter((job) => job.rid !== args.rid);
        return { removed: args.rid } as T;
    }
    throw new Error(`Unexpected call: ${fn}`);
  }
}

function jobOf(patch: Partial<BlastJob> = {}): BlastJob {
  return {
    rid: RID, program: "blastn", database: "nt", query_name: "q", query_sha256: "00",
    submitted_at: "2026-12-01T10:00:00+00:00", rtoe: 67, state: "WAITING", next_check_at: null, message: "",
    parameters: { evalue: 10, max_target_seqs: 5, word_size: null }, source: { record: 0 }, ...patch,
  };
}

const REQUEST: BlastRequest = {
  source: { record: 0 }, program: "blastn", database: "nt", parameters: { evalue: 10 }, consent: true,
};

let clock: FakeClock;
beforeEach(() => {
  clock = new FakeClock();
});

function setup(handlers: Record<string, Handler> = {}) {
  const engine = new FakeEngine(clock, handlers);
  return { engine, store: new BlastStore(clock, engine) };
}

describe("the job loop's timing", () => {
  it("submits at 0, asks first at max(rtoe, 60) s, then once a minute, and collects when ready", async () => {
    const { engine, store } = setup({ blast_status: (_a, n) => ({ status: n < 3 ? "WAITING" : "READY" }) });
    await store.start(REQUEST);
    expect(engine.at("blast_submit")).toEqual([0]);
    expect(store.jobs.map((job) => job.state)).toEqual(["WAITING"]);
    await clock.advance(66_999);
    expect(engine.count("blast_status")).toBe(0);
    await clock.advance(1);
    expect(engine.at("blast_status")).toEqual([67]);
    await clock.advance(200_000);
    expect(engine.at("blast_status")).toEqual([67, 127, 187]);
    expect(engine.at("blast_collect")).toEqual([187]);
    expect(store.result?.result_id).toBe("blast-1");
    expect(store.resultRid).toBe(RID);
    expect(store.jobs[0].state).toBe("DONE");
    expect(clock.pending).toBe(0);
  });

  it("keeps the last status NCBI reported for the job panel", async () => {
    const { store } = setup({ blast_status: (_a, n) => ({ status: n < 2 ? "WAITING" : "READY" }) });
    await store.start(REQUEST);
    await clock.advance(67_000);
    expect(store.statuses[RID]).toBe("WAITING");
    await clock.advance(60_000);
    expect(store.statuses[RID]).toBe("READY");
    store.reset();
    expect(store.statuses).toEqual({});
  });

  it("shows the busy text for a collection the relay asks to wait for, tries again after its seconds and clears the text", async () => {
    const { engine, store } = setup({
      blast_status: () => ({ status: "READY" }),
      blast_collect: (_a, n) => (n === 1 ? { retry_after: 90 } : { result_id: "blast-1", module: "blast", data: {} }),
    });
    await store.start(REQUEST);
    await clock.advance(67_000);
    expect(store.waits[RID]).toEqual({ seconds: 90, text: "NCBI searches are busy; trying again in 2 minutes" });
    expect(store.jobs[0].state).toBe("WAITING");
    await clock.advance(90_000);
    expect(engine.count("blast_collect")).toBe(2);
    expect(store.waits[RID]).toBeUndefined();
    expect(store.jobs[0].state).toBe("DONE");
  });

  it("shows the busy text for a status request the relay asks to wait for", async () => {
    const { store } = setup({ blast_status: (_a, n) => (n === 1 ? { retry_after: 30 } : { status: "WAITING" }) });
    await store.start(REQUEST);
    await clock.advance(67_000);
    expect(store.waits[RID].text).toBe("NCBI searches are busy; trying again in 1 minute");
    await clock.advance(30_000);
    expect(store.waits[RID]).toBeUndefined();
  });

  it("waits the poll interval when NCBI's estimate is shorter or missing", async () => {
    for (const rtoe of [5, null]) {
      const { engine, store } = setup({
        blast_submit: () => ({ rid: RID, rtoe, submitted_at: "t", query_name: "q", query_sha256: "00" }),
      });
      engine.jobs = [jobOf({ rtoe })];
      const start = clock.t;
      await store.start(REQUEST);
      await clock.advance(120_000);
      expect(engine.at("blast_status")[0]).toBe((start + POLL * 1000) / 1000);
    }
  });

  it("collects with the job, so the engine can rebuild the query after a reload", async () => {
    const { engine, store } = setup({ blast_status: () => ({ status: "READY" }) });
    await store.start(REQUEST);
    await clock.advance(67_000);
    const collect = engine.calls.find((call) => call.fn === "blast_collect")!;
    expect(collect.args.rid).toBe(RID);
    expect(collect.args.job.query_sha256).toBe("00");
  });

  it("shows the busy text in whole minutes rounded up and submits again after the relay's seconds", async () => {
    const { engine, store } = setup({
      blast_submit: (_a, n) =>
        n === 1
          ? { retry_after: 90 }
          : { rid: RID, rtoe: 67, submitted_at: "t", query_name: "q", query_sha256: "00" },
    });
    engine.jobs = [];
    const started = store.start(REQUEST);
    await started;
    expect(store.busy).toEqual({ seconds: 90, text: "NCBI searches are busy; trying again in 2 minutes" });
    expect(store.starting).toBe(true);
    await clock.advance(89_999);
    expect(engine.count("blast_submit")).toBe(1);
    engine.jobs = [jobOf()];
    await clock.advance(1);
    expect(engine.at("blast_submit")).toEqual([0, 90]);
    expect(store.busy).toBeNull();
    expect(store.starting).toBe(false);
    // The first status request comes max(rtoe, poll) after the submission that succeeded.
    await clock.advance(67_000);
    expect(engine.at("blast_status")).toEqual([157]);
  });

  it("writes the minutes as the seconds rounded up", () => {
    expect(busyText(1)).toBe("NCBI searches are busy; trying again in 1 minute");
    expect(busyText(60)).toBe("NCBI searches are busy; trying again in 1 minute");
    expect(busyText(61)).toBe("NCBI searches are busy; trying again in 2 minutes");
    expect(busyText(600)).toBe("NCBI searches are busy; trying again in 10 minutes");
  });

  it("gives up a submission that waits for the relay", async () => {
    const { engine, store } = setup({ blast_submit: () => ({ retry_after: 30 }) });
    await store.start(REQUEST);
    store.cancelSubmission();
    expect(store.busy).toBeNull();
    expect(store.starting).toBe(false);
    await clock.advance(120_000);
    expect(engine.count("blast_submit")).toBe(1);
  });

  it("shows the engine's message when the search cannot start and does not wait", async () => {
    const { engine, store } = setup({
      blast_submit: () => new Error("NCBI BLAST is not available in this web app yet: no relay is configured."),
    });
    await store.start(REQUEST);
    expect(store.error).toBe("NCBI BLAST is not available in this web app yet: no relay is configured.");
    expect(store.starting).toBe(false);
    expect(clock.pending).toBe(0);
    expect(engine.count("blast_status")).toBe(0);
  });

  it("follows the relay's retry_after on a status request", async () => {
    const { engine, store } = setup({
      blast_status: (_a, n) => (n === 1 ? { retry_after: 25 } : { status: "WAITING" }),
    });
    await store.start(REQUEST);
    await clock.advance(67_000 + 25_000 + 60_000);
    expect(engine.at("blast_status")).toEqual([67, 92, 152]);
  });

  it("keeps waiting without a maximum wait", async () => {
    const { engine, store } = setup();
    await store.start(REQUEST);
    await clock.advance(2 * 3600 * 1000); // NCBI queues can take an hour: there is no limit
    expect(engine.count("blast_status")).toBe(Math.floor((2 * 3600 - 67) / 60) + 1);
    expect(store.jobs[0].state).toBe("WAITING");
    expect(clock.pending).toBe(1);
  });

  it("never asks about one request ID more than once a minute", async () => {
    const { engine, store } = setup({ blast_status: (_a, n) => (n % 3 === 0 ? { transient_error: "x" } : { status: "WAITING" }) });
    await store.start(REQUEST);
    await clock.advance(3600 * 1000);
    const times = engine.at("blast_status");
    for (let i = 1; i < times.length; i += 1) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(POLL);
  });
});

describe("failures", () => {
  it("retries a transient status error at the next minute, up to the engine's retries in a row", async () => {
    const { engine, store } = setup({ blast_status: () => ({ transient_error: "NCBI BLAST connection error: down" }) });
    await store.start(REQUEST);
    await clock.advance(10 * 60 * 1000);
    // The first request and RETRIES retries: one a minute; the next error ends the search.
    expect(engine.at("blast_status")).toEqual([67, 127, 187, 247]);
    expect(store.jobs[0]).toMatchObject({ state: "ERROR", message: "NCBI BLAST connection error: down" });
    expect(clock.pending).toBe(0);
  });

  it("counts only errors in a row", async () => {
    const answers = [
      { transient_error: "e" }, { transient_error: "e" }, { status: "WAITING" },
      { transient_error: "e" }, { transient_error: "e" }, { status: "READY" },
    ];
    const { engine, store } = setup({ blast_status: (_a, n) => answers[n - 1] });
    await store.start(REQUEST);
    await clock.advance(20 * 60 * 1000);
    expect(engine.count("blast_status")).toBe(6);
    expect(store.jobs[0].state).toBe("DONE");
  });

  it("ends a FAILED or UNKNOWN search as an ERROR with the engine's sentence", async () => {
    for (const status of ["FAILED", "UNKNOWN"]) {
      const sentence = `NCBI BLAST request ${RID} ended with status ${status}. engine words`;
      const { engine, store } = setup({ blast_status: () => ({ status, message: sentence }) });
      await store.start(REQUEST);
      await clock.advance(67_000);
      expect(store.jobs[0]).toMatchObject({ state: "ERROR", message: sentence });
      expect(engine.calls.filter((c) => c.fn === "blast_job_update").pop()!.args).toMatchObject({ state: "ERROR", message: sentence });
      expect(engine.count("blast_collect")).toBe(0);
      expect(clock.pending).toBe(0);
    }
  });

  it("ends a search whose collection fails with the engine's message", async () => {
    const { store } = setup({
      blast_status: () => ({ status: "READY" }),
      blast_collect: () => new Error("NCBI returned no recognizable BLAST XML result."),
    });
    await store.start(REQUEST);
    await clock.advance(67_000);
    expect(store.jobs[0]).toMatchObject({ state: "ERROR", message: "NCBI returned no recognizable BLAST XML result." });
    expect(store.result).toBeNull();
  });

  it("asks again in a minute when a cancel restarted the engine during a request", async () => {
    const cancelled = Object.assign(new Error("The run was cancelled."), { kind: "cancelled" });
    const { engine, store } = setup({ blast_status: (_a, n) => (n === 1 ? cancelled : { status: "READY" }) });
    await store.start(REQUEST);
    await clock.advance(67_000 + 60_000);
    expect(engine.at("blast_status")).toEqual([67, 127]);
    expect(store.jobs[0].state).toBe("DONE");
  });

  it("retries a transient error on collection at the next minute within the same budget", async () => {
    const { engine, store } = setup({
      blast_status: () => ({ status: "READY" }),
      blast_collect: (_a, n) => (n <= 2 ? { transient_error: "NCBI BLAST HTTP error 503: down" } : { result_id: "blast-3", module: "blast", data: {} }),
    });
    await store.start(REQUEST);
    await clock.advance(5 * 60_000);
    expect(engine.at("blast_collect")).toEqual([67, 127, 187]);
    expect(store.result?.result_id).toBe("blast-3");
    expect(store.jobs[0].state).toBe("DONE");
  });

  it("ends the search when collection errors outlast the retries in a row", async () => {
    const { engine, store } = setup({
      blast_status: () => ({ status: "READY" }),
      blast_collect: () => ({ transient_error: "NCBI BLAST HTTP error 503: down" }),
    });
    await store.start(REQUEST);
    await clock.advance(10 * 60_000);
    expect(engine.at("blast_collect")).toEqual([67, 127, 187, 247]);
    expect(store.jobs[0]).toMatchObject({ state: "ERROR", message: "NCBI BLAST HTTP error 503: down" });
  });

  it("follows the relay's retry_after on collection", async () => {
    const { engine, store } = setup({
      blast_status: () => ({ status: "READY" }),
      blast_collect: (_a, n) => (n === 1 ? { retry_after: 20 } : { result_id: "blast-2", module: "blast", data: {} }),
    });
    await store.start(REQUEST);
    await clock.advance(67_000 + 20_000);
    expect(engine.at("blast_collect")).toEqual([67, 87]);
    expect(store.result?.result_id).toBe("blast-2");
  });
});

describe("stopping and resuming", () => {
  it("stop keeps the request ID, cancels the wait and says so to the engine", async () => {
    const { engine, store } = setup();
    await store.start(REQUEST);
    await clock.advance(100_000);
    expect(engine.count("blast_status")).toBe(1);
    await store.stop(RID);
    expect(store.jobs).toHaveLength(1);
    expect(store.jobs[0]).toMatchObject({ rid: RID, state: "STOPPED", next_check_at: null });
    expect(engine.calls.filter((c) => c.fn === "blast_job_update").pop()!.args).toMatchObject({ rid: RID, state: "STOPPED" });
    expect(clock.pending).toBe(0);
    await clock.advance(10 * 60 * 1000);
    expect(engine.count("blast_status")).toBe(1);
  });

  it("an answer that arrives after stop is dropped", async () => {
    let release: (value: unknown) => void = () => undefined;
    const { engine, store } = setup({ blast_status: () => new Promise((resolve) => (release = resolve)) });
    await store.start(REQUEST);
    await clock.advance(67_000);
    await store.stop(RID);
    release({ status: "READY" });
    await settle();
    expect(engine.count("blast_collect")).toBe(0);
    expect(store.jobs[0].state).toBe("STOPPED");
    expect(store.result).toBeNull();
  });

  it("a stopped search is waited for again and asks at once", async () => {
    const { engine, store } = setup({ blast_status: (_a, n) => ({ status: n === 1 ? "WAITING" : "READY" }) });
    await store.start(REQUEST);
    await clock.advance(67_000);
    await store.stop(RID);
    await clock.advance(5 * 60_000);
    const before = clock.t;
    await store.resume(RID);
    await clock.advance(0);
    expect(engine.at("blast_status")).toEqual([67, before / 1000]);
    expect(store.jobs[0].state).toBe("DONE");
  });

  it("remove forgets the job and its timer", async () => {
    const { engine, store } = setup();
    await store.start(REQUEST);
    await store.remove(RID);
    expect(store.jobs).toEqual([]);
    expect(clock.pending).toBe(0);
    expect(engine.count("blast_job_remove")).toBe(1);
  });
});

describe("a reload", () => {
  it("re-arms the waits of the saved searches at the time they were due", async () => {
    clock.t = 40_000;
    const { engine, store } = setup();
    engine.jobs = [jobOf({ next_check_at: 100_000 })];
    await store.resumeAll();
    expect(store.jobs).toHaveLength(1);
    await clock.advance(59_999);
    expect(engine.count("blast_status")).toBe(0);
    await clock.advance(1);
    expect(engine.at("blast_status")).toEqual([100]);
  });

  it("asks at once when the time has passed or was never set", async () => {
    clock.t = 500_000;
    const { engine, store } = setup();
    engine.jobs = [jobOf({ rid: "A1", next_check_at: 100_000 }), jobOf({ rid: "B2", next_check_at: null })];
    await store.resumeAll();
    await clock.advance(0);
    expect(engine.calls.filter((c) => c.fn === "blast_status").map((c) => c.args.rid).sort()).toEqual(["A1", "B2"]);
    expect(engine.at("blast_status")).toEqual([500, 500]);
  });

  it("shows a NOTE naming the request IDs that are checked again", async () => {
    const { session } = await import("../../src/app/state/session.svelte");
    session.notices = [];
    const { engine, store } = setup();
    engine.jobs = [jobOf({ rid: "A1" }), jobOf({ rid: "B2" }), jobOf({ rid: "C3", state: "DONE" })];
    await store.resumeAll();
    const note = session.notices.find((n) => n.text.includes("A1, B2"));
    expect(note?.level).toBe("note");
    expect(note?.text).toContain("Only the request ID is sent");
    expect(note?.text).not.toContain("C3");
  });

  it("after a reload asks about a confirmed search without a new confirmation, with its request ID only", async () => {
    const { engine, store } = setup();
    engine.jobs = [jobOf({ rid: "A1", next_check_at: null })];
    await store.resumeAll("autosave");
    await clock.advance(0);
    expect(engine.calls.filter((c) => c.fn === "blast_status").map((c) => c.args)).toEqual([{ rid: "A1" }]);
    expect(engine.count("blast_submit") + engine.count("blast_resume_rid")).toBe(0); // the two calls that need consent
    // What the privacy policy and the user guide say about it.
    expect(BLAST_FOLLOW_UP).toContain("it continues when the app restores your saved session, without a new dialog");
    expect(BLAST_FOLLOW_UP).toContain("these requests carry only the request ID");
  });

  it("does not wait for searches that are done, stopped or failed", async () => {
    const { engine, store } = setup();
    engine.jobs = [jobOf({ rid: "A1", state: "DONE" }), jobOf({ rid: "B2", state: "STOPPED" }), jobOf({ rid: "C3", state: "ERROR", message: "x" })];
    await store.resumeAll();
    await clock.advance(10 * 60_000);
    expect(store.jobs.map((job) => job.state)).toEqual(["DONE", "STOPPED", "ERROR"]);
    expect(engine.count("blast_status")).toBe(0);
  });

  it("keeps the searches but sends nothing when no relay is configured", async () => {
    const { engine, store } = setup({ blast_options: () => ({ ...OPTIONS, relay_configured: false }) });
    engine.jobs = [jobOf()];
    await store.resumeAll();
    await clock.advance(10 * 60_000);
    expect(store.jobs).toHaveLength(1);
    expect(engine.count("blast_status")).toBe(0);
  });

  it("a restored session replaces the old one's searches", async () => {
    const { engine, store } = setup();
    await store.start(REQUEST);
    engine.jobs = [];
    await store.resumeAll();
    expect(store.jobs).toEqual([]);
    expect(clock.pending).toBe(0);
  });

  it("the new job is persisted with its next check time so a reload does not ask sooner", async () => {
    const { engine, store } = setup();
    await store.start(REQUEST);
    const update = engine.calls.filter((c) => c.fn === "blast_job_update")[0];
    expect(update.args).toMatchObject({ rid: RID, state: "WAITING", next_check_at: 67_000 });
  });
});

describe("the session", () => {
  it("re-arms the waits after every restore of a saved session", async () => {
    const { session } = await import("../../src/app/state/session.svelte");
    expect(session.restoredHooks.length).toBeGreaterThan(0);
  });

  it("restores waiting searches of the browser's own autosave as waiting, with the NOTE", async () => {
    const { session } = await import("../../src/app/state/session.svelte");
    session.notices = [];
    const { engine, store } = setup();
    engine.jobs = [jobOf({ rid: "A1", next_check_at: 100_000 })];
    await store.resumeAll("autosave");
    expect(store.jobs[0].state).toBe("WAITING");
    expect(session.notices.find((n) => n.text.includes("A1"))?.text).toContain("Checking NCBI again");
    await clock.advance(100_000);
    expect(engine.count("blast_status")).toBe(1);
  });

  it("restores waiting searches of a project file as stopped, sends nothing and names the request IDs", async () => {
    const { session } = await import("../../src/app/state/session.svelte");
    session.notices = [];
    const { engine, store } = setup();
    engine.jobs = [jobOf({ rid: "A1" }), jobOf({ rid: "B2" }), jobOf({ rid: "C3", state: "DONE" })];
    await store.resumeAll("project");
    await clock.advance(10 * 60_000);
    expect(store.jobs.map((job) => job.state)).toEqual(["STOPPED", "STOPPED", "DONE"]);
    expect(engine.jobs.map((job) => job.state)).toEqual(["STOPPED", "STOPPED", "DONE"]);
    expect(engine.count("blast_status")).toBe(0);
    expect(engine.count("blast_collect")).toBe(0);
    expect(clock.pending).toBe(0);
    const note = session.notices.find((n) => n.text.includes("A1, B2"));
    expect(note?.level).toBe("note");
    expect(note?.text).toContain("Wait again");
    expect(note?.text).not.toContain("C3");
    // "Wait again" is the user's decision: it asks NCBI then.
    await store.resume("A1");
    await clock.advance(0);
    expect(engine.count("blast_status")).toBe(1);
  });

  it("opening a project file passes its origin to the hooks", async () => {
    const { session } = await import("../../src/app/state/session.svelte");
    const seen: string[] = [];
    const hook = (origin: string) => { seen.push(origin); };
    const real = session.restoredHooks.splice(0, session.restoredHooks.length, hook);
    const client = {
      call: async (fn: string) => (fn === "restore" ? { records: [], selected_record: null, selected_orf: null } : { params: {}, records: [], selected_record: null }),
      setRestoreState() {}, takeRestoreWarnings: () => [], cancel: async () => {},
    };
    (session as any).client = client;
    try {
      const empty = { records: [], selected_record: null, selected_orf_key: null, params: {}, declared: {} } as any;
      await session.restoreFrom(empty, "project");
      await session.restoreFrom(empty);
    } finally {
      session.restoredHooks.splice(0, session.restoredHooks.length, ...real);
      (session as any).client = null;
    }
    expect(seen).toEqual(["project", "autosave"]);
  });

  it("forgetting the results after a cancel drops the BLAST result and its id, but keeps the job done", async () => {
    const { engine, store } = setup({ blast_status: () => ({ status: "READY" }) });
    await store.start(REQUEST);
    await clock.advance(67_000);
    expect(store.result?.result_id).toBe("blast-1");
    expect(store.jobs[0].state).toBe("DONE");
    store.forgetResults();
    expect(store.result).toBeNull();
    expect(store.resultRid).toBeNull();
    expect(store.jobs[0].state).toBe("DONE");
    expect(engine.count("blast_collect")).toBe(1);
  });

  it("the module's store is registered with the restart hook", async () => {
    const { session } = await import("../../src/app/state/session.svelte");
    const { blast } = await import("../../src/app/state/blast.svelte");
    blast.result = { result_id: "blast-9", module: "blast", data: {} } as any;
    blast.resultRid = "X1";
    session.restartedHooks.forEach((hook) => hook());
    expect(blast.result).toBeNull();
    expect(blast.resultRid).toBeNull();
  });

  it("a minute of waiting does not save the session; a change of state does", async () => {
    const { engine, store } = setup();
    await store.start(REQUEST);
    const saved = () => engine.calls.filter((c) => c.fn === "blast_job_update" && c.changes === true).length;
    expect(saved()).toBe(1); // the first arming
    await clock.advance(67_000);
    await clock.advance(60_000);
    await clock.advance(60_000);
    expect(engine.count("blast_status")).toBe(3);
    expect(saved()).toBe(1);
    // the next check time is still told to the engine
    const updates = engine.calls.filter((c) => c.fn === "blast_job_update");
    expect(updates.length).toBe(4);
    expect(updates[3].args).toMatchObject({ state: "WAITING", next_check_at: 67_000 + 60_000 + 60_000 + 60_000 });
    await store.stop(RID);
    expect(saved()).toBe(2);
  });
});

describe("resuming by request ID", () => {
  it("registers the job after consent and asks for its status at once", async () => {
    const { engine, store } = setup({ blast_status: () => ({ status: "READY" }) });
    await store.resumeRid(RID, true);
    await clock.advance(0);
    expect(engine.calls.find((c) => c.fn === "blast_resume_rid")!.args).toEqual({ rid: RID, consent: true });
    expect(engine.at("blast_status")).toEqual([0]);
    expect(store.result?.result_id).toBe("blast-1");
  });

  it("shows the engine's refusal and waits for nothing", async () => {
    const { engine, store } = setup({ blast_resume_rid: () => new Error("Nothing was sent. Contacting NCBI for the request must be confirmed first.") });
    await store.resumeRid(RID, false);
    expect(store.error).toBe("Nothing was sent. Contacting NCBI for the request must be confirmed first.");
    expect(clock.pending).toBe(0);
    expect(engine.count("blast_status")).toBe(0);
  });
});
