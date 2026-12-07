// SPDX-License-Identifier: AGPL-3.0-or-later
// NetworkClient: the same call/cancel contract as EngineClient, over a second worker that is started on the first
// call. The worker holds no session; a cancel terminates it and the next start is a fresh one.
import { EngineClient } from "./client";

export class NetworkClient {
  private engine: EngineClient | undefined;

  constructor(private readonly workerFactory: () => Worker) {}

  /** True once the first call started the worker. */
  get started(): boolean {
    return this.engine !== undefined;
  }

  call<T = unknown>(fn: string, args: object = {}): Promise<T> {
    if (!this.engine) {
      this.engine = new EngineClient(this.workerFactory);
      this.engine.boot().catch(() => undefined);
    }
    return this.engine.call<T>(fn, args);
  }

  /** Terminates the worker, rejects the running call with kind "cancelled" and starts a fresh worker. */
  async cancel(): Promise<void> {
    await this.engine?.cancel();
  }
}
