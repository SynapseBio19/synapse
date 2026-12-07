// SPDX-License-Identifier: AGPL-3.0-or-later
// The project file (*.synapse.json): building, reading and checking it.
import type { NoticeItem } from "../modules";

export const PROJECT_FORMAT = "synapse-project";
export const SCHEMA_VERSION = 1;

/** One state-changing Variants call with its original arguments (JSON-safe); the engine replays the log on restore. */
export interface VariantStep {
  op: string;
  args: Record<string, unknown>;
  /** The record-selection epoch the step ran in (the engine's `selection_epoch`); absent in older files. */
  epoch?: number;
}

/** The states of a BLAST job; the page's job loop sets them and the engine saves them (`blast_job_update`). */
export const BLAST_JOB_STATES = ["WAITING", "DONE", "ERROR", "STOPPED"] as const;
export type BlastJobState = (typeof BLAST_JOB_STATES)[number];

/**
 * One NCBI BLAST search of the session (the engine's `session.blast_jobs`). A search resumed by its request ID alone
 * has no program, database, query or parameters (null). `next_check_at` is the time (ms) the next status request is
 * due, so a reload does not ask NCBI sooner than the loop would have.
 */
export interface BlastJob {
  rid: string;
  program: string | null;
  database: string | null;
  query_name: string | null;
  query_sha256: string | null;
  submitted_at: string | null;
  rtoe: number | null;
  state: BlastJobState;
  next_check_at: number | null;
  message: string;
  parameters: Record<string, unknown> | null;
  source: Record<string, unknown> | null;
}

/** What the engine bridge's session_state returns; the restore state of the session. */
export interface SessionState {
  records: { filename: string; text: string }[];
  selected_record: number | null;
  selected_orf_key: string | null;
  params: Record<string, unknown>;
  /** User-declared sequence types per record index (string keys). */
  declared: Record<string, string>;
  /** The Variants workspace as its replay log; absent in files written before it existed. */
  variant_set?: { log: VariantStep[]; epoch?: number };
  /** The BLAST searches of the session; absent in files written before BLAST existed. */
  blast_jobs?: BlastJob[];
}

export interface ResultMeta {
  module: string;
  parameters: Record<string, unknown>;
  input_sha256: string;
  synapse_version: string;
}

export interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  schema_version: number;
  synapse_version: string;
  saved_at: string;
  records: { filename: string; text: string; sha256: string }[];
  session: {
    selected_record: number | null;
    selected_orf_key: string | null;
    params: Record<string, unknown>;
    declared: Record<string, string>;
    variant_set?: { log: VariantStep[]; epoch?: number };
    blast_jobs?: BlastJob[];
  };
  results: ResultMeta[];
}

export interface ProjectMeta {
  synapseVersion: string;
  savedAt?: string;
  results?: ResultMeta[];
}

export class ProjectFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectFileError";
  }
}

const DECLARED = ["DNA", "RNA", "PROTEIN"];
const NOT_A_PROJECT = "This is not a Synapse project file.";

/** SHA-256 (hex) of the UTF-8 bytes of the text. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function buildProjectFile(state: SessionState, meta: ProjectMeta): Promise<ProjectFile> {
  const records = await Promise.all(
    state.records.map(async (r) => ({ filename: r.filename, text: r.text, sha256: await sha256Hex(r.text) })),
  );
  return {
    format: PROJECT_FORMAT,
    schema_version: SCHEMA_VERSION,
    synapse_version: meta.synapseVersion,
    saved_at: meta.savedAt ?? new Date().toISOString(),
    records,
    session: {
      selected_record: state.selected_record,
      selected_orf_key: state.selected_orf_key,
      params: state.params,
      declared: state.declared,
      ...(state.variant_set === undefined ? {} : { variant_set: state.variant_set }),
      ...(state.blast_jobs === undefined ? {} : { blast_jobs: state.blast_jobs }),
    },
    results: meta.results ?? [],
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads a project file. Throws ProjectFileError (shown as an ERROR) for another format, a newer schema or a
 * damaged file; returns WARNING and NOTE notices otherwise. `currentVersion` enables the version NOTE.
 */
