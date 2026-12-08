// SPDX-License-Identifier: AGPL-3.0-or-later
// The BLAST job loop. NCBI searches take seconds to an hour, so all waiting happens here, in the page, in timers: the
// engine's bridge (modules_blast.py) answers one request per call and never sleeps. This store holds the timing only;
// every value it shows or decides on comes from the engine: the wait before the first status request is `max(rtoe,
// poll_interval)`, the status requests follow once per `poll_interval` (the engine's NCBI_MIN_POLL_INTERVAL_SECONDS)
// or the relay's `retry_after`, a transient error is retried `status_retries` times (the engine's STATUS_RETRIES) in
// a row, and the sentence of a FAILED or UNKNOWN search is the engine's. There is no maximum wait: NCBI queues can
// take an hour, and "Stop waiting" keeps the request ID.
//
// The jobs live in the engine (`session.blast_jobs`, saved with the session), so a reload restores them and the loop
// re-arms its timers (`resumeAll`, called after every restore). The clock and the engine are injectable for tests;
// the page's clock (`globalThis.setTimeout`, `Date.now`) is read when it is used, so a mocked page clock drives it.
import type { BlastJob } from "../persistence/projectFile";
import { session, type ResultView, type RestoreOrigin } from "./session.svelte";

export type { BlastJob };

/** What the loop needs of a clock. */
export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** What the loop needs of the engine: one call that rejects with the engine's error (`kind` "cancelled" after a cancel). */
export interface BlastEngine {
  call<T>(fn: string, args?: object, changes?: boolean): Promise<T>;
}

export interface BlastProgram {
  name: string;
  query_type: string;
  database_type: string;
  description: string;
}

export interface BlastDatabase {
  name: string;
  type: string;
  description: string;
}

/** `blast_options`: the engine's tables, defaults, phrases and whether a relay is configured. */
export interface BlastOptions {
  programs: BlastProgram[];
  remote_databases: BlastDatabase[];
  defaults: { evalue: number; max_target_seqs: number; word_size: number | null };
  relay_configured: boolean;
  status_retries: number;
  poll_interval: number;
  texts: Record<string, string>;
}

export type BlastSource = { record: number } | { selected_orf: true };

export interface BlastRequest {
  source: BlastSource;
  program: string;
  database: string;
  parameters?: { evalue?: number; max_target_seqs?: number; word_size?: number | null };
  /** The user's confirmation to send the query to NCBI; the engine refuses without it. */
  consent: boolean;
}

interface Submitted {
  rid: string;
  rtoe: number | null;
  submitted_at: string;
  query_name: string;
  query_sha256: string;
}
type Waiting = { retry_after: number };
type StatusReply =
  | { status: string; message?: string }
  | Waiting
  | { transient_error: string };

