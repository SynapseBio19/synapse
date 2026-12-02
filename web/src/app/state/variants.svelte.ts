// SPDX-License-Identifier: AGPL-3.0-or-later
// The store of the Variants module: the working set of variants lives in the engine (`session.variant_set`); this
// store holds what the page shows of it and one method per bridge call. Like the session's runs it takes a result only
// when no later call has started meanwhile (a counter), a cancel leaves the NOTE and "Run again", and it reads the
// engine's state again whenever the session changed under it (a reload, a cancel, a record switch).
import { downloadText } from "../modules/shared/download";
import type { CohortData, VariantStatistics } from "../modules/mutation/variantFormat";
import { session, type ResultView, type SelfTestData, type WindowedFile, codePoints } from "./session.svelte";

export type VariantStatus = "idle" | "running" | "done" | "cancelled" | "error";

export type VariantTab =
  | "load" | "add" | "normalize" | "filter" | "statistics" | "analyze" | "compare" | "cohort"
  | "export-vcf" | "export-tsv" | "report" | "selftest";

/** What every bridge call returns: the analysis of the working set (`result_id` and `data` are null when it is empty). */
interface Reply {
  result_id: string | null;
  data: { variants: { total: number }; [field: string]: unknown } | null;
  [field: string]: unknown;
}

interface StateReply extends Reply {
  filter: ResultView | null;
  criteria: Record<string, unknown> | null;
  contigs: string[];
  mapped_contig: string | null;
  filter_defaults: Record<string, unknown>;
}

export interface NormalizeInfo {
  reference_check: { checked: number; mismatched: number; not_checked: number } | null;
  with_reference: number;
  without_reference: number;
  mapped_contig: string | null;
  notes: string[];
}

export interface CompareInfo {
  filename: string;
  text: string;
}

const MIME = { vcf: "text/vcf", tsv: "text/tab-separated-values" } as const;
/** The report is read in windows of at most 20,000 characters (the bridge's limit). */
const WINDOW = 20_000;

class VariantsStore {
  /** The working set (the engine's variants, the terminal's "Loaded variants"). */
  count = $state(0);
  /** The variants that passed the current filter view (the terminal's "Current filter view"), null without one. */
  filteredCount = $state<number | null>(null);
  /** The analysis of the working set; null while the set is empty. */
  view = $state.raw<ResultView | null>(null);
  status = $state<VariantStatus>("idle");
  /** The VCF contig whose variants are kept for the selected record (set by Normalize Variants). */
  mappedContig = $state<string | null>(null);
  tab = $state<VariantTab>("load");

  /** The VCF's contigs (sorted, as the terminal lists them). */
  contigs = $state.raw<string[]>([]);
  /** The filter view (a ResultView of `variant_filter`) and the criteria that made it. */
  filter = $state.raw<ResultView | null>(null);
  criteria = $state.raw<Record<string, unknown> | null>(null);
  /** The engine's default `VariantFilter` fields (the filter form's start values). */
  defaults = $state.raw<Record<string, unknown> | null>(null);

  loaded = $state.raw<{ loaded: number; reference_only: number; notes: string[] } | null>(null);
  added = $state<string | null>(null);
  normalized = $state.raw<NormalizeInfo | null>(null);
  statistics = $state.raw<VariantStatistics | null>(null);
  /** True once Analyze Variants was chosen for the working set as it is now. */
  analyzed = $state(false);
  cohort = $state.raw<CohortData | null>(null);
  comparison = $state.raw<ResultView | null>(null);
  compareInput = $state.raw<CompareInfo | null>(null);
  exported = $state<{ filename: string; characters: number } | null>(null);
  /** The full report text: null while it is read or before it was asked for; `failed` after a failed read. */
  report = $state.raw<{ text: string | null; failed: boolean }>({ text: null, failed: false });
  selfTest = $state.raw<{ status: "idle" | "running" | "done" | "cancelled" | "error"; result: SelfTestData | null }>({
    status: "idle", result: null,
  });

  /** Counts the calls that change what the page shows; a result of an older count is dropped. */
  private token = 0;
  /** The same guard for the self-test, which has a status of its own. */
  private selfTestToken = 0;
  /** The call "Run again" repeats after a cancel. */
  private again: (() => Promise<unknown>) | null = null;
  /** The session the page last read the engine's state for (the records array and the selected record). */
  private synced: { records: unknown; selected: number | null; restores: number } | null = null;

