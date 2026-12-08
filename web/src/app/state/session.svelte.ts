// SPDX-License-Identifier: AGPL-3.0-or-later
// The session store: records, selection, results and notices of the open session.
// It talks to the engine only through EngineClient-shaped calls.
import type { NoticeItem } from "../modules";
import { addNotice, dismissNotice } from "../notices";
import type { SessionState } from "../persistence/projectFile";
import type { LiteratureContext } from "../modules/literature/literatureFormat";
import type { EnzymeDatabase } from "../modules/restriction/restrictionFormat";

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
  /** Null for a result that reads no sequence (the variant analysis). */
  input_sha256: string | null;
  input_description: string;
  synapse_version: string;
  python_version: string;
  created_at: string;
  data: Record<string, unknown>;
}

/** `PipelineContext.status_report()`: what the terminal's "Pipeline status" shows. */
export interface PipelineStatus {
  header: string;
  length: number;
  topology: string;
  sequence_sha256: string | null;
  source_path: string | null;
  /** Null: no ORF selected; "-": an ORF without a rank. */
  selected_orf_rank: number | string | null;
  rna_source: string | null;
  protein_source: string | null;
  analyses: { key: string; label: string; stored: number }[];
}

/** A report the engine wrote as text; the page saves it as a download. */
export interface ReportFile {
  filename: string;
  /** The text in the windows it was read in; join them only for a text that is small enough to show. */
  parts: string[];
}

/** A file text the engine keeps in the worker: its first window and where to read the rest (`text_window`, field "text"). */
export interface WindowedFile {
  filename: string;
  text_result_id: string;
  text: { total: number; first: string };
}

/**
 * The number of Unicode code points of `text`. The bridge's `text_window` counts, indexes and cuts Python code points,
 * while a JavaScript string's `length` counts UTF-16 units (an emoji is 2): every `start` sent to it uses this count.
 */
export function codePoints(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    if (unit < 0xdc00 || unit > 0xdfff) count += 1; // a low surrogate continues the pair before it
  }
  return count;
}

/** The longest window the bridge's `text_window` returns. */
export const TEXT_WINDOW = 20_000;

/** A text kept in a worker: its first window and the id to read the rest by (`text_window`, field `text`). */
export interface WindowedText {
  text_result_id: string;
  text: { total: number; first: string };
}

/**
 * The windows of a windowed text, the first from the reply and the rest from `window` (the analysis worker's
 * `textWindow`, or the network worker's); null when a window could not be read. Windows count code points.
 */
export async function readWindowedText(
  reply: WindowedText,
  window: (resultId: string, start: number, length: number) => Promise<{ text: string } | null>,
): Promise<string[] | null> {
  const { total, first } = reply.text;
  const parts = [first];
  let length = codePoints(first);
  while (length < total) {
    const next = await window(reply.text_result_id, length, TEXT_WINDOW);
    if (!next || next.text.length === 0) return null;
    parts.push(next.text);
    length += codePoints(next.text);
  }
  return parts;
}

/** One window of the record's own sequence from the bridge (at most 20,000 bases). */
export interface SequenceWindow {
  start: number;
  sequence: string;
  /** Present for strand "both": the complementary strand base by base, aligned under `sequence`. */
  complement?: string;
  total_length: number;
}

export type RunModule =
  | "overview" | "orfs"
  | "rna" | "rna_structure" | "protein" | "restriction" | "restriction_analysis" | "cloning" | "cloning_design"
  | "cloning_evaluation" | "primer" | "primer_site" | "primer_single" | "mutation" | "mutation_coding" | "crispr" | "motif";

/** Modules whose input is the selected ORF when one is selected (else the whole record). */
const ORF_INPUT_MODULES: ReadonlySet<RunModule> = new Set<RunModule>(["rna", "rna_structure", "protein"]);

/**
 * Restriction, cloning and primer results answer a question of their own (enzymes, topology, vector, insert, top_n,
 * target, site, conditions): they are current for the exact settings they ran with and for the records they read, not
 * for the selected record. A single-primer analysis reads no record at all: its settings are everything it answers.
 */
const SETTINGS_MODULES: ReadonlySet<RunModule> = new Set<RunModule>([
  "restriction", "restriction_analysis", "cloning", "cloning_design", "cloning_evaluation",
  "primer", "primer_site", "primer_single", "mutation", "mutation_coding", "crispr",
]);

/** The bridge function that runs a module (plan 1 modules keep their names). */
function bridgeFunction(module: RunModule): string {
  // The coding analysis of a comparison is the bridge's `run_coding`.
  return module === "mutation_coding" ? "run_coding" : `run_${module}`;
}

