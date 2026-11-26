// SPDX-License-Identifier: AGPL-3.0-or-later
// A debounced saver: the last pushed state is written once the changes stop for `delay` ms.
export interface Autosave<T> {
  push(state: T): void;
  /** Writes the pending state now. */
  flush(): Promise<void>;
  /** Drops the pending state. */
  cancel(): void;
}

export function createAutosave<T>(
  save: (state: T) => Promise<void>,
  delay = 500,
  onError: (error: unknown) => void = () => undefined,
): Autosave<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { state: T } | undefined;

  async function write(): Promise<void> {
    timer = undefined;
    const item = pending;
    pending = undefined;
    if (!item) return;
    try {
      await save(item.state);
    } catch (error) {
      onError(error);
    }
  }

  return {
    push(state) {
      pending = { state };
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(() => void write(), delay);
    },
    async flush() {
      if (timer !== undefined) clearTimeout(timer);
      await write();
    },
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = undefined;
    },
  };
}
