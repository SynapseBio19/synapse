// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the BLAST views: the terminal's entries as tabs and its number formats (ui/blast_menu.py,
// `print_hit_summary`, `print_hit_detail`). Nothing here computes a scientific value; the hits, the E-value texts
// (`best_evalue_text`, `evalue_text`: the engine's three significant figures), the evidence, the taxonomy, the
// comparison, the alignments and the fixed phrases are the engine's.
import { pyFixed } from "../../format/numbers";

export type BlastTab =
  | "search" | "resume" | "summary" | "detail" | "evidence" | "taxonomy" | "compare" | "export" | "report" | "selftest"
  | "programs";

/** The entries of the terminal's BLAST menu that the web app offers, in its order (local BLAST+ is terminal only). */
export const BLAST_TABS: { id: BlastTab; label: string }[] = [
  { id: "search", label: "Run BLAST Search" },
  { id: "resume", label: "Resume Search by Request ID" },
  { id: "summary", label: "Result Summary" },
  { id: "detail", label: "Hit Detail & Alignment" },
  { id: "evidence", label: "Evidence Profile" },
  { id: "taxonomy", label: "Taxonomic Overview" },
  { id: "compare", label: "Compare BLAST Runs" },
  { id: "export", label: "Export Results" },
  { id: "report", label: "Full BLAST Report" },
  { id: "selftest", label: "BLAST Self-Test" },
  { id: "programs", label: "Supported Programs & Databases" },
];

/** What the terminal has and the browser cannot: local searches need executables and databases on disk. */
export const TERMINAL_ONLY = ["Local BLAST+", "BLAST Database Manager", "Database Status"] as const;

/** The guide's sentence on the E-value (docs/USER_GUIDE.md, "BLAST Search"), shown as help text. */
export const EVALUE_HELP =
  "The E-value is the number of hits this good expected by chance in a database of this size: smaller is better, and 0 means \"too small to represent\". Similarity does not prove the same function.";

/** Export formats of the terminal's "Export Results" (.json .csv .txt). */
export const EXPORTS = [
  { fmt: "json", label: "JSON", mime: "application/json" },
  { fmt: "csv", label: "CSV", mime: "text/csv" },
  { fmt: "txt", label: "Text", mime: "text/plain" },
] as const;
export type ExportFormat = (typeof EXPORTS)[number]["fmt"];

export interface BlastHsp {
  number: number;
  identity_percent: number;
  query_coverage: number;
  bit_score: number;
  evalue_text: string;
}

/** One entry of the ranked list (`hit_to_dict` and the E-value text). */
export interface RankedHit {
  hit_id: string;
  accession: string;
  definition: string;
  length: number;
  best_identity_percent: number;
  best_coverage_percent: number;
  best_bit_score: number;
  best_evalue_text: string;
  hsps: BlastHsp[];
  scientific_names: string[];
}

export interface EvidenceItem {
  hit_id: string;
  accession: string;
  identity_percent: number;
  query_coverage_percent: number;
  evalue_text: string;
  bit_score: number;
  evidence_score: number;
  evidence_band: string;
  notes: string[];
}

export interface HitDetailData {
  rank: number;
  hit: RankedHit;
  evidence: EvidenceItem;
  taxonomy_source: string;
  alignments: { number: number; text: string }[];
  best_hsp_number: number | null;
}

export interface TaxonomyData {
  hits_analyzed: number;
  identified: number;
  unknown: number;
  inferred: number;
  groups: { name: string; hits: number }[];
}

export type CompareData =
  | { available: false }
  | {
    available: true;
    query_a: string;
    query_b: string;
    common_accessions: string[];
    unique_to_a: string[];
    unique_to_b: string[];
    identity_differences: Record<string, number | string>;
    coverage_differences: Record<string, number | string>;
  };

export interface SelfTestData {
  tests: { name: string; passed: boolean; detail: string }[];
  passed: number;
  total: number;
}

/** The query the form would send (`blast_query`). */
export interface QueryInfo {
  name: string;
  sequence_type: string;
  length: number;
  source: string;
  sha256: string;
  notes: string[];
  compatible_programs: string[];
}

/** "Send this query to NCBI?" is the engine's question; the button says it without the question mark. */
export function buttonOf(question: string): string {
  return question.replace(/\?\s*$/, "");
}

/** The engine's resume question with the request ID filled in. */
export function resumeQuestion(template: string, rid: string): string {
  return template.replace("{rid}", rid);
}

/** The terminal's `{x:.2f}%`. */
export function percent(x: number): string {
  return `${pyFixed(x, 2)}%`;
}

/** The terminal's HSP line of `print_hit_detail`. */
export function hspLine(hsp: BlastHsp): string {
  return `HSP ${hsp.number}: identity=${percent(hsp.identity_percent)} | coverage=${percent(hsp.query_coverage)} | E-value=${hsp.evalue_text} | bit score=${pyFixed(hsp.bit_score, 2)}`;
}

/** Elapsed time as mm:ss (hh:mm:ss from an hour). */
export function elapsedText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = String(total % 60).padStart(2, "0");
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${String(minutes).padStart(2, "0")}:${seconds}`;
}

/** A time of day in UTC as hh:mm:ss. */
export function clockText(ms: number): string {
  return `${new Date(ms).toISOString().slice(11, 19)} UTC`;
}

export const STATE_TEXT: Record<string, string> = {
  WAITING: "Waiting for NCBI",
  DONE: "Finished",
  ERROR: "Failed",
  STOPPED: "Stopped waiting",
};

/** A fixed-decimal number the engine sent: a number as Python's `f"{x:.{digits}f}"`, a non-finite one as Python writes it. */
export function numberText(value: number | string, digits: number): string {
  if (typeof value === "number") return pyFixed(value, digits);
  return { NaN: "nan", Infinity: "inf", "-Infinity": "-inf" }[value] ?? String(value);
}
