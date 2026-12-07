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
    if (!this.engine) return;
    // A call made while the worker is still booting is only queued; a cancel then waits for the boot to end (the
    // queued call starts at once) so that it has a running call to cancel instead of doing nothing.
    await this.engine.boot().catch(() => undefined);
    await this.engine.cancel();
  }
}
