// SPDX-License-Identifier: AGPL-3.0-or-later
// A debounced saver: the last pushed state is written once the changes stop for `delay` ms.

/** What the top bar says: "saved" (nothing waiting, last write fine), "saving" or "failed" (last write failed). */
export type SaveStatus = "saved" | "saving" | "failed";

export interface Autosave<T> {
  push(state: T): void;
  /** Writes the pending state now. */
  flush(): Promise<void>;
  /** Drops the pending state. */
  cancel(): void;
  readonly status: SaveStatus;
}

export function createAutosave<T>(
  save: (state: T) => Promise<void>,
  delay = 500,
  onError: (error: unknown) => void = () => undefined,
  onStatus: (status: SaveStatus) => void = () => undefined,
): Autosave<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { state: T } | undefined;
  let writing = 0;
  /** The outcome of the last finished write. */
  let settled: "saved" | "failed" = "saved";
  let status: SaveStatus = "saved";

  function update(): void {
    const next: SaveStatus = pending || writing > 0 ? "saving" : settled;
    if (next === status) return;
    status = next;
    onStatus(next);
  }

  async function write(): Promise<void> {
    timer = undefined;
    const item = pending;
    pending = undefined;
    if (!item) return;
    writing += 1;
    try {
      await save(item.state);
      settled = "saved";
    } catch (error) {
      settled = "failed";
      onError(error);
    } finally {
      writing -= 1;
      update();
    }
  }

  return {
    push(state) {
      pending = { state };
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => void write(), delay);
      update();
    },
    async flush() {
      if (timer !== undefined) clearTimeout(timer);
      await write();
    },
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = undefined;
      update();
    },
    get status() {
      return status;
    },
  };
}

/**
 * "Clear all data": the autosave is detached while the browser storage is cleared, so no pending write brings the
 * session back. When the clear fails, the autosave is attached again (it would otherwise stay off silently), the
 * error is reported and the current session is saved again. Returns true when the storage was cleared.
 */
export async function clearAllData<T extends { records: unknown[] }>(
  target: { onState: ((state: T) => void) | null; currentState(): Promise<T | null> },
  autosave: Autosave<T>,
  clear: () => Promise<void>,
  onError: (error: unknown) => void,
): Promise<boolean> {
  const onState = target.onState;
  autosave.cancel();
  target.onState = null;
  try {
    await clear();
    return true;
  } catch (error) {
    target.onState = onState;
    onError(error);
    const state = await target.currentState().catch(() => null);
    if (state && state.records.length > 0) autosave.push(state);
    return false;
  }
}
