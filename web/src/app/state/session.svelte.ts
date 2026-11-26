// SPDX-License-Identifier: AGPL-3.0-or-later
// The session store: records, selection, results and notices of the open session.
// It talks to the engine only through EngineClient-shaped calls.
import type { NoticeItem } from "../modules";
import { addNotice, dismissNotice } from "../notices";

export interface RecordInfo {
  /** 0-based bridge index; the screen shows index + 1. */
  index: number;
  identifier: string;
  description: string;
  length: number;
  topology: "linear" | "circular";
  alphabet: string;
  type_evidence: string;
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

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class Session {
  records: RecordInfo[] = $state([]);
  selected: RecordInfo | null = $state(null);
  selectedOrf: SelectedOrf | null = $state(null);
  results: Record<string, ResultView> = $state({});
  notices: NoticeItem[] = $state([]);

  private client: SessionClient | null;

  constructor(client: SessionClient | null = null) {
    this.client = client;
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
  }

  async loadFiles(files: File[]): Promise<void> {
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
  }

  async loadExample(file: string): Promise<void> {
    try {
      const response = await fetch(`/app/examples/${file}`);
      if (!response.ok) throw new Error(`The example ${file} could not be fetched (HTTP ${response.status}).`);
      await this.loadText(file, await response.text());
    } catch (error) {
      this.addNotice({ level: "error", text: messageOf(error) });
    }
  }

  /** Appends the records of one text; returns false when the engine rejected it. */
  async loadText(name: string, text: string): Promise<boolean> {
    const client = this.requireClient();
    if (!client) return false;
    try {
      const first = this.records.length === 0;
      const { records } = await this.call<{ records: RecordInfo[] }>(client, "load_text", { filename: name, text });
      this.records = [...this.records, ...records];
      if (first && records.length > 0) await this.selectRecord(records[0].index);
      else await this.syncRestoreState();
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
      this.selectedOrf = null;
      await this.syncRestoreState();
    } catch (error) {
      this.report(error);
    }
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
    try {
      const view = await this.call<ResultView>(client, module === "overview" ? "run_overview" : "run_orfs", params);
      this.results[module] = view;
      // A new ORF search replaces the ORF list in the engine; select again.
      if (module === "orfs") this.selectedOrf = null;
      await this.syncRestoreState();
      return view;
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  private async syncRestoreState(): Promise<void> {
    if (this.client) this.client.setRestoreState(await this.call<object>(this.client, "session_state"));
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
