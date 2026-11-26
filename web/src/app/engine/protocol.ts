// SPDX-License-Identifier: AGPL-3.0-or-later
// Messages between the page (EngineClient) and the engine worker.
// Arguments and results cross the boundary as JSON strings.

export type EngineStatus = "loading" | "ready" | "busy" | "restarting" | "failed";

export type EngineErrorKind = "input" | "internal" | "cancelled";

export class EngineError extends Error {
  readonly kind: EngineErrorKind;
  constructor(kind: EngineErrorKind, message: string) {
    super(message);
    this.name = "EngineError";
    this.kind = kind;
  }
}

export type WorkerRequest =
  | { id: number; kind: "boot" }
  | { id: number; kind: "call"; fn: string; args: string };

export type WorkerResponse =
  | { id: number; kind: "booted"; ready_s: number }
  // `json` is the JSON text of {id, ok} or {id, error: {kind, message}}.
  | { id: number; kind: "result"; json: string }
  // Boot or transport failure; the worker cannot be used any more.
  | { id: number; kind: "fatal"; message: string };