export async function parseProjectFile(
  text: string,
  currentVersion?: string,
): Promise<{ state: SessionState; notices: NoticeItem[] }> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ProjectFileError(NOT_A_PROJECT);
  }
  if (!isObject(raw) || raw.format !== PROJECT_FORMAT) throw new ProjectFileError(NOT_A_PROJECT);
  const schema = raw.schema_version;
  if (typeof schema !== "number" || !Number.isInteger(schema) || schema < 1) {
    throw new ProjectFileError("This Synapse project file is damaged: its schema version is missing or invalid.");
  }
  if (schema > SCHEMA_VERSION) {
    throw new ProjectFileError(
      `This project file was written by a newer version of Synapse (schema ${schema}). Update Synapse to open it.`,
    );
  }
  const session = raw.session;
  if (!Array.isArray(raw.records) || !isObject(session)) {
    throw new ProjectFileError("This Synapse project file is damaged: its records or session are missing.");
  }
  const notices: NoticeItem[] = [];
  const records: SessionState["records"] = [];
  for (const entry of raw.records as unknown[]) {
    if (!isObject(entry) || typeof entry.filename !== "string" || typeof entry.text !== "string") {
      throw new ProjectFileError("This Synapse project file is damaged: a record has no file name or text.");
    }
    records.push({ filename: entry.filename, text: entry.text });
    if (typeof entry.sha256 === "string" && (await sha256Hex(entry.text)) !== entry.sha256) {
      notices.push({
        level: "warning",
        text: `The text of record file ${entry.filename} does not match its stored SHA-256. The project file may have been changed after it was saved.`,
      });
    }
  }
  const version = raw.synapse_version;
  if (typeof version === "string" && currentVersion !== undefined && version !== currentVersion) {
    notices.push({
      level: "note",
      text: `This project was saved with Synapse ${version}; this is Synapse ${currentVersion}. Results are recomputed from the stored sequences and parameters.`,
    });
  }
  // Record indices count records across all files in load order, not files, so only their type is checked
  // here; the bridge rejects an out-of-range index after loading (shown as an input ERROR).
  const damaged = (field: string) =>
    new ProjectFileError(`This Synapse project file is damaged: ${field} is invalid.`);
  const selectedRecord = session.selected_record;
  if (
    selectedRecord !== null &&
    (typeof selectedRecord !== "number" || !Number.isInteger(selectedRecord) || selectedRecord < 0)
  ) {
    throw damaged("session.selected_record");
  }
  const selectedOrf = session.selected_orf_key;
  if (selectedOrf !== null && typeof selectedOrf !== "string") throw damaged("session.selected_orf_key");
  if (!isObject(session.params)) throw damaged("session.params");
  for (const [module, value] of Object.entries(session.params)) {
    if (!isObject(value)) throw damaged(`session.params.${module}`);
  }
  if (!isObject(session.declared)) throw damaged("session.declared");
  for (const [index, type] of Object.entries(session.declared)) {
    if (!/^[0-9]+$/.test(index) || !DECLARED.includes(type as string)) {
      throw damaged("session.declared");
    }
  }
  // Optional: files written before the Variants workspace have no variant_set.
  let variantSet: SessionState["variant_set"];
  if (session.variant_set !== undefined) {
    const set = session.variant_set;
    if (
      !isObject(set) ||
      !Array.isArray(set.log) ||
      !set.log.every((step) => isObject(step) && typeof step.op === "string" && isObject(step.args))
    ) {
      throw damaged("session.variant_set");
    }
    // `epoch` tells the replay which record selection the steps ran in; older files have none.
    variantSet = { log: set.log as VariantStep[], ...(Number.isInteger(set.epoch) ? { epoch: set.epoch as number } : {}) };
  }
  // Optional: files written before BLAST existed have no blast_jobs. A job needs its request ID and a known state.
  let blastJobs: BlastJob[] | undefined;
  if (session.blast_jobs !== undefined) {
    const jobs = session.blast_jobs;
    if (
      !Array.isArray(jobs) ||
      !jobs.every(
        (job) =>
          isObject(job) &&
          typeof job.rid === "string" &&
          /^[A-Za-z0-9_-]+$/.test(job.rid) &&
          (BLAST_JOB_STATES as readonly unknown[]).includes(job.state),
      )
    ) {
      throw damaged("session.blast_jobs");
    }
    blastJobs = jobs as BlastJob[];
  }
  return {
    state: {
      records,
      selected_record: selectedRecord,
      selected_orf_key: selectedOrf,
      params: session.params,
      declared: session.declared as Record<string, string>,
      ...(variantSet === undefined ? {} : { variant_set: variantSet }),
      ...(blastJobs === undefined ? {} : { blast_jobs: blastJobs }),
    },
    notices,
  };
}

/** `<first record identifier>.synapse.json`, with characters that file systems reject replaced. */
export function projectFileName(identifier: string): string {
  const base = identifier.replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "");
  return `${base || "project"}.synapse.json`;
}

/** The Synapse version of the engine build, from the self-hosted manifest. */
export async function fetchSynapseVersion(): Promise<string> {
  const response = await fetch("/app/engine/manifest.json");
  if (!response.ok) throw new Error(`The engine manifest could not be fetched (HTTP ${response.status}).`);
  return String(((await response.json()) as { synapseVersion: string }).synapseVersion);
}