/** The ORF search options and defaults, read from the engine (bridge `genetic_codes`). */
export interface OrfOptions {
  genetic_codes: { id: number; name: string }[];
  start_codon_policies: string[];
  rankings: string[];
  defaults: {
    genetic_code: number;
    start_codon_policy: string;
    min_length: number;
    nested: boolean;
    include_partial: boolean;
    ranking: string;
  };
}

/** The bridge's `primer_config_defaults`: the engine's primer settings and the options a page offers. */
export interface PrimerDefaults {
  thermodynamics: { sodium_mM: number; magnesium_mM: number; dntp_mM: number; primer_nM: number } & Record<string, unknown>;
  primer: Record<string, unknown>;
  design: { tm_method: string } & Record<string, unknown>;
  flank: number;
  tm_methods: string[];
  salt_models: { id: string; note: string }[];
  nn_parameter_sets: { id: string; reference: string }[];
}

/** One CRISPR system of the engine (bridge `crispr_systems`, from `analyses.crispr.SYSTEM_DEFINITIONS`). */
export interface CrisprSystem {
  name: string;
  description: string;
  enzyme_family: string;
  pam: string;
  guide_length: number;
  pam_side: string;
}

/** One confirmed site of an enzyme (bridge `primer_sites`): 0-based start, exclusive end, cut boundaries. */
export interface PrimerSite {
  enzyme: string;
  site_start: number;
  site_end: number;
  site_sequence: string;
  strand: string;
  top_cut: number;
  bottom_cut: number;
}
export interface PrimerSites {
  enzyme: string;
  sites: PrimerSite[];
}

/** A binding site of a primer pair (`core.api.binding_features`): 1-based, inclusive, with its critical 3' end. */
export interface PrimerFeature {
  name: string;
  kind: string;
  start: number;
  end: number;
  critical: [number, number];
  critical_label: string;
}

/** The variants in the binding sites of a design (bridge `variants_in_binding_sites`): the engine's findings. */
export interface BindingCheck {
  contig: string;
  variants_on_contig: number;
  designs_checked: string;
  findings: { feature: string; position: number; reference: string; alternative: string; severity: string; region: string }[];
}

/** The engine's self-test of a module (bridge `mutation_self_test`): each check in its order, and the totals. */
export interface SelfTestData {
  tests: { name: string; passed: boolean }[];
  passed: number;
  total: number;
}

/** What a module's view needs to know about its latest run. */
export type RunStatus = "idle" | "running" | "done" | "cancelled" | "error";
export type DeclaredType = "DNA" | "RNA" | "PROTEIN";

/** `literature_sources_info`: the engine's texts of the providers and the limitations of a search. */
export interface LiteratureSources {
  sources: string;
  notes: string[];
  /** The fixed phrases of the terminal's result screens (relevance, completeness, future-date flags, limitation). */
  labels: {
    relevance: string;
    completeness: string;
    future_date: string;
    future_publication_date: string;
    article_limitation: string;
  };
}

/** What the session needs of the network client. */
export interface NetworkCaller {
  call<T = unknown>(fn: string, args?: object): Promise<T>;
  cancel(): Promise<void>;
}

export interface SessionClient {
  call(fn: string, args?: object): Promise<unknown>;
  cancel(): Promise<unknown>;
  setRestoreState(state: object | undefined): void;
  /** The engine client's WARNINGs from the restore it ran after a cancel or a restart (given once). */
  takeRestoreWarnings?(): string[];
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

function sameParams(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) if (JSON.stringify(a[key]) !== JSON.stringify(b[key])) return false;
  return true;
}

export type RestoreOrigin = "autosave" | "project";

export class Session {
  /** Counts the times the engine's session was rebuilt (a cancel, an engine restart, an opened project). */
  restores = $state(0);
  records: RecordInfo[] = $state([]);
  selected: RecordInfo | null = $state(null);
  selectedOrf: SelectedOrf | null = $state(null);
  // Engine payloads are replaced as a whole, never mutated in place, so they are held without deep proxies.
  results: Record<string, ResultView> = $state.raw({});
  /** The latest run's status per module; a record switch or restore resets it. */
  runStatus: Partial<Record<RunModule, RunStatus>> = $state({});
  notices: NoticeItem[] = $state([]);
  /**
   * The range the sequence viewer hands to the Primer module (0-based, end inclusive); cleared whenever the
   * selected record or the session changes.
   */
  primerTarget: { start0: number; end0Inclusive: number } | null = $state(null);
  /** The hits of the current motif result loaded so far, keyed by its result id (see loadMotifHits). */
  motifHits: { resultId: string; hits: any[] } | null = $state.raw(null);
  /** Called once, after the first load has selected record 1 (the app opens a module). */
  onFirstLoad: ((record: RecordInfo) => void) | null = null;
  /** Called with the engine's session state after every successful load, selection or run (the autosave). */
  onState: ((state: SessionState) => void) | null = null;
  /**
   * Called after a saved session was restored, so a module re-arms its timers. The origin says whose session it was:
   * "autosave" is this browser's own (the user's searches), "project" is a file the user opened (it may come from
   * anyone, so nothing is sent to a third party because of it).
   */
  restoredHooks: ((origin: RestoreOrigin) => void)[] = [];
  /** Called after a cancel or an engine restart rebuilt the engine's session: what a module held for it is dead. */
  restartedHooks: (() => void)[] = [];

