// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the Mutation module: the terminal's number formats.
// Nothing here computes a scientific value.
import { formatFixed, formatInt } from "../../format/numbers";
import type { RecordInfo } from "../../state/session.svelte";

/** `{total, first}`: a list or text that stays in the worker beyond its first items. */
export interface Listing<T = any> {
  total: number;
  first: T;
}

export interface MutationItem {
  mutation_id: number;
  mutation_type: string;
  /** 1-based on the reference; an insertion has `end_position = position - 1`. */
  position: number;
  end_position: number;
  reference: string;
  alternative: string;
  notation: string;
  effect: string | null;
  /** The engine's HGVS DNA text ("c." + syntax), added by the bridge from `mutation_hgvs_c`. */
  hgvs_c: string;
  /** The engine's HGVS protein text in parentheses, e.g. "p.(R12C)"; null when the mutation has no effect. */
  hgvs_p: string | null;
  [field: string]: unknown;
}

export interface MutationStatistics {
  total_mutations: number;
  snps: number;
  insertions: number;
  deletions: number;
  transitions: number;
  transversions: number;
  /** The engine's JSON: a number, "Infinity" (or "NaN"), or null when there is no transversion and no transition. */
  transition_transversion_ratio: number | string | null;
  net_length_change: number;
  mutation_density_per_kb: number;
  synonymous: number;
  missense: number;
  nonsense: number;
  frameshifts: number;
  in_frame_indels: number;
  [field: string]: unknown;
}

export interface RecordRef {
  index: number;
  identifier: string;
  length: number;
  sha256: string;
}

/** The comparison (`run_mutation`), also the `comparison` of the coding result. */
export interface MutationData {
  reference_name: string;
  variant_name: string;
  reference_length: number;
  variant_length: number;
  mutations: Listing<MutationItem[]>;
  statistics: MutationStatistics;
  aligned_reference: Listing<string>;
  aligned_variant: Listing<string>;
  identity_percent: number;
  sequence_similarity_percent: number;
  notes: string[];
  /** The engine's HGVS allele text of all mutations (`hgvs_c_allele`); null without mutations. */
  hgvs_allele: string | null;
  reference_record: RecordRef;
  variant_record: RecordRef;
}

export interface CodingData {
  comparison: Omit<MutationData, "reference_record" | "variant_record">;
  coding: {
    reference_protein: string;
    alternative_protein: string;
    reference_coding_length: number;
    alternative_coding_length: number;
    protein_length_change: number;
    affected_codons: number[];
    synonymous_count: number;
    missense_count: number;
    nonsense_count: number;
    start_loss_count: number;
    stop_loss_count: number;
    frameshift: boolean;
    frameshift_position: number | null;
    premature_stop_position: number | null;
    notes: string[];
  };
  cds_source: string | null;
  frame_warnings: string[];
  reference_record: RecordRef;
  variant_record: RecordRef;
}

/** The terminal's Ti/Tv ratio: "inf", "N/A" or 3 decimals. */
export function ratioText(ratio: number | string | null): string {
  if (ratio === null) return "N/A";
  if (ratio === "Infinity" || ratio === Infinity) return "inf";
  if (ratio === "NaN") return "nan";
  return typeof ratio === "number" ? ratio.toFixed(3) : String(ratio);
}

/** The terminal's `{n:+d} bp`. */
export function signedBp(n: number): string {
  return `${n < 0 ? "-" : "+"}${formatInt(Math.abs(n))} bp`;
}

/** The terminal's `{x:.2f}/kb`. */
export function perKb(x: number): string {
  return `${formatFixed(x, 2)}/kb`;
}

/** The terminal's `{x:.2f}%`. */
export function percentText(x: number): string {
  return `${formatFixed(x, 2)}%`;
}

/** The reason a record cannot be compared (the engine would refuse it), or null. An undetermined type is the engine's to say. */
export function mutationRecordIssue(record: RecordInfo): string | null {
  if (record.type_evidence === "INVALID") return "Invalid: it contains symbols of no sequence alphabet";
  if (record.type_evidence !== "AMBIGUOUS" && record.alphabet === "PROTEIN") return "Protein: the comparison needs DNA or RNA";
  return null;
}
