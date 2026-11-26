// SPDX-License-Identifier: AGPL-3.0-or-later
// The session store: records, selection, results and notices of the open session.
// It talks to the engine only through EngineClient-shaped calls.
import type { NoticeItem } from "../modules";
import { addNotice, dismissNotice } from "../notices";
import type { SessionState } from "../persistence/projectFile";

export interface RecordInfo {
  /** 0-based bridge index; the screen shows index + 1. */
  index: number;
  identifier: string;
  description: string;
  length: number;
  topology: "linear" | "circular";
  alphabet: string;
  /** CONFIRMED, PROBABLE, DECLARED, AMBIGUOUS or INVALID: how the engine classified the letters. */
  type_evidence: string;
  type_reasons: string[];
  /** [1-based position, symbol] pairs, at most 20; only for INVALID records. */
  invalid_symbols: [number, string][];
  invalid_symbol_count: number;
  sha256: string;
  source_name: string;
}

export interface SelectedOrf {
  key: string;
  rank: number;
  strand: string;
  frame: number;
  start: number;
  stop: number;
  length: number;
  protein_length: number;
  genetic_code: number;
  status: string;
}

export interface ResultView {
  result_id: string;
  module: string;
  parameters: Record<string, unknown>;
  warnings: string[];
  limitations: string[];
  input_sha256: string;
  input_description: string;
  synapse_version: string;
  python_version: string;
  created_at: string;
  data: Record<string, unknown>;
}

export type RunModule = "overview" | "orfs";
/** What a module's view needs to know about its latest run. */
export type RunStatus = "idle" | "running" | "done" | "cancelled" | "error";
export type DeclaredType = "DNA" | "RNA" | "PROTEIN";

export interface SessionClient {
  call(fn: string, args?: object): Promise<unknown>;
  cancel(): Promise<unknown>;
  setRestoreState(state: object | undefined): void;
}

export const ACCEPTED_EXTENSIONS = [".fasta", ".fa", ".fna", ".gb", ".gbk", ".txt"];
export const EXAMPLES = {
  puc19: { file: "pUC19.fasta", label: "pUC19 plasmid (example)" },
  testGene: { file: "dna.fasta", label: "Test gene with variants (example)" },
} as const;

const TYPE_SOURCE = "record-type";

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The overview and the ORF search need a determined DNA or RNA record. */
export function isNucleotide(record: RecordInfo): boolean {
  return (
    record.type_evidence !== "INVALID" &&
    record.type_evidence !== "AMBIGUOUS" &&
    (record.alphabet === "DNA" || record.alphabet === "RNA")
  );
}

export class Session {
  records: RecordInfo[] = $state([]);
  selected: RecordInfo | null = $state(null);
  selectedOrf: SelectedOrf | null = $state(null);
  results: Record<string, ResultView> = $state({});
  /** The latest run's status per module; a record switch or restore resets it. */
  runStatus: Partial<Record<RunModule, RunStatus>> = $state({});
  notices: NoticeItem[] = $state([]);
  /** Called once, after the first load has selected record 1 (the app opens a module). */
  onFirstLoad: ((record: RecordInfo) => void) | null = null;
  /** Called with the engine's session state after every successful load, selection or run (the autosave). */
  onState: ((state: SessionState) => void) | null = null;

  private client: SessionClient | null;
  private pending = $state(0);
  private tail: Promise<unknown> = Promise.resolve();
  /** Bumped whenever the selected record or the session changes; a run of an older generation is stale. */
  private generation = 0;
  private inflight: Partial<Record<RunModule, { generation: number; promise: Promise<ResultView | null> }>> = {};

  constructor(client: SessionClient | null = null) {
    this.client = client;
  }

  /** True while a load is running or waiting; the start page disables its load actions. */
  get loading(): boolean {
    return this.pending > 0;
  }

  private resetRuns(): void {
    this.generation += 1;
    this.runStatus = {};
  }

  statusOf(module: RunModule): RunStatus {
    return this.runStatus[module] ?? "idle";
  }

  attach(client: SessionClient | null): void {
    this.client = client;
  }

  // Notices always read the current list, so a late update never overwrites a newer one.
  addNotice(notice: NoticeItem): void {
    this.notices = addNotice(this.notices, notice);
  }

  dismissNotice(notice: NoticeItem): void {
    this.notices = dismissNotice(this.notices, notice);
  }

  async cancel(): Promise<void> {
    try {
      await this.client?.cancel();
    } catch (error) {
      this.addNotice({ level: "error", text: messageOf(error) });
    }
    await this.resync();
  }