  /** Forgets everything (a new session, tests). */
  reset(): void {
    this.token += 1;
    this.count = 0;
    this.filteredCount = null;
    this.view = null;
    this.status = "idle";
    this.mappedContig = null;
    this.tab = "load";
    this.contigs = [];
    this.filter = null;
    this.criteria = null;
    this.defaults = null;
    this.clearOutputs();
    this.loaded = null;
    this.added = null;
    this.normalized = null;
    this.selfTestToken += 1;
    this.selfTest = { status: "idle", result: null };
    this.again = null;
    this.synced = null;
  }

  /** The results that describe the working set as it was: dropped when the set changes. */
  private clearOutputs(): void {
    this.statistics = null;
    this.analyzed = false;
    this.cohort = null;
    this.comparison = null;
    this.exported = null;
    this.report = { text: null, failed: false };
  }

  private take(reply: Reply): void {
    this.view = reply.result_id ? (reply as unknown as ResultView) : null;
    this.count = reply.data ? reply.data.variants.total : 0;
  }

  private takeState(reply: StateReply): void {
    this.take(reply);
    this.filter = reply.filter;
    this.criteria = reply.criteria;
    this.filteredCount = reply.filter ? (reply.filter.data as { passed: { total: number } }).passed.total : null;
    this.contigs = reply.contigs;
    this.mappedContig = reply.mapped_contig;
    this.defaults = reply.filter_defaults;
  }

  private settle(): void {
    this.status = this.view ? "done" : "idle";
  }

  /**
   * One bridge call that changes what the page shows. Returns the reply, or null when the call failed, was cancelled
   * or was overtaken by a later call. `change` says what the call changes in the engine: `"set"` (the working set: the
   * page reads its state again), `"filter"` (only the filter view) or nothing. Both are saved for the restore path.
   */
  private async exec<T extends Reply>(
    fn: string, args: object, change: "set" | "filter" | null, apply: (reply: T) => void | Promise<void>,
  ): Promise<T | null> {
    const token = ++this.token;
    this.status = "running";
    this.again = () => this.exec(fn, args, change, apply);
    const { value, cancelled } = await session.variantsCall<T>(fn, args, change !== null);
    if (token !== this.token) return null;
    if (!value) {
      if (cancelled) {
        // The engine was restarted and restored: take its state again (the ids it held are gone).
        this.status = "cancelled";
        void this.readState(true);
      } else this.settle();
      return null;
    }
    this.take(value);
    const pending = apply(value);
    if (pending) {
      await pending; // a synchronous `apply` adds no tick
      if (token !== this.token) return null;
    }
    if (change === "set") {
      // The set changed: what described the old one is gone; the contigs, filter view and mapping are the engine's.
      const state = await session.variantsCall<StateReply>("variants_state");
      if (token !== this.token) return null;
      if (state.value) this.takeState(state.value);
    }
    this.again = null;
    this.settle();
    return value;
  }

  /**
   * Reads the engine's state (the set, its filter view, contigs and mapping); silent, no status of its own.
   * `restored` says the engine was restarted and restored (a cancel, a stop, a project): what was shown about the old
   * engine's set, its outputs and its notes, is dropped even when the new set has as many variants.
   */
  async readState(restored = false): Promise<void> {
    const token = ++this.token;
    const { value } = await session.variantsCall<StateReply>("variants_state");
    if (token !== this.token || !value) return;
    const changed = this.count !== (value.data ? value.data.variants.total : 0);
    this.takeState(value);
    // The ids of a comparison and of the filter lists belong to the engine that is gone; the numbers do not.
    this.comparison = null;
    if (changed || restored) this.clearOutputs();
    if (restored) {
      this.loaded = null;
      this.added = null;
      this.normalized = null;
    }
    if (this.status !== "cancelled") this.settle();
  }

  /**
   * Reads the engine's state unless this page read it for the same session and selected record. `restores` counts the
   * restores the session ran (`Session.restores`): a new one means the engine's set is a rebuilt one.
   */
  syncWith(records: unknown, selected: number | null, restores = 0): void {
    const last = this.synced;
    if (last && last.records === records && last.selected === selected && last.restores === restores) return;
    this.synced = { records, selected, restores };
    void this.readState(last !== null && last.restores !== restores);
  }

  /** "Run again" after a cancel: repeats the call that was cancelled. */
  runAgain(): void {
    const again = this.again;
    if (again) void again();
  }

  // ---- The bridge calls, in the terminal's menu order --------------------------------------------------------------