  private client: SessionClient | null;
  private pending = $state(0);
  private tail: Promise<unknown> = Promise.resolve();
  /** Bumped whenever the selected record or the session changes; a run of an older generation is stale. */
  private generation = 0;
  private inflight: Partial<Record<RunModule, { generation: number; orf: string | null; params?: Record<string, unknown>; promise: Promise<ResultView | null> }>> = {};
  /** The parameters the engine stores per module (from its latest session state). */
  private engineParams: Record<string, Record<string, unknown>> = $state({});
  /**
   * What each current result was computed for: the record's SHA-256 at run time (the engine's input_sha256 of an
   * RNA record hashes its DNA-alphabet sequence, so it differs from the record's), the parameters and, for the
   * modules that read the selected ORF, that ORF (`orfInput`; null when none was selected).
   */
  private resultFor: Partial<Record<RunModule, {
    sha256: string; params: Record<string, unknown>; orf: string | null; reads: string[];
  }>> = $state({});
  private options: Promise<OrfOptions | null> | null = null;
  private enzymes: Promise<EnzymeDatabase | null> | null = null;
  private primerSettings: Promise<PrimerDefaults | null> | null = null;
  private crisprSystemList: Promise<CrisprSystem[] | null> | null = null;
  private literatureSourceInfo: Promise<LiteratureSources | null> | null = null;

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
    this.resultFor = {};
    this.primerTarget = null;
    this.motifHits = null;
  }

  statusOf(module: RunModule): RunStatus {
    return this.runStatus[module] ?? "idle";
  }

  attach(client: SessionClient | null): void {
    this.client = client;
    this.literatureSourceInfo = null;
  }

  /** The network worker's client (literature, BLAST): no worker runs until its first call. */
  network: NetworkCaller | null = null;

  attachNetwork(network: NetworkCaller | null): void {
    this.network = network;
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

  /**
   * Runs a module for the selected record. A new ORF search replaces the ORF list in the engine and clears the
   * selected ORF, unless `reselect` names an ORF key to select again in the new list.
   */
  async run(module: RunModule, params: Record<string, unknown> = {}, reselect?: string): Promise<ResultView | null> {
    const client = this.requireClient();
    if (!client) return null;
    const generation = this.generation;
    const sha256 = this.selected?.sha256 ?? "";
    const orf = this.orfInput();
    const reads = this.readsOf(module, params);
    this.runStatus[module] = "running";
    try {
      const view = await this.call<ResultView>(client, bridgeFunction(module), params);
      // The selection changed while this ran: the result belongs to another record.
      if (generation !== this.generation) return null;
      this.results = { ...this.results, [module]: view };
      this.resultFor[module] = { sha256, params: { ...params }, orf, reads };
      this.runStatus[module] = "done";
      if (module === "orfs") {
        if (reselect) await this.selectOrf(reselect);
        else this.selectedOrf = null;
      }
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

  /**
   * Starts a run of `module` unless one for the selected record is already under way (then returns that one). A
   * module that reads the selected ORF reuses a run under way only when it started for the ORF selected now.
   */
  private ensure(
    module: RunModule, start: () => Promise<ResultView | null>, params?: Record<string, unknown>,
  ): Promise<ResultView | null> {
    const running = this.inflight[module];
    const orf = this.orfInput();
    // A run under way with other settings (given only by the restriction and cloning modules) is not reused.
    if (
      running && running.generation === this.generation && (!ORF_INPUT_MODULES.has(module) || running.orf === orf) &&
      (params === undefined || running.params === undefined || sameParams(running.params, params))
    ) {
      return running.promise;
    }
    const entry = { generation: this.generation, orf, params, promise: Promise.resolve<ResultView | null>(null) };
    entry.promise = start().finally(() => {
      if (this.inflight[module] === entry) delete this.inflight[module];
    });
    this.inflight[module] = entry;
    return entry.promise;
  }

  /** Runs the overview for the selected record unless a run for it is already under way. */
  ensureOverview(): Promise<ResultView | null> {
    return this.ensure("overview", () => this.run("overview"));
  }

  /** Runs the RNA analysis (selected ORF, else the whole record) unless one for this input is under way. */
  ensureRna(params: Record<string, unknown> = {}): Promise<ResultView | null> {
    return this.ensure("rna", () => this.run("rna", params));
  }

  /** Runs the RNA structure (MFE) for the same input; it never runs or replaces the RNA analysis. */
  ensureRnaStructure(): Promise<ResultView | null> {
    return this.ensure("rna_structure", () => this.run("rna_structure"));
  }

  /**
   * Runs the protein analysis (a protein record, or the selected ORF of a DNA/RNA record) unless one for this input
   * is under way.
   */
  ensureProtein(): Promise<ResultView | null> {
    return this.ensure("protein", () => this.run("protein"));
  }

  /** Runs the Digest & Gel analysis (bridge `run_digest`) unless one with the same settings is under way. */
  ensureRestriction(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("restriction", () => this.run("restriction", params), params);
  }

  /** Runs the restriction overview analysis (overview, map, report): its own run, separate from the digest. */
  ensureRestrictionAnalysis(params: Record<string, unknown> = {}): Promise<ResultView | null> {
    return this.ensure("restriction_analysis", () => this.run("restriction_analysis", params), params);
  }

  /** Runs the cloning planner for two loaded records (bridge indexes) unless the same run is under way. */
  ensureCloning(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("cloning", () => this.run("cloning", params), params);
  }

  /** Runs the single-enzyme cloning design ("Select enzyme"). */
  ensureCloningDesign(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("cloning_design", () => this.run("cloning_design", params), params);
  }

  /** Runs the two-enzyme strategy analysis. */
  ensureCloningEvaluation(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("cloning_evaluation", () => this.run("cloning_evaluation", params), params);
  }

  /** Runs a sequence comparison of two loaded records (bridge `run_mutation`: bridge indexes) unless the same run is under way. */
  ensureMutation(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("mutation", () => this.run("mutation", params), params);
  }

  /** Runs the coding consequence analysis of the current comparison (bridge `run_coding`). */
  ensureMutationCoding(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("mutation_coding", () => this.run("mutation_coding", params), params);
  }

  /** Runs Design Primers (bridge `run_primer`: 1-based inclusive target, settings) unless the same run is under way. */
  ensurePrimer(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("primer", () => this.run("primer", params), params);
  }

  /** Runs Design Primers Around a Restriction Site (bridge `run_primer_site`). */
  ensurePrimerSite(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("primer_site", () => this.run("primer_site", params), params);
  }

  /** Runs the Single Primer Analysis of a typed primer (bridge `run_primer_single`); it reads no record. */
  ensurePrimerSingle(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("primer_single", () => this.run("primer_single", params), params);
  }

  /** Runs CRISPR Target Discovery (bridge `run_crispr`: system, use_selected_orf) unless the same run is under way. */
  ensureCrispr(params: Record<string, unknown>): Promise<ResultView | null> {
    return this.ensure("crispr", () => this.run("crispr", params), params);
  }

  /** The terminal's "Pipeline status" as data (bridge `pipeline_status`); null after an error, which is shown as a notice. */
  async pipelineStatus(): Promise<PipelineStatus | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      return await this.call<PipelineStatus>(client, "pipeline_status");
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /** The session report as a file text (bridge `session_report`): "json" is complete, "md" a summary. */
  async sessionReport(fmt: "json" | "md"): Promise<ReportFile | null> {
    return this.fileCall("session_report", { fmt });
  }

  /** The JSON report of one result (bridge `result_json`). */
  async resultJson(resultId: string): Promise<ReportFile | null> {
    return this.fileCall("result_json", { result_id: resultId });
  }

  /**
   * A bridge call whose reply is `{filename, text_result_id, text: {total, first}}`: the text stays in the worker
   * (a genome's report is 85 MB) and is read here in windows. Null after an error, which is shown as a notice.
   */
  private async fileCall(fn: string, args: object): Promise<ReportFile | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      const reply = await this.call<WindowedFile>(client, fn, args);
      const parts = await this.readParts(reply);
      return parts === null ? null : { filename: reply.filename, parts };
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /** The text of a windowed reply as the windows it is read in (`text_window`, field `text`); null when a window failed. */
  async readParts(reply: WindowedText): Promise<string[] | null> {
    return readWindowedText(reply, (id, start, length) => this.textWindow(id, "text", start, length));
  }

  /** The report of the current comparison (bridge `mutation_report`; `includeCoding` false leaves the coding analysis out); null after an error, which is shown as a notice. */
  async mutationReport(includeCoding = true): Promise<{ result_id: string; text: { total: number; first: string } } | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      return await this.call<{ result_id: string; text: { total: number; first: string } }>(
        client, "mutation_report", includeCoding ? undefined : { include_coding: false },
      );
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /** Runs the engine's mutation self-test; `cancelled` is true when the user cancelled it, null for a failure. */
  async mutationSelfTest(): Promise<{ result: SelfTestData | null; cancelled: boolean }> {
    const client = this.requireClient();
    if (!client) return { result: null, cancelled: false };
    try {
      return { result: await this.call<SelfTestData>(client, "mutation_self_test"), cancelled: false };
    } catch (error) {
      this.report(error);
      return { result: null, cancelled: (error as { kind?: string } | undefined)?.kind === "cancelled" };
    }
  }

  /**
   * One call of the Variants bridge. A call that changes the variant set (`changes`) is followed by the new session
   * state for the restore path, so a cancel or the autosave never loses it. `cancelled` is true when the user
   * cancelled it; `value` is null for a failure (shown as a notice) and for a cancel.
   */
  async variantsCall<T>(fn: string, args: object = {}, changes = false): Promise<{ value: T | null; cancelled: boolean }> {
    const client = this.requireClient();
    if (!client) return { value: null, cancelled: false };
    try {
      const value = await this.call<T>(client, fn, args);
      if (changes) await this.syncRestoreState();
      return { value, cancelled: false };
    } catch (error) {
      this.report(error);
      return { value: null, cancelled: (error as { kind?: string } | undefined)?.kind === "cancelled" };
    }
  }

  /**
   * One engine call whose failure the caller handles itself (no notice): the BLAST job loop shows the engine's
   * sentence on the job. A call that changes what the session saves (`changes`) is followed by the new session state
   * for the autosave and the restore path. Rejects with the engine's error (`kind` "cancelled" after a cancel).
   */
  async rawCall<T>(fn: string, args: object = {}, changes = false): Promise<T> {
    const client = this.requireClient();
    if (!client) throw new Error("The engine is not available.");
    const value = await this.call<T>(client, fn, args);
    if (changes) await this.syncRestoreState();
    return value;
  }

  /** The ORF search parameters the engine has stored (the last search, or a restored session's); {} if none. */
  orfParams(): Record<string, unknown> {
    return { ...(this.engineParams.orfs ?? {}) };
  }

  /**
   * True when the module's result belongs to the selected record: run for it in this generation (the record's
   * SHA-256 at run time; the engine's input_sha256 of an RNA record hashes its DNA-alphabet sequence instead).
   * An ORF result must also match the parameters the engine has stored. The overview's are not compared: the
   * bridge stores its defaults ({profile_window, profile_step}) while the app runs it with {}. A module that reads
   * the selected ORF (RNA, structure, protein) is current only for the ORF selected now (or none, as at run time):
   * selecting or clearing an ORF makes it stale, and its view recomputes through `ensure` or offers "Run again".
   */
  hasCurrent(module: RunModule, params?: Record<string, unknown>): boolean {
    const done = this.resultFor[module];
    if (SETTINGS_MODULES.has(module)) {
      // Current for the settings asked for (when given) and for the SHA-256 of every record the run read.
      if (!done || !this.results[module]) return false;
      if (params !== undefined && !sameParams(done.params, params)) return false;
      const reads = this.readsOf(module, done.params);
      return reads.length === done.reads.length && reads.every((sha, i) => sha !== "" && sha === done.reads[i]);
    }
    if (!this.selected || !this.results[module] || !done || done.sha256 !== this.selected.sha256) return false;
    if (ORF_INPUT_MODULES.has(module) && done.orf !== this.orfInput()) return false;
    return module !== "orfs" || sameParams(done.params, this.engineParams.orfs ?? {});
  }

  /** The result of a restriction, cloning or primer run when it answers exactly `params` for the records it read, else null. */
  currentFor(module: RunModule, params: Record<string, unknown>): ResultView | null {
    return this.hasCurrent(module, params) ? (this.results[module] ?? null) : null;
  }

  /**
   * The SHA-256 of every record a restriction, cloning or primer run reads, in order: the selected record (restriction,
   * primer design), or the vector and the insert (cloning; bridge record indexes); none for a single primer. "" for a
   * record that is not loaded.
   */
  private readsOf(module: RunModule, params: Record<string, unknown>): string[] {
    if (!SETTINGS_MODULES.has(module)) return [];
    const shaOf = (index: unknown) => this.records.find((r) => r.index === index)?.sha256 ?? "";
    if (module === "restriction" || module === "restriction_analysis" || module === "primer" || module === "primer_site" || module === "crispr") {
      return [this.selected?.sha256 ?? ""];
    }
    if (module === "primer_single") return [];
    if (module === "mutation") return [shaOf(params.reference_index), shaOf(params.variant_index)];
    if (module === "mutation_coding") {
      // The coding analysis reads the comparison's two records, whichever comparison is current now.
      const data = this.results.mutation?.data as { reference_record?: { index: number }; variant_record?: { index: number } } | undefined;
      return [shaOf(data?.reference_record?.index), shaOf(data?.variant_record?.index)];
    }
    return [shaOf(params.vector_index), shaOf(params.insert_index)];
  }

  /**
   * The selected ORF as an input of the modules that read it: its key and the genetic code it was found with (a
   * new ORF search can find the same key with another code); null when none is selected.
   */
  private orfInput(): string | null {
    const orf = this.selectedOrf;
    return orf ? `${orf.key}@${orf.genetic_code}` : null;
  }

  /** True when the ORF result belongs to the selected record and was computed with the stored parameters. */
  hasCurrentOrfs(): boolean {
    return this.hasCurrent("orfs");
  }

  /**
   * Runs the ORF search with the stored parameters unless one is under way, and keeps the selected ORF (after a
   * restore the engine holds the selection, but the page has no ORF result yet).
   */
  ensureOrfs(): Promise<ResultView | null> {
    return this.ensure("orfs", () => this.run("orfs", this.orfParams(), this.selectedOrf?.key));
  }

  /** The engine's genetic codes and ORF search options; asked once. */
  orfOptions(): Promise<OrfOptions | null> {
    if (!this.options) {
      const client = this.requireClient();
      if (!client) return Promise.resolve(null);
      this.options = this.call<OrfOptions>(client, "genetic_codes").catch((error) => {
        this.options = null;
        this.report(error);
        return null;
      });
    }
    return this.options;
  }

  /** The engine's enzyme database (Type II and Type IIS, bridge `enzymes`); asked once. */
  enzymeDatabase(): Promise<EnzymeDatabase | null> {
    if (!this.enzymes) {
      const client = this.requireClient();
      if (!client) return Promise.resolve(null);
      this.enzymes = this.call<EnzymeDatabase>(client, "enzymes").catch((error) => {
        this.enzymes = null;
        this.report(error);
        return null;
      });
    }
    return this.enzymes;
  }

  /** The engine's primer settings and their defaults (bridge `primer_config_defaults`); asked once. */
  primerDefaults(): Promise<PrimerDefaults | null> {
    if (!this.primerSettings) {
      const client = this.requireClient();
      if (!client) return Promise.resolve(null);
      this.primerSettings = this.call<PrimerDefaults>(client, "primer_config_defaults").catch((error) => {
        this.primerSettings = null;
        this.report(error);
        return null;
      });
    }
    return this.primerSettings;
  }

  /**
   * The search suggestion of the selected record and ORF (bridge `literature_context`, analysis worker); null when
   * there is no record. The suggestion is only shown; nothing is sent from it.
   */
  async literatureContext(): Promise<LiteratureContext | null> {
    const client = this.client;
    if (!client || !this.selected) return null;
    try {
      return await this.call<LiteratureContext>(client, "literature_context");
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /** The engine's own texts of the literature sources and limitations (bridge `literature_sources_info`); asked once. */
  literatureSources(): Promise<LiteratureSources | null> {
    if (!this.literatureSourceInfo) {
      const client = this.requireClient();
      if (!client) return Promise.resolve(null);
      this.literatureSourceInfo = this.call<LiteratureSources>(client, "literature_sources_info").catch((error) => {
        this.literatureSourceInfo = null;
        this.report(error);
        return null;
      });
    }
    return this.literatureSourceInfo;
  }

  /** The engine's CRISPR systems with their descriptions (bridge `crispr_systems`); asked once. */
  crisprSystems(): Promise<CrisprSystem[] | null> {
    if (!this.crisprSystemList) {
      const client = this.requireClient();
      if (!client) return Promise.resolve(null);
      this.crisprSystemList = this.call<{ systems: CrisprSystem[] }>(client, "crispr_systems").then((reply) => reply.systems).catch((error) => {
        this.crisprSystemList = null;
        this.report(error);
        return null;
      });
    }
    return this.crisprSystemList;
  }

  /**
   * The confirmed sites of one enzyme on the selected record (bridge `primer_sites`). The engine's refusal (an unknown
   * enzyme, an enzyme without a site) comes back as `error`, for the form that asked; it is no session notice.
   */
  async primerSites(enzyme: string): Promise<{ sites: PrimerSites | null; error: string | null }> {
    const client = this.requireClient();
    if (!client) return { sites: null, error: "The engine is not available." };
    try {
      return { sites: await this.call<PrimerSites>(client, "primer_sites", { enzyme }), error: null };
    } catch (error) {
      if ((error as { kind?: string } | undefined)?.kind === "input") return { sites: null, error: messageOf(error) };
      this.report(error);
      return { sites: null, error: null };
    }
  }

  /** The binding sites of the top pairs of a design the engine holds (bridge `primer_binding_sites`); null on an error. */
  async primerBindingSites(resultId: string, topN: number): Promise<PrimerFeature[] | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      return (await this.call<{ features: PrimerFeature[] }>(client, "primer_binding_sites", { result_id: resultId, top_n: topN })).features;
    } catch (error) {
      // The engine may have dropped the result because the page is switching records: that is not worth a notice.
      if ((error as { kind?: string } | undefined)?.kind !== "input") this.report(error);
      return null;
    }
  }

  /** The variants in the binding sites of a primer or guide design the engine holds; null without a mapping or on an error. */
  async variantsInBindingSites(resultId: string): Promise<BindingCheck | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      return await this.call<BindingCheck | null>(client, "variants_in_binding_sites", { result_id: resultId });
    } catch (error) {
      // The engine may have dropped the result because the page is switching records: that is not worth a notice.
      if ((error as { kind?: string } | undefined)?.kind !== "input") this.report(error);
      return null;
    }
  }

  /** A page of the latest ORF result (beyond the first 500 that the run returns). */
  async pageOrfs(resultId: string, offset: number, limit: number): Promise<{ items: unknown[]; total: number } | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      return await this.call<{ items: unknown[]; total: number }>(client, "page", {
        result_id: resultId, field: "orfs", offset, limit,
      });
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /**
   * A window of any list-valued field of a module's current result (dotted paths allowed); `fields` projects each
   * item to those keys.
   */
  async pageResult(
    resultId: string, field: string, offset: number, limit: number, fields?: string[],
  ): Promise<{ items: any[]; total: number } | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      return await this.call<{ items: any[]; total: number }>(client, "page", {
        result_id: resultId, field, offset, limit, ...(fields ? { fields } : {}),
      });
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /** `length` characters (at most 20,000) of a text field of a module's result from 0-based `start`; null on an error. */
  async textWindow(
    resultId: string, field: string, start: number, length: number,
  ): Promise<{ start: number; text: string; total_length: number } | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      return await this.call<{ start: number; text: string; total_length: number }>(client, "text_window", {
        result_id: resultId, field, start, length,
      });
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /** One window of the selected record's sequence (0-based `start`, `length` at most 20,000); null on an error. */
  async sequenceWindow(start: number, length: number, strand: "+" | "both" = "+"): Promise<SequenceWindow | null> {
    const client = this.requireClient();
    if (!client) return null;
    try {
      return await this.call<SequenceWindow>(client, "sequence_window", { start, length, strand });
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /** True while `id` is still the engine-held, current result of `module` for the selected record. */
  private isCurrentResult(module: RunModule, id: string): boolean {
    return this.hasCurrent(module) && this.results[module]?.result_id === id;
  }

  /** The hits of the current motif result loaded so far; none when they belong to another result. */
  motifHitsCurrent(): any[] {
    const view = this.results.motif;
    return view && this.hasCurrent("motif") && this.motifHits?.resultId === view.result_id ? this.motifHits.hits : [];
  }

  private motifLoad: { id: string; promise: Promise<void> } | null = null;

  /**
   * Loads every hit of the current motif result (the run returns the first 500; the rest comes through `page`),
   * once per result id. A result that went stale meanwhile (record switch, cancel) ends the loading silently.
   */
  loadMotifHits(): Promise<void> {
    const view = this.results.motif;
    if (!view || !this.hasCurrent("motif")) return Promise.resolve();
    if (this.motifLoad?.id === view.result_id) return this.motifLoad.promise;
    const id = view.result_id;
    const promise = this.pageMotifHits(id).finally(() => {
      if (this.motifLoad?.id === id) this.motifLoad = null;
    });
    this.motifLoad = { id, promise };
    return promise;
  }

  private async pageMotifHits(id: string): Promise<void> {
    const client = this.client;
    const view = this.results.motif;
    if (!client || !view) return;
    const data = view.data as { hits: any[]; hit_total: number; truncated: boolean };
    // The engine keeps at most max_hits hits; hit_total is the full count.
    const available = data.truncated ? Number(view.parameters.max_hits) : data.hit_total;
    let loaded = this.motifHits?.resultId === id ? this.motifHits.hits : [...data.hits];
    this.motifHits = { resultId: id, hits: loaded };
    while (loaded.length < available) {
      if (!this.isCurrentResult("motif", id)) return;
      let next: { items: any[]; total: number };
      try {
        next = await this.call<{ items: any[]; total: number }>(client, "page", {
          result_id: id, field: "hits", offset: loaded.length, limit: 500,
        });
      } catch (error) {
        // The engine may have dropped the result because the page is switching records: let that settle first.
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (this.isCurrentResult("motif", id)) this.report(error);
        return;
      }
      if (!this.isCurrentResult("motif", id) || next.items.length === 0) return;
      loaded = [...loaded, ...next.items];
      this.motifHits = { resultId: id, hits: loaded };
    }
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
    // What the restore could not bring back (a variant set, a declared type, an ORF) is shown, as after opening a project.
    for (const text of client.takeRestoreWarnings?.() ?? []) this.addNotice({ level: "warning", text });
    this.restores += 1;
    for (const hook of this.restartedHooks) hook();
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
      } else {
        this.dropEngineHeldResults();
      }
      const state = await this.call<SessionState>(client, "session_state");
      this.engineParams = (state.params as Record<string, Record<string, unknown>> | undefined) ?? {};
      if (!state.selected_orf_key) this.selectedOrf = null;
    } catch {
      // The engine failed; its status already says so.
    }
  }

  /**
   * After a cancel the engine was restarted: it no longer holds the results it kept for select and page (its
   * restore re-runs only the ORF search for a selected ORF, under a new result id), so paging, selection and CSV
   * would fail on a dead id. Every module result except the overview (which needs nothing from the engine) is
   * dropped; each view then recomputes through its own `ensure` path, or offers "Run again".
   */
  private dropEngineHeldResults(): void {
    const kept: Record<string, ResultView> = {};
    for (const [module, view] of Object.entries(this.results)) if (module === "overview") kept[module] = view;
    this.results = kept;
    for (const module of Object.keys(this.resultFor) as RunModule[]) if (module !== "overview") delete this.resultFor[module];
    // A finished run becomes "not run yet"; a cancelled or failed one keeps its status (Run again).
    for (const module of Object.keys(this.runStatus) as RunModule[]) {
      if (module !== "overview" && this.runStatus[module] === "done") this.runStatus[module] = "idle";
    }
    this.motifHits = null;
  }

  private async syncRestoreState(): Promise<void> {
    if (!this.client) return;
    const state = await this.call<SessionState>(this.client, "session_state");
    this.engineParams = (state.params as Record<string, Record<string, unknown>> | undefined) ?? {};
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
  restoreFrom(state: SessionState, origin: RestoreOrigin = "autosave"): Promise<boolean> {
    this.pending += 1;
    const run = this.tail.then(() => this.doRestore(state, origin));
    this.tail = run.catch(() => undefined);
    return run.finally(() => (this.pending -= 1));
  }

  private async doRestore(state: SessionState, origin: RestoreOrigin): Promise<boolean> {
    const client = this.requireClient();
    if (!client) return false;
    try {
      const restored = await this.call<{
        records: RecordInfo[];
        selected_record: number | null;
        selected_orf: SelectedOrf | null;
        warnings?: string[];
      }>(client, "restore", { state });
      this.restores += 1;
      this.records = restored.records;
      this.selected = restored.records.find((r) => r.index === restored.selected_record) ?? null;
      this.results = {};
      this.resetRuns();
      this.selectedOrf = restored.selected_orf ?? null;
      this.notices = this.notices.filter((n) => n.source !== TYPE_SOURCE);
      for (const text of restored.warnings ?? []) this.addNotice({ level: "warning", text });
      if (this.selected) this.presentType(this.selected);
      await this.syncRestoreState();
      for (const hook of this.restoredHooks) hook(origin);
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
      for (const hook of this.restoredHooks) hook(origin);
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
    // The engine stopped during this call and the client restarts it (the cancel path): once it is back, take
    // records and selection from it, as after a cancel; a restore that failed is an ERROR of its own.
    const restart = (error as { restart?: Promise<void> } | undefined)?.restart;
    if (restart) {
      void restart.then(
        () => this.resync(),
        (failure) => {
          this.addNotice({ level: "error", text: messageOf(failure) });
          return this.resync();
        },
      );
    }
  }
}

export const session = new Session();