  async loadFiles(files: File[]): Promise<void> {
    await this.track(async () => {
      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (!ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
          this.addNotice({
            level: "error",
            text: `${file.name} was not loaded: accepted file types are ${ACCEPTED_EXTENSIONS.join(", ")}.`,
          });
          continue;
        }
        let text: string;
        try {
          text = await file.text();
        } catch (error) {
          this.addNotice({ level: "error", text: `${file.name} could not be read: ${messageOf(error)}` });
          continue;
        }
        await this.loadText(file.name, text);
      }
    });
  }

  async loadExample(file: string): Promise<void> {
    await this.track(async () => {
      try {
        const response = await fetch(`/app/examples/${file}`);
        if (!response.ok) throw new Error(`The example ${file} could not be fetched (HTTP ${response.status}).`);
        await this.loadText(file, await response.text());
      } catch (error) {
        this.addNotice({ level: "error", text: messageOf(error) });
      }
    });
  }

  /** Appends the records of one text; returns false when the engine rejected it. Loads run one at a time. */
  loadText(name: string, text: string): Promise<boolean> {
    this.pending += 1;
    const run = this.tail.then(() => this.doLoad(name, text));
    this.tail = run.catch(() => undefined);
    return run.finally(() => (this.pending -= 1));
  }

  private async doLoad(name: string, text: string): Promise<boolean> {
    const client = this.requireClient();
    if (!client) return false;
    try {
      const { records } = await this.call<{ records: RecordInfo[] }>(client, "load_text", { filename: name, text });
      // Decided after the await: only the load that really starts from an empty session is the first.
      const first = this.records.length === 0;
      this.records = [...this.records, ...records];
      // Store the restore state before anything else can be cancelled.
      await this.syncRestoreState();
      if (first && records.length > 0) {
        await this.selectRecord(records[0].index);
        if (this.selected) this.onFirstLoad?.(this.selected);
        await this.autoRun();
      }
      return true;
    } catch (error) {
      this.report(error);
      return false;
    }
  }

  async selectRecord(index: number): Promise<void> {
    const client = this.requireClient();
    if (!client) return;
    try {
      const info = await this.call<RecordInfo>(client, "select_record", { index });
      this.selected = this.records.find((r) => r.index === info.index) ?? info;
      this.results = {};
      this.resetRuns();
      this.selectedOrf = null;
      this.presentType(this.selected);
      await this.syncRestoreState();
    } catch (error) {
      this.report(error);
    }
  }

  /** Declares DNA, RNA or protein for an AMBIGUOUS record (as the terminal asks), then re-selects it. */
  async declareType(index: number, declared: DeclaredType): Promise<void> {
    const client = this.requireClient();
    if (!client) return;
    try {
      const info = await this.call<RecordInfo>(client, "declare_type", { index, declared });
      this.records = this.records.map((r) => (r.index === index ? info : r));
      await this.syncRestoreState();
    } catch (error) {
      this.report(error);
      return;
    }
    await this.selectRecord(index);
    await this.autoRun();
  }

  async selectOrf(key: string | null): Promise<void> {
    const client = this.requireClient();
    if (!client) return;
    try {
      this.selectedOrf = await this.call<SelectedOrf | null>(client, "select_orf", { key });
      await this.syncRestoreState();
    } catch (error) {
      this.report(error);
    }
  }

  async run(module: RunModule, params: Record<string, unknown> = {}): Promise<ResultView | null> {
    const client = this.requireClient();
    if (!client) return null;
    const generation = this.generation;
    this.runStatus[module] = "running";
    try {
      const view = await this.call<ResultView>(client, module === "overview" ? "run_overview" : "run_orfs", params);
      // The selection changed while this ran: the result belongs to another record.
      if (generation !== this.generation) return null;
      this.results[module] = view;
      this.runStatus[module] = "done";
      // A new ORF search replaces the ORF list in the engine; select again.
      if (module === "orfs") this.selectedOrf = null;
      await this.syncRestoreState();
      return view;
    } catch (error) {
      // A cancelled run is the user's own action: no notice, but the module offers "Run again".
      if (generation === this.generation) {
        this.runStatus[module] = (error as { kind?: string } | undefined)?.kind === "cancelled" ? "cancelled" : "error";
      }
      this.report(error);
      return null;
    }
  }

  /** Runs the overview for the selected record unless a run for it is already under way. */
  ensureOverview(): Promise<ResultView | null> {
    const running = this.inflight.overview;
    if (running && running.generation === this.generation) return running.promise;
    const generation = this.generation;
    const promise = this.run("overview").finally(() => {
      if (this.inflight.overview?.generation === generation) delete this.inflight.overview;
    });
    this.inflight.overview = { generation, promise };
    return promise;
  }

  /** Like the terminal, a determined DNA or RNA record gets its overview straight away. */
  private async autoRun(): Promise<void> {
    if (this.selected && isNucleotide(this.selected)) await this.ensureOverview();
  }

  /** The terminal's messages for records whose type is not usable. */
  private presentType(record: RecordInfo): void {
    this.notices = this.notices.filter((n) => n.source !== TYPE_SOURCE);
    if (record.type_evidence === "INVALID") {
      const reason = record.type_reasons[0] ?? "the sequence contains symbols of no sequence alphabet";
      const lines = [`${reason[0].toUpperCase()}${reason.slice(1)}.`];
      for (const [position, symbol] of record.invalid_symbols.slice(0, 20)) {
        lines.push(`Invalid character '${symbol}' at position ${position}`);
      }
      if (record.invalid_symbol_count > 20) lines.push(`... and ${record.invalid_symbol_count - 20} more`);
      this.addNotice({ level: "error", text: lines.join("\n"), source: TYPE_SOURCE });
    } else if (record.type_evidence === "AMBIGUOUS") {
      const reason = record.type_reasons[0] ?? "the letters fit more than one type";
      this.addNotice({
        level: "note",
        text: `The type of this sequence cannot be determined from its letters: ${reason}.`,
        source: TYPE_SOURCE,
      });
    }
  }

  /** After a cancel the engine was restarted and restored: take records and selection from it. */
  private async resync(): Promise<void> {
    const client = this.client;
    if (!client) return;
    try {
      const listed = await this.call<{ records: RecordInfo[]; selected_record: number | null }>(
        client,
        "list_records",
      );
      const previous = this.selected?.index ?? null;
      this.records = listed.records;
      this.selected = listed.records.find((r) => r.index === listed.selected_record) ?? null;
      if (this.selected?.index !== previous) {
        this.results = {};
        this.resetRuns();
        this.selectedOrf = null;
      }
      const state = await this.call<{ selected_orf_key?: string | null }>(client, "session_state");
      if (!state.selected_orf_key) this.selectedOrf = null;
    } catch {
      // The engine failed; its status already says so.
    }
  }

  private async syncRestoreState(): Promise<void> {
    if (!this.client) return;
    const state = await this.call<SessionState>(this.client, "session_state");
    this.client.setRestoreState(state);
    this.onState?.(state);
  }

  /** The engine's current session state (for saving a project file). */
  async currentState(): Promise<SessionState | null> {
    const client = this.requireClient();
    return client ? this.call<SessionState>(client, "session_state") : null;
  }

  /**
   * Replaces the session by a saved one (the browser autosave or an opened project file). A failing restore
   * shows an ERROR and leaves an empty session; the engine's warnings become WARNING notices.
   */
  restoreFrom(state: SessionState): Promise<boolean> {
    this.pending += 1;
    const run = this.tail.then(() => this.doRestore(state));
    this.tail = run.catch(() => undefined);
    return run.finally(() => (this.pending -= 1));
  }

  private async doRestore(state: SessionState): Promise<boolean> {
    const client = this.requireClient();
    if (!client) return false;
    try {
      const restored = await this.call<{
        records: RecordInfo[];
        selected_record: number | null;
        selected_orf: SelectedOrf | null;
        warnings?: string[];
      }>(client, "restore", { state });
      this.records = restored.records;
      this.selected = restored.records.find((r) => r.index === restored.selected_record) ?? null;
      this.results = {};
      this.resetRuns();
      this.selectedOrf = restored.selected_orf ?? null;
      this.notices = this.notices.filter((n) => n.source !== TYPE_SOURCE);
      for (const text of restored.warnings ?? []) this.addNotice({ level: "warning", text });
      if (this.selected) this.presentType(this.selected);
      await this.syncRestoreState();
      await this.autoRun();
      return true;
    } catch (error) {
      this.records = [];
      this.selected = null;
      this.selectedOrf = null;
      this.results = {};
      this.resetRuns();
      client.setRestoreState(undefined);
      // Whatever the failed restore left in the engine goes too.
      await this.call(client, "restore", { state: { records: [], selected_record: null, selected_orf_key: null, params: {}, declared: {} } }).catch(() => undefined);
      this.addNotice({
        level: "error",
        text: `The saved session could not be restored: ${messageOf(error)} Synapse starts with an empty session.`,
      });
      return false;
    }
  }

  private async track<T>(fn: () => Promise<T>): Promise<T> {
    this.pending += 1;
    try {
      return await fn();
    } finally {
      this.pending -= 1;
    }
  }

  private call<T>(client: SessionClient, fn: string, args?: object): Promise<T> {
    return client.call(fn, args) as Promise<T>;
  }

  private requireClient(): SessionClient | null {
    if (!this.client) this.addNotice({ level: "error", text: "The engine is not available." });
    return this.client;
  }

  private report(error: unknown): void {
    // A cancelled run is the user's own action, not an error.
    if ((error as { kind?: string } | undefined)?.kind === "cancelled") return;
    this.addNotice({ level: "error", text: messageOf(error) });
  }
}

export const session = new Session();
