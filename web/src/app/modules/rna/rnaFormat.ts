// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the RNA module: formatting and 0-based -> 1-based conversion only.
import { displayRange, formatRange, frameLabel } from "../../format/coords";
import { formatFixed, formatInt } from "../../format/numbers";

/** `{total, first}`: a list that stays in the worker beyond its first 500 items. */
export interface Listing<T = any> {
  total: number;
  first: T[];
}

/** A long text of the result: `first` is the beginning, `preview` the terminal's 30 … 30 form (sequences). */
export interface TextListing {
  total: number;
  first: string;
  preview?: string;
}

export interface SelectedOrfInfo {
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

export interface Frame {
  frame: number;
  codon_count: number;
  protein: TextListing;
  protein_length: number;
  stop_position: number | null;
  complete: boolean;
}

/** The fields of the bridge's RNA result the views read (see modules_rna.py). */
export interface RnaData {
  rna: TextListing;
  complement: TextListing;
  reverse_complement: TextListing;
  length: number;
  base_counts: Record<string, number>;
  base_percentages: Record<string, number>;
  gc_content: number;
  au_content: number;
  content_ranges: { gc_min: number; gc_max: number; au_min: number; au_max: number; ambiguous: boolean };
  gc_skew: number;
  au_skew: number;
  gc_profile: Listing;
  complexity: number;
  complexity_profile: Listing;
  ambiguity: {
    ambiguous_count: number;
    ambiguous_counts: Record<string, number>;
    ambiguous_positions: Listing;
  };
  molecular_weight: { min: number; max: number; ambiguous: boolean };
  quality: {
    standard_count: number;
    ambiguous_count: number;
    invalid_count: number;
    ambiguous_percentage: number;
    invalid_positions: Listing;
    valid: boolean;
  };
  homopolymers: Listing;
  codon_usage: { total_codons: number; unique_codons: number; codon_counts: Record<string, number>; gc3_content: number | null };
  codon_diversity: number;
  kozak: { available: boolean; context: string | null; score: number | null; classification: string };
  shine_dalgarno: { detected: boolean; motif: string | null; distance_to_start: number | null };
  poly_a: Listing;
  poly_u: Listing;
  structure: { hairpins: Listing; hairpin_count: number; hairpin_count_with_gu: number };
  start_stop: { starts: Listing; start_count: number; stops: Listing; stop_count: number };
  feature_score: { score: number; classification: string; reasons: string[] };
  summary: {
    length: number;
    gc_content: number;
    au_content: number;
    ambiguous_count: number;
    invalid_count: number;
    start_count: number;
    stop_count: number;
    complexity: number;
  };
  translation_frames: { frames: Frame[]; best_frame: Frame | null };
  source_label: string;
  selected_orf: SelectedOrfInfo | null;
  iupac_meanings: Record<string, string>;
  dna_preview: string;
}

/** "ORF-001": the terminal's name of an ORF rank. */
export function orfName(rank: number): string {
  return `ORF-${String(rank).padStart(3, "0")}`;
}

/** The line above the tabs: what the numbers describe. */
export function sourceLine(
  data: { source_label: string; selected_orf: Pick<SelectedOrfInfo, "rank" | "frame" | "start" | "stop"> | null },
  recordLength: number,
): string {
  const orf = data.selected_orf;
  if (data.source_label === "Selected ORF" && orf) {
    const range = formatRange(displayRange(orf.start, orf.stop, recordLength));
    return `Analysed: Selected ORF (ORF ${orf.rank}, ${frameLabel(orf.frame)}, ${range})`;
  }
  return data.source_label === "Selected ORF" ? "Analysed: Selected ORF" : "Analysed: Selected DNA (whole record)";
}

/**
 * The terminal's status label; the engine's booleans decide it. `report` is the wording of the complete
 * report ("... present", "... RNA"), otherwise the overview's.
 */
export function qualityStatus(quality: { valid: boolean; ambiguous_count: number }, report: boolean): string {
  if (!quality.valid) return "INVALID";
  if (quality.ambiguous_count > 0) return report ? "VALID - IUPAC ambiguity present" : "VALID - IUPAC ambiguity";
  return report ? "VALID - Unambiguous RNA" : "VALID - Unambiguous";
}

/** A number with an explicit sign (the minus sign for negatives), as the terminal's `+.3f`. */
export function signed(x: number, digits: number): string {
  const text = formatFixed(Math.abs(x), digits);
  return `${x < 0 && Number(text.replace(/,/g, "")) !== 0 ? "−" : "+"}${text}`;
}

/**
 * A region as "38–43". The engine reports hairpins, homopolymers, poly-A/U regions and MFE hairpins 1-based
 * inclusive already, so the numbers are shown as they are (en dash, en-US grouping).
 */
export function region(start: number, end: number): string {
  return `${formatInt(start)}–${formatInt(end)}`;
}

/** Columns of the hairpin screen (the engine's positions, 1-based inclusive). */
export const HAIRPIN_COLUMNS = [
  { label: "#", cell: (_item: any, index: number) => formatInt(index + 1), align: "right" as const },
  { label: "Position", cell: (h: any) => region(h.start, h.end) },
  { label: "Stem (bp)", cell: (h: any) => formatInt(h.stem_length), align: "right" as const },
  { label: "Loop (nt)", cell: (h: any) => formatInt(h.loop_length), align: "right" as const },
  { label: "Pairing fraction", cell: (h: any) => formatFixed(h.pairing_fraction, 2), align: "right" as const },
  { label: "G-U pairs", cell: (h: any) => formatInt(h.wobble_pairs), align: "right" as const },
  { label: "Left stem", cell: (h: any) => h.left_stem, mono: true },
  { label: "Right stem", cell: (h: any) => h.right_stem, mono: true },
];

/** Columns of homopolymer and poly-A / poly-U regions. */
export const REGION_COLUMNS = [
  { label: "Base", cell: (r: any) => r.base },
  { label: "Length", cell: (r: any) => formatInt(r.length), align: "right" as const },
  { label: "Position", cell: (r: any) => region(r.start, r.end) },
];

/** Columns of the AUG start and stop codon positions (the engine's 1-based position). */
export const CODON_COLUMNS = [
  { label: "Codon", cell: (c: any) => c.codon, mono: true },
  { label: "Position", cell: (c: any) => formatInt(c.position_1_based), align: "right" as const },
];
