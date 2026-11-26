// SPDX-License-Identifier: AGPL-3.0-or-later
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosave } from "../../src/app/persistence/autosave";
import * as db from "../../src/app/persistence/db";
import type { SessionState } from "../../src/app/persistence/projectFile";

const state = (n: number): SessionState => ({
  records: [{ filename: `f${n}.fasta`, text: ">a\nAC\n" }],
  selected_record: 0,
  selected_orf_key: null,
  params: {},
  declared: {},
});

beforeEach(async () => {
  await db.clearAll();
});

describe("db", () => {
  it("returns null before anything is saved", async () => {
    expect(await db.loadSession()).toBeNull();
  });

  it("saves and loads the session under the key current", async () => {
    await db.saveSession(state(1));
    await db.saveSession(state(2));
    expect(await db.loadSession()).toEqual(state(2));
  });

  it("stamps version 1 and returns the plain state", async () => {
    await db.saveSession(state(1));
    const raw = await new Promise<any>((resolve) => {
      const open = indexedDB.open("synapse");
      open.onsuccess = () => {
        const get = open.result.transaction("session").objectStore("session").get("current");
        get.onsuccess = () => resolve(get.result);
      };
    });
    expect(raw.version).toBe(1);
    expect(await db.loadSession()).toEqual(state(1));
  });

  it("refuses an unknown version and a damaged shape with an error", async () => {
    const put = (value: unknown) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open("synapse");
        open.onsuccess = () => {
          const tx = open.result.transaction("session", "readwrite");
          tx.objectStore("session").put(value, "current");
          tx.oncomplete = () => resolve();
        };
      });
    await put({ ...state(1), version: 2 });
    await expect(db.loadSession()).rejects.toThrow("version");
    await put({ version: 1, selected_record: 0 });
    await expect(db.loadSession()).rejects.toThrow("damaged");
  });

  it("clearAll removes the session and the recent projects", async () => {
    await db.saveSession(state(1));
    await db.addRecentProject("a.synapse.json");
    await db.clearAll();
    expect(await db.loadSession()).toBeNull();
    expect(await db.recentProjects()).toEqual([]);
  });

  it("keeps the last 5 opened project names, newest first, without duplicates", async () => {
    for (const name of ["1", "2", "3", "4", "5", "6", "3"]) {
      await db.addRecentProject(`${name}.synapse.json`);
      await new Promise((r) => setTimeout(r, 2));
    }
    expect(await db.recentProjects()).toEqual(["3", "6", "5", "4", "2"].map((n) => `${n}.synapse.json`));
  });
});

describe("autosave", () => {
  it("debounces: only the last state is saved, 500 ms after the last change", async () => {
    vi.useFakeTimers();
    const saved: SessionState[] = [];
    const autosave = createAutosave<SessionState>(async (s) => void saved.push(s), 500);
    autosave.push(state(1));
    await vi.advanceTimersByTimeAsync(400);
    autosave.push(state(2));
    await vi.advanceTimersByTimeAsync(400);
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(saved).toEqual([state(2)]);
    vi.useRealTimers();
  });

  it("flush saves at once and cancel drops the pending state", async () => {
    vi.useFakeTimers();
    const saved: SessionState[] = [];
    const autosave = createAutosave<SessionState>(async (s) => void saved.push(s), 500);
    autosave.push(state(1));
    await autosave.flush();
    expect(saved).toEqual([state(1)]);
    autosave.push(state(2));
    autosave.cancel();
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved).toEqual([state(1)]);
    vi.useRealTimers();
  });

  it("reports a failed save through onError", async () => {
    vi.useFakeTimers();
    const errors: unknown[] = [];
    const autosave = createAutosave<SessionState>(
      async () => {
        throw new Error("quota");
      },
      500,
      (e) => errors.push(e),
    );
    autosave.push(state(1));
    await vi.advanceTimersByTimeAsync(500);
    expect(errors).toHaveLength(1);
    vi.useRealTimers();
  });
});
