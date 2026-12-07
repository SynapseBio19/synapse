// SPDX-License-Identifier: AGPL-3.0-or-later
// The session in the browser's IndexedDB: database "synapse", store "session", key "current".
// Nothing leaves the browser.
import type { SessionState } from "./projectFile";

const DB_NAME = "synapse";
const SESSION = "session";
const RECENT = "recent";
const KEY = "current";
const RECENT_LIMIT = 5;
/** Stamped on the stored session; a session of another version is refused, not guessed at. */
const STORED_VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("This browser does not provide IndexedDB."));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SESSION)) db.createObjectStore(SESSION);
      if (!db.objectStoreNames.contains(RECENT)) db.createObjectStore(RECENT, { keyPath: "name" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB could not be opened."));
  });
}

/** Runs one transaction and resolves with the request's result once the transaction has committed. */
async function run<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const request = work(tx);
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error("An IndexedDB transaction failed."));
      tx.onabort = () => reject(tx.error ?? new Error("An IndexedDB transaction was aborted."));
    });
  } finally {
    db.close();
  }
}

export async function saveSession(state: SessionState): Promise<void> {
  await run([SESSION], "readwrite", (tx) => tx.objectStore(SESSION).put({ version: STORED_VERSION, ...state }, KEY));
}

export async function loadSession(): Promise<SessionState | null> {
  const value = await run<SessionState | undefined>([SESSION], "readonly", (tx) =>
    tx.objectStore(SESSION).get(KEY),
  );
  if (value === undefined) return null;
  const stored = value as Partial<SessionState> & { version?: unknown };
  if (stored === null || typeof stored !== "object" || stored.version !== STORED_VERSION) {
    throw new Error("The saved session was written by an unknown version of Synapse.");
  }
  if (!Array.isArray(stored.records) || !stored.records.every((r) => typeof r?.text === "string" && typeof r?.filename === "string")) {
    throw new Error("The saved session is damaged: its records are missing or invalid.");
  }
  return {
    records: stored.records,
    selected_record: stored.selected_record ?? null,
    selected_orf_key: stored.selected_orf_key ?? null,
    params: stored.params ?? {},
    declared: stored.declared ?? {},
    // The Variants workspace's replay log; sessions saved before it existed have none.
    ...(stored.variant_set === undefined ? {} : { variant_set: stored.variant_set }),
    // The BLAST searches of the session; sessions saved before BLAST existed have none.
    ...(stored.blast_jobs === undefined ? {} : { blast_jobs: stored.blast_jobs }),
  };
}

export async function clearAll(): Promise<void> {
  await run([SESSION, RECENT], "readwrite", (tx) => {
    tx.objectStore(SESSION).clear();
    tx.objectStore(RECENT).clear();
  });
}

/** Remembers an opened project name; only the last 5 are kept. */
export async function addRecentProject(name: string): Promise<void> {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([RECENT], "readwrite");
      const store = tx.objectStore(RECENT);
      store.put({ name, openedAt: Date.now() });
      const all = store.getAll();
      all.onsuccess = () => {
        const rows = (all.result as { name: string; openedAt: number }[]).sort((a, b) => b.openedAt - a.openedAt);
        for (const row of rows.slice(RECENT_LIMIT)) store.delete(row.name);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("An IndexedDB transaction failed."));
      tx.onabort = () => reject(tx.error ?? new Error("An IndexedDB transaction was aborted."));
    });
  } finally {
    db.close();
  }
}

/** The last 5 opened project names, newest first. */
export async function recentProjects(): Promise<string[]> {
  const rows =
    (await run<{ name: string; openedAt: number }[]>([RECENT], "readonly", (tx) =>
      tx.objectStore(RECENT).getAll(),
    )) ?? [];
  return rows
    .sort((a, b) => b.openedAt - a.openedAt)
    .slice(0, RECENT_LIMIT)
    .map((row) => row.name);
}

export const db = { saveSession, loadSession, clearAll, addRecentProject, recentProjects };
