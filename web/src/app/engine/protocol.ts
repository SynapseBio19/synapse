// SPDX-License-Identifier: AGPL-3.0-or-later
// Messages between the page (EngineClient) and the engine worker.
// Arguments and results cross the boundary as JSON strings.

export type EngineStatus = "loading" | "ready" | "busy" | "restarting" | "failed";

export type EngineErrorKind = "input" | "internal" | "cancelled";

export class EngineError extends Error {
  readonly kind: EngineErrorKind;
  /**
   * Set when the engine stopped during this call and the client restarted it: settles once the restart and the
   * restore are done (rejects with an internal EngineError when the session could not be restored or the
   * engine failed).
   */
  readonly restart?: Promise<void>;
  constructor(kind: EngineErrorKind, message: string, restart?: Promise<void>) {
    super(message);
    this.name = "EngineError";
    this.kind = kind;
    if (restart) this.restart = restart;
  }
}

export type WorkerRequest =
  | { id: number; kind: "boot" }
  | { id: number; kind: "call"; fn: string; args: string };

export type WorkerResponse =
  | { id: number; kind: "booted"; ready_s: number }
  // `json` is the JSON text of {id, ok} or {id, error: {kind, message}}.
  | { id: number; kind: "result"; json: string }
  // A JavaScript-level failure: the boot failed, or Pyodide itself broke during a call (the Python bridge catches
  // every Python exception, so this is e.g. a wasm out-of-memory). The worker cannot be used any more: after a
  // boot the engine fails; after a call the client restarts the worker and restores the last session state.
  | { id: number; kind: "fatal"; message: string };
