// SPDX-License-Identifier: AGPL-3.0-or-later
// EngineClient: serialized calls into the engine worker, with cancel by
// restarting the worker and restoring the last session state.
import { EngineError, type EngineStatus, type WorkerRequest, type WorkerResponse } from "./protocol";

export { EngineError } from "./protocol";
export type { EngineStatus } from "./protocol";

interface Pending {
  resolve(value: unknown): void;
  reject(error: unknown): void;
  /** True for a bridge call, unset for a boot. */
  call?: boolean;
}

interface Queued extends Pending {
  fn: string;
  args: object;
}

export class EngineClient {
  status: EngineStatus = "loading";

  private worker: Worker | undefined;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private queue: Queued[] = [];
  private running = false;
  private booted = false;
  private listeners = new Set<(status: EngineStatus) => void>();
  private restoreState: object | undefined;
  private restoreWarnings: string[] = [];
  private bootPromise: Promise<{ ready_s: number }> | undefined;

  constructor(private readonly workerFactory: () => Worker) {}

  onStatus(cb: (status: EngineStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Called by the session store; replayed with `restore` after a cancel. */
  setRestoreState(state: object | undefined): void {
    this.restoreState = state;
  }

  /**
   * The WARNINGs of the last restore a restart ran (a variant set that could not be fully restored, a declared type
   * or ORF that was not found again), once: the session shows them after the resync.
   */
  takeRestoreWarnings(): string[] {
    const warnings = this.restoreWarnings;
    this.restoreWarnings = [];
    return warnings;
  }

  boot(): Promise<{ ready_s: number }> {
    if (!this.bootPromise) {
      this.bootPromise = this.startWorker().then(
        (result) => {
          this.booted = true;
          this.setStatus("ready");
          this.pump();
          return result;
        },
        (error) => {
          this.fail(error);
          throw error;
        },
      );
    }
    return this.bootPromise;
  }

  call<T = unknown>(fn: string, args: object = {}): Promise<T> {
    if (this.status === "failed") {
      return Promise.reject(new EngineError("internal", "The engine failed to start."));
    }
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ fn, args, resolve: resolve as (v: unknown) => void, reject });
      this.pump();
    });
  }

  /**
   * Terminates the worker, rejects the running call with kind "cancelled",
   * boots a fresh worker and restores the last session state. Calls that were
   * still queued are kept and run after the restore. Resolves once the engine
   * is ready again; rejects with an internal EngineError if the restore failed
   * (engine ready, session empty) or the engine failed (status "failed"). Without a running call there is nothing to cancel.
   */
  async cancel(): Promise<void> {
    if (!this.running || !this.worker) return;
    await this.restart(new EngineError("cancelled", "The run was cancelled."), "after cancelling");
  }

  /**
   * The cancel path: terminates the worker, rejects what is still pending with `reason`, boots a fresh worker and
   * restores the last session state before the queued calls run.
   */
  private async restart(reason: EngineError, context: string): Promise<void> {
    this.worker?.terminate();
    this.worker = undefined;
    for (const entry of this.pending.values()) entry.reject(reason);
    this.pending.clear();
    this.running = false;
    this.booted = false;
    this.setStatus("restarting");
    let restoreError: EngineError | undefined;
    try {
      await this.startWorker();
      if (this.restoreState !== undefined) {
        // Sent before any queued call.
        try {
          const reply = (await this.send("restore", { state: this.restoreState })) as { warnings?: unknown } | null;
          const warnings = reply?.warnings;
          this.restoreWarnings = Array.isArray(warnings) ? warnings.filter((w): w is string => typeof w === "string") : [];
        } catch (error) {
          // A crash or a fatal reply during the restore already failed the engine.
          if (this.status === "failed" || !this.worker) throw error;
          const detail = error instanceof Error ? error.message : String(error);
          restoreError = new EngineError("internal", `The session could not be restored ${context}: ${detail}`);
        }
      }
    } catch (error) {
      if (this.status !== "failed") this.fail(error);
      throw error instanceof EngineError ? error : new EngineError("internal", String(error));
    }
    this.booted = true;
    this.setStatus("ready");
    this.pump();
    // The worker is usable but its session is empty: tell the caller.
    if (restoreError) throw restoreError;
  }

  private setStatus(status: EngineStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const cb of [...this.listeners]) cb(status);
  }

  private fail(error: unknown): void {
    this.worker?.terminate();
    this.worker = undefined;
    this.setStatus("failed");
    const message = error instanceof Error ? error.message : String(error);
    const failure = new EngineError("internal", message);
    for (const entry of this.pending.values()) entry.reject(failure);
    this.pending.clear();
    for (const entry of this.queue.splice(0)) entry.reject(failure);
  }

  private startWorker(): Promise<{ ready_s: number }> {
    const worker = this.workerFactory();
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.onMessage(worker, event.data);
    worker.onerror = (event) => {
      if (worker === this.worker) this.fail(new Error(event.message || "The engine worker crashed."));
    };
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      worker.postMessage({ id, kind: "boot" } satisfies WorkerRequest);
    });
  }

  private onMessage(worker: Worker, message: WorkerResponse): void {
    if (worker !== this.worker) return;
    const entry = this.pending.get(message.id);
    if (!entry) return;
    this.pending.delete(message.id);
    if (message.kind === "booted") {
      entry.resolve({ ready_s: message.ready_s });
    } else if (message.kind === "fatal") {
      if (!entry.call) {
        // The boot failed: boot() or the restart fails the engine.
        entry.reject(new EngineError("internal", message.message));
      } else if (!this.booted) {
        // The restore of a restart broke the fresh runtime too: the engine has failed.
        const error = new EngineError("internal", message.message);
        this.fail(error);
        entry.reject(error);
      } else {
        // Pyodide itself broke during a call: every later call would reach a dead runtime. Restart it the way a
        // cancel does; the queued calls run after the restore.
        const restart = this.restart(
          new EngineError("internal", `The engine stopped and was restarted: ${message.message}`),
          "after the restart",
        );
        restart.catch(() => undefined);
        entry.reject(new EngineError("internal", `The engine stopped and was restarted: ${message.message}`, restart));
      }
    } else {
      const reply = JSON.parse(message.json) as {
        ok?: unknown;
        error?: { kind: "input" | "internal"; message: string };
      };
      if (reply.error) entry.reject(new EngineError(reply.error.kind, reply.error.message));
      else entry.resolve(reply.ok);
    }
  }

  private send(fn: string, args: object): Promise<unknown> {
    const worker = this.worker;
    if (!worker) return Promise.reject(new EngineError("internal", "The engine is not running."));
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject, call: true });
      worker.postMessage({ id, kind: "call", fn, args: JSON.stringify(args) } satisfies WorkerRequest);
    });
  }

  private pump(): void {
    if (this.running || !this.booted || this.queue.length === 0) return;
    const next = this.queue.shift()!;
    this.running = true;
    this.setStatus("busy");
    const worker = this.worker;
    this.send(next.fn, next.args)
      .then(next.resolve, next.reject)
      .finally(() => {
        // A cancel replaced the worker; it owns the status and the pump.
        if (worker !== this.worker) return;
        this.running = false;
        // Stay busy while more queued calls follow, so the status does not flicker.
        if (this.status === "busy" && this.queue.length === 0) this.setStatus("ready");
        this.pump();
      });
  }
}
