// SPDX-License-Identifier: AGPL-3.0-or-later
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAllData, createAutosave, type SaveStatus } from "../../src/app/persistence/autosave";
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

  it("keeps the variant set's replay log of an autosaved session", async () => {
    const withSet = { ...state(1), variant_set: { log: [{ op: "variants_add", args: { chromosome: "c" } }] } };
    await db.saveSession(withSet);
    expect(await db.loadSession()).toEqual(withSet);
  });

  it("keeps the BLAST jobs of an autosaved session", async () => {
    const job = {
      rid: "HDHFY8D5014", program: "blastn", database: "nt", query_name: "q", query_sha256: "00", submitted_at: null,
      rtoe: 67, state: "WAITING" as const, next_check_at: 5, message: "", parameters: null, source: { record: 0 },
    };
    const withJobs = { ...state(1), blast_jobs: [job] };
    await db.saveSession(withJobs);
    expect(await db.loadSession()).toEqual(withJobs);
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

  it("reports saving, saved and failed, so the top bar never claims a save that failed", async () => {
    vi.useFakeTimers();
    const statuses: SaveStatus[] = [];
    let fail = false;
    const autosave = createAutosave<SessionState>(
      async () => {
        if (fail) throw new Error("quota");
      },
      500,
      () => undefined,
      (s) => statuses.push(s),
    );
    expect(autosave.status).toBe("saved");
    autosave.push(state(1));
    expect(autosave.status).toBe("saving");
    await vi.advanceTimersByTimeAsync(500);
    expect(autosave.status).toBe("saved");
    fail = true;
    autosave.push(state(2));
    await vi.advanceTimersByTimeAsync(500);
    expect(autosave.status).toBe("failed");
    // A cancelled change keeps the last outcome; the next good save clears the failure.
    autosave.push(state(3));
    autosave.cancel();
    expect(autosave.status).toBe("failed");
    fail = false;
    autosave.push(state(4));
    await autosave.flush();
    expect(autosave.status).toBe("saved");
    expect(statuses).toEqual(["saving", "saved", "saving", "failed", "saving", "failed", "saving", "saved"]);
    vi.useRealTimers();
  });
});

describe("Clear all data", () => {
  function target() {
    const onState = vi.fn();
    return { onState: onState as ((s: SessionState) => void) | null, currentState: vi.fn(async () => state(7)), original: onState };
  }

  it("detaches the autosave while clearing and reports success", async () => {
    const t = target();
    const saved: SessionState[] = [];
    const autosave = createAutosave<SessionState>(async (s) => void saved.push(s), 500);
    autosave.push(state(1));
    let during: unknown = "unset";
    const ok = await clearAllData(t, autosave, async () => void (during = t.onState), () => undefined);
    expect(ok).toBe(true);
    expect(during).toBeNull();
    await autosave.flush();
    expect(saved).toEqual([]);
  });

  it("a failed clear restores the autosave, shows the error and saves the current session again", async () => {
    const t = target();
    const saved: SessionState[] = [];
    const errors: unknown[] = [];
    const autosave = createAutosave<SessionState>(async (s) => void saved.push(s), 500);
    const ok = await clearAllData(t, autosave, async () => { throw new Error("blocked"); }, (e) => errors.push(e));
    expect(ok).toBe(false);
    expect(t.onState).toBe(t.original);
    expect((errors[0] as Error).message).toBe("blocked");
    await autosave.flush();
    expect(saved).toEqual([state(7)]);
  });
});