const realClock: Clock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const sessionEngine: BlastEngine = {
  call: (fn, args, changes) => session.rawCall(fn, args, changes),
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isCancelled(error: unknown): boolean {
  return (error as { kind?: string } | undefined)?.kind === "cancelled";
}

function isWaiting(reply: object): reply is Waiting {
  return "retry_after" in reply;
}

/** The text shown while the relay asks to wait: the minutes are the seconds rounded up. */
export function busyText(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `NCBI searches are busy; trying again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

export class BlastStore {
  /** The session's searches, in submission order (the engine's `blast_jobs`). */
  jobs: BlastJob[] = $state.raw([]);
  /** The engine's tables and phrases; null until read. */
  options: BlastOptions | null = $state.raw(null);
  /** Set while the relay asks to wait before a submission can be made: the seconds and the text to show. */
  busy: { seconds: number; text: string } | null = $state.raw(null);
  /** True from the moment a search is started until its request ID is known (or it failed or was given up). */
  starting = $state(false);
  /** The engine's message when a search could not be started (an input error); the form stays as it was. */
  error: string | null = $state(null);
  /** The collected result of the latest finished search and the request ID it belongs to. */
  result: ResultView | null = $state.raw(null);
  resultRid: string | null = $state(null);
  /** The last status NCBI reported for each request ID (WAITING, READY, ...), for the job panel. */
  statuses: Record<string, string> = $state.raw({});
  /** Set while the relay asks to wait before a status request or a collection of this request ID: the text to show. */
  waits: Record<string, { seconds: number; text: string }> = $state.raw({});
  /** The store's clock as of its last tick (`startTicking`): what the job panel's elapsed and next-request times read. */
  tickNow = $state(0);

  private readonly clock: Clock;
  private readonly engine: BlastEngine;
  /** One timer per waiting request ID. */
  private timers = new Map<string, unknown>();
  /** Bumped when a job is stopped or removed: an answer of an older generation is dropped. */
  private generations = new Map<string, number>();
  /** Consecutive transient status errors per request ID. */
  private failures = new Map<string, number>();
  private submitTimer: unknown = null;
  private submitGeneration = 0;

  constructor(clock: Clock = realClock, engine: BlastEngine = sessionEngine) {
    this.clock = clock;
    this.engine = engine;
  }

  /**
   * The engine's session was rebuilt by a cancel or restart: the collected result and the run kept for "Compare BLAST
   * Runs" lived in the old engine, so their result ids are dead. The jobs stay (a DONE search offers "Collect again").
   */
  forgetResults(): void {
    this.result = null;
    this.resultRid = null;
  }

  /** Forgets everything and stops every timer (a new session, tests). */
  reset(): void {
    for (const handle of this.timers.values()) this.clock.clearTimeout(handle);
    this.timers.clear();
    this.generations.clear();
    this.failures.clear();
    this.cancelSubmission();
    this.jobs = [];
    this.starting = false;
    this.error = null;
    this.result = null;
    this.resultRid = null;
    this.statuses = {};
    this.waits = {};
  }

  /** The store's own clock (the page's, or a test's). */
  now(): number {
    return this.clock.now();
  }

  /** Updates `tickNow` once a second on the store's clock until the returned function is called. */
  startTicking(): () => void {
    this.tickNow = this.clock.now();
    let handle: unknown;
    const tick = () => {
      this.tickNow = this.clock.now();
      handle = this.clock.setTimeout(tick, 1000);
    };
    handle = this.clock.setTimeout(tick, 1000);
    return () => this.clock.clearTimeout(handle);
  }

  private wait(rid: string, retryAfter: number): number {
    const seconds = Math.max(1, retryAfter);
    this.waits = { ...this.waits, [rid]: { seconds, text: busyText(seconds) } };
    return seconds * 1000;
  }

  private unwait(rid: string): void {
    if (!(rid in this.waits)) return;
    const { [rid]: _gone, ...rest } = this.waits;
    this.waits = rest;
  }

  async loadOptions(): Promise<BlastOptions | null> {
    if (this.options) return this.options;
    try {
      this.options = await this.engine.call<BlastOptions>("blast_options");
    } catch (error) {
      this.error = `The BLAST options could not be read: ${messageOf(error)}`;
    }
    return this.options;
  }

  // ------------------------------------------------------------------------------------------------------------
  // Starting a search
  // ------------------------------------------------------------------------------------------------------------

  /**
   * Submits a search (the query is sent to NCBI through the relay). When the relay asks to wait, `busy` says so and
   * the submission is tried again after the seconds it named; `cancelSubmission` gives that up.
   */
  async start(request: BlastRequest): Promise<void> {
    this.error = null;
    this.cancelSubmission();
    this.starting = true;
    const generation = this.submitGeneration;
    if (!(await this.loadOptions())) {
      this.starting = false;
      return;
    }
    await this.submit(request, generation);
  }

  private async submit(request: BlastRequest, generation: number): Promise<void> {
    this.submitTimer = null;
    let reply: Submitted | Waiting;
    try {
      reply = await this.engine.call<Submitted | Waiting>("blast_submit", request, true);
    } catch (error) {
      if (generation !== this.submitGeneration) return;
      this.starting = false;
      this.busy = null;
      this.error = messageOf(error);
      return;
    }
    if (generation !== this.submitGeneration) return;
    if (isWaiting(reply)) {
      const seconds = Math.max(1, reply.retry_after);
      this.busy = { seconds, text: busyText(seconds) };
      this.submitTimer = this.clock.setTimeout(() => void this.submit(request, generation), seconds * 1000);
      return;
    }
    this.busy = null;
    this.starting = false;
    await this.readJobs();
    const options = this.options as BlastOptions;
    await this.schedule(reply.rid, Math.max(reply.rtoe ?? 0, options.poll_interval) * 1000);
  }

  /** Gives up a submission that waits for the relay (nothing was submitted yet). */
  cancelSubmission(): void {
    this.submitGeneration += 1;
    if (this.submitTimer !== null) this.clock.clearTimeout(this.submitTimer);
    this.submitTimer = null;
    this.busy = null;
    this.starting = false;
  }

  /**
   * "Resume Search by Request ID": the engine registers the job after the user's confirmation (nothing is sent
   * then); the loop asks for its status at once and collects it when it is ready.
   */
  async resumeRid(rid: string, consent: boolean): Promise<void> {
    this.error = null;
    if (!(await this.loadOptions())) return;
    try {
      await this.engine.call("blast_resume_rid", { rid, consent }, true);
    } catch (error) {
      this.error = messageOf(error);
      return;
    }
    await this.readJobs();
    const job = this.jobs.find((item) => item.rid === rid.trim());
    if (job) await this.schedule(job.rid, 0);
  }

  // ------------------------------------------------------------------------------------------------------------
  // The loop
  // ------------------------------------------------------------------------------------------------------------

  /**
   * Re-arms the timers of the session's waiting searches (after a reload or a restored project): the engine's jobs
   * are read and each waiting one is checked when it was due, or at once when that time has passed. Nothing is done
   * without a relay.
   */
  async resumeAll(origin: RestoreOrigin = "autosave"): Promise<void> {
    this.reset();
    const options = await this.loadOptions();
    await this.readJobs();
    const waiting = this.jobs.filter((job) => job.state === "WAITING");
    if (origin === "project") {
      // A project file may come from anyone: opening it sends nothing to NCBI. The user decides with "Wait again".
      if (waiting.length > 0) {
        session.addNotice({
          level: "note",
          text: `This project has BLAST searches that were still waiting for NCBI (request ${waiting.length === 1 ? "ID" : "IDs"} ${waiting.map((job) => job.rid).join(", ")}). They are stopped and nothing was sent. "Wait again" asks NCBI about the request ID; only the request ID is sent.`,
        });
      }
      for (const job of waiting) await this.persist(job.rid, { state: "STOPPED" });
      return;
    }
    if (!options || !options.relay_configured) return;
    if (waiting.length > 0) {
      session.addNotice({
        level: "note",
        text: `Checking NCBI again for BLAST request ${waiting.length === 1 ? "ID" : "IDs"} ${waiting.map((job) => job.rid).join(", ")}. Only the request ID is sent.`,
      });
    }
    for (const job of this.jobs) {
      if (job.state !== "WAITING" || this.timers.has(job.rid)) continue;
      const due = job.next_check_at === null ? 0 : job.next_check_at - this.clock.now();
      await this.schedule(job.rid, Math.max(0, due));
    }
  }

  /** The user stops waiting: the timer goes, the search keeps its request ID (it can be resumed later). */
  async stop(rid: string): Promise<void> {
    this.release(rid);
    await this.persist(rid, { state: "STOPPED" });
  }

  /** Waits for a stopped or failed search again, asking for its status at once. */
  async resume(rid: string): Promise<void> {
    if (this.timers.has(rid)) return;
    this.failures.delete(rid);
    await this.schedule(rid, 0);
  }

  /** Forgets a job (its request ID stays valid at NCBI for a limited time). */
  async remove(rid: string): Promise<void> {
    this.release(rid);
    try {
      await this.engine.call("blast_job_remove", { rid }, true);
    } catch {
      // the job list is read again below
    }
    this.jobs = this.jobs.filter((job) => job.rid !== rid);
    if (this.resultRid === rid) {
      this.result = null;
      this.resultRid = null;
    }
  }

  private release(rid: string): void {
    const handle = this.timers.get(rid);
    if (handle !== undefined) this.clock.clearTimeout(handle);
    this.timers.delete(rid);
    this.unwait(rid);
    this.generations.set(rid, (this.generations.get(rid) ?? 0) + 1);
  }

  private async schedule(rid: string, delayMs: number): Promise<void> {
    const generation = this.generations.get(rid) ?? 0;
    const previous = this.timers.get(rid);
    if (previous !== undefined) this.clock.clearTimeout(previous);
    this.timers.set(rid, this.clock.setTimeout(() => void this.check(rid, generation), delayMs));
    // Only a change of the job's state (or its first arming) is saved with the session: the next check time of an
    // armed job is told to the engine, but a minute of waiting does not rewrite the whole session. A reload then asks
    // at once if the saved time has passed, and the relay's one-per-minute rule keeps that harmless.
    const job = this.jobs.find((item) => item.rid === rid);
    const save = !job || job.state !== "WAITING" || job.next_check_at === null;
    await this.persist(rid, { state: "WAITING", next_check_at: Math.round(this.clock.now() + delayMs) }, save);
  }

  private current(rid: string, generation: number): boolean {
    return (this.generations.get(rid) ?? 0) === generation;
  }

  private async check(rid: string, generation: number): Promise<void> {
    this.timers.delete(rid);
    if (!this.current(rid, generation)) return;
    const job = this.jobs.find((item) => item.rid === rid);
    if (!job || job.state !== "WAITING") return;
    const options = this.options as BlastOptions;
    let reply: StatusReply;
    try {
      reply = await this.engine.call<StatusReply>("blast_status", { rid });
    } catch (error) {
      if (!this.current(rid, generation)) return;
      // A cancelled run restarted the engine; this request may or may not have reached the relay: ask again in a minute.
      if (isCancelled(error)) return this.schedule(rid, options.poll_interval * 1000);
      return this.fail(rid, messageOf(error));
    }
    if (!this.current(rid, generation)) return;
    if (isWaiting(reply)) return this.schedule(rid, this.wait(rid, reply.retry_after));
    this.unwait(rid);
    if ("transient_error" in reply) return this.retryLater(rid, reply.transient_error);
    this.statuses = { ...this.statuses, [rid]: reply.status };
    if (reply.status === "READY") return this.collect(rid, generation); // the retries count errors of both requests
    this.failures.delete(rid);
    if (reply.status === "FAILED" || reply.status === "UNKNOWN") {
      return this.fail(rid, reply.message ?? `NCBI BLAST request ${rid} ended with status ${reply.status}.`);
    }
    return this.schedule(rid, options.poll_interval * 1000);
  }

  /** A transient error (status or collection) is tried again at the next poll, `status_retries` times in a row. */
  private async retryLater(rid: string, message: string): Promise<void> {
    const options = this.options as BlastOptions;
    const failures = this.failures.get(rid) ?? 0;
    if (failures >= options.status_retries) return this.fail(rid, message);
    this.failures.set(rid, failures + 1);
    return this.schedule(rid, options.poll_interval * 1000);
  }

  private async collect(rid: string, generation: number): Promise<void> {
    const options = this.options as BlastOptions;
    const job = this.jobs.find((item) => item.rid === rid);
    let reply: ResultView | Waiting | { transient_error: string };
    try {
      reply = await this.engine.call<ResultView | Waiting | { transient_error: string }>("blast_collect", { rid, job }, true);
    } catch (error) {
      if (!this.current(rid, generation)) return;
      if (isCancelled(error)) return this.schedule(rid, options.poll_interval * 1000);
      return this.fail(rid, messageOf(error));
    }
    if (!this.current(rid, generation)) return;
    if (isWaiting(reply)) return this.schedule(rid, this.wait(rid, reply.retry_after));
    this.unwait(rid);
    if ("transient_error" in reply) return this.retryLater(rid, reply.transient_error);
    this.failures.delete(rid);
    this.result = reply;
    this.resultRid = rid;
    this.merge(rid, { state: "DONE", next_check_at: null, message: "" });
  }

  private async fail(rid: string, message: string): Promise<void> {
    this.failures.delete(rid);
    this.unwait(rid);
    await this.persist(rid, { state: "ERROR", message });
  }

  // ------------------------------------------------------------------------------------------------------------
  // The jobs
  // ------------------------------------------------------------------------------------------------------------

  private async readJobs(): Promise<void> {
    try {
      this.jobs = await this.engine.call<BlastJob[]>("blast_jobs");
    } catch {
      // the engine failed; its status already says so
    }
  }

  private merge(rid: string, patch: Partial<BlastJob>): void {
    this.jobs = this.jobs.map((job) => (job.rid === rid ? { ...job, ...patch } : job));
  }

  /** Tells the engine how a job stands (it saves it with the session) and shows it. */
  private async persist(
    rid: string,
    patch: { state: BlastJob["state"]; next_check_at?: number; message?: string },
    save = true,
  ): Promise<void> {
    this.merge(rid, { next_check_at: null, ...patch });
    try {
      await this.engine.call("blast_job_update", { rid, ...patch }, save);
    } catch {
      // the loop goes on; the engine restores the last state it saved if it was restarted
    }
  }
}

export const blast = new BlastStore();
// A restored session re-arms the waits of its searches.
session.restoredHooks.push((origin) => void blast.resumeAll(origin));
// A cancel rebuilt the engine: the result it held (and its compare run) is gone, the jobs are not.
session.restartedHooks.push(() => blast.forgetResults());