  /** Load VCF: the text replaces the working set. */
  load(filename: string, text: string, splitMultiallelic: boolean): Promise<unknown> {
    return this.exec<Reply & { loaded: number; reference_only: number; notes: string[] }>(
      "variants_load", { filename, text, split_multiallelic: splitMultiallelic }, "set", (reply) => {
        this.clearOutputs();
        this.added = null;
        this.normalized = null;
        this.loaded = { loaded: reply.loaded, reference_only: reply.reference_only, notes: reply.notes };
      });
  }

  /** Add Variant Manually; the position and quality arrive as typed (the engine checks them). */
  add(chromosome: string, position: unknown, reference: string, alternative: string, quality: unknown): Promise<unknown> {
    return this.exec<Reply & { added: string }>(
      "variants_add", { chromosome, position, reference, alternative, quality }, "set", (reply) => {
        this.clearOutputs();
        this.loaded = null;
        this.normalized = null;
        this.added = reply.added;
      });
  }

  /** Normalize Variants against the selected record for `contig` (null: trimmed only). */
  normalize(contig: string | null): Promise<unknown> {
    return this.exec<Reply & NormalizeInfo>("variants_normalize", { contig }, "set", (reply) => {
      this.clearOutputs();
      this.loaded = null;
      this.added = null;
      this.normalized = {
        reference_check: reply.reference_check, with_reference: reply.with_reference,
        without_reference: reply.without_reference, mapped_contig: reply.mapped_contig, notes: reply.notes,
      };
    });
  }

  /** Filter Variants: the filter view is kept; the set itself is not changed. */
  async filterBy(criteria: Record<string, unknown>): Promise<unknown> {
    return this.exec<Reply & { filter: ResultView }>("variants_filter", { criteria }, "filter", (reply) => {
      this.filter = reply.filter;
      this.criteria = { ...criteria };
      this.filteredCount = (reply.filter.data as { passed: { total: number } }).passed.total;
    });
  }

  /** Variant Statistics. */
  loadStatistics(): Promise<unknown> {
    return this.exec<Reply & { statistics: VariantStatistics }>("variants_statistics", {}, null, (reply) => {
      this.statistics = reply.statistics;
    });
  }

  /** Analyze Variants: the analysis of the working set (every call returns it; this one only asks for it). */
  analyze(): Promise<unknown> {
    return this.exec<Reply>("variants_analyze", {}, null, () => {
      this.analyzed = true;
    });
  }

  /** Compare Variant Sets: the working set against a second VCF text. */
  compare(filename: string, text: string): Promise<unknown> {
    return this.exec<Reply & { comparison: ResultView }>("variants_compare", { filename, text }, null, (reply) => {
      this.comparison = reply.comparison;
      this.compareInput = { filename, text };
    });
  }

  /** Cohort / Sample Analysis. */
  loadCohort(): Promise<unknown> {
    return this.exec<Reply & { cohort: CohortData }>("variants_cohort", {}, null, (reply) => {
      this.cohort = reply.cohort;
    });
  }

  /** Export VCF / Export TSV: the engine's text is saved under the engine's file name. */
  exportAs(fmt: "vcf" | "tsv"): Promise<unknown> {
    return this.exec<Reply & WindowedFile>("variants_export", { fmt }, null, async (reply) => {
      const parts = await session.readParts(reply);
      if (parts === null) return;
      downloadText(reply.filename, parts, MIME[fmt]);
      this.exported = { filename: reply.filename, characters: reply.text.total };
    });
  }

  /** Full Variant Report: the engine's report text, read in windows. */
  async loadReport(): Promise<void> {
    const reply = await this.exec<Reply & { report: { result_id: string; text: { total: number; first: string } } }>(
      "variants_report", {}, null, () => {
        this.report = { text: null, failed: false };
      });
    if (!reply) return;
    const token = this.token;
    const { result_id, text: head } = reply.report;
    let text = "";
    let length = 0; // code points, as the bridge counts them
    while (length < head.total) {
      const next = await session.textWindow(result_id, "report_text", length, WINDOW);
      if (token !== this.token) return;
      if (!next || next.text.length === 0) break;
      text += next.text;
      length += codePoints(next.text);
    }
    this.report = length < head.total ? { text: null, failed: true } : { text, failed: false };
  }

  /** The engine's variant self-test (it reads no variant). */
  async runSelfTest(): Promise<void> {
    const token = ++this.selfTestToken;
    this.selfTest = { status: "running", result: null };
    const { value, cancelled } = await session.variantsCall<SelfTestData>("variants_self_test");
    if (token !== this.selfTestToken) return;
    this.selfTest = { status: value ? "done" : cancelled ? "cancelled" : "error", result: value };
  }
}

export const variants = new VariantsStore();
export type { VariantsStore };
