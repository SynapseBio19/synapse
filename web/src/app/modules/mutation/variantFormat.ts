// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the Variant views: the terminal's labels and number formats (ui/variant_analysis_menu.py).
// Nothing here computes a scientific value.
import { formatInt, pyFixed } from "../../format/numbers";
import type { Row } from "../protein/proteinFormat";
import { ratioText } from "./mutationFormat";

export type { Listing } from "./mutationFormat";

/** `calculate_variant_statistics` (the engine's JSON: an absent value is null, infinity the text "Infinity"). */
export interface VariantStatistics {
  total_variants: number;
  unique_variants: number;
  snvs: number;
  mnvs: number;
  insertions: number;
  deletions: number;
  indels: number;
  complex: number;
  symbolic: number;
  unknown: number;
  passed_filters: number;
  failed_filters: number;
  unfiltered: number;
  missing_quality: number;
  mean_quality: number | null;
  median_quality: number | null;
  min_quality: number | null;
  max_quality: number | null;
  mean_allele_frequency: number | null;
  median_allele_frequency: number | null;
  rare_variants: number;
  genes_affected: number;
  chromosomes_affected: number;
  consequence_counts: Record<string, number>;
  transition_count: number;
  transversion_count: number;
  transition_transversion_ratio: number | string | null;
}

/** A variant of a list: the engine's fields and `text`, the terminal's one line (`format_variant`). */
export interface VariantItem {
  chromosome: string;
  /** 1-based on its contig (VCF). */
  position: number;
  end_position: number;
  reference: string;
  alternative: string;
  quality: number | null;
  filter_status: string;
  variant_type: string;
  gene: string | null;
  consequence: string | null;
  protein_change: string | null;
  text: string;
  /** Filter failures only: why the variant failed. */
  reasons?: string[];
  [field: string]: unknown;
}

export interface SampleSummary {
  sample: string;
  called_variants: number;
  heterozygous_calls: number;
  homozygous_alt_calls: number;
  missing_calls: number;
  allele_count: number;
  [field: string]: unknown;
}

export interface CohortData {
  sample_count: number;
  shared_variant_count: number;
  private_variant_count: number;
  variant_prevalence: { total: number; first: [string, number][] };
  sample_summaries: { total: number; first: SampleSummary[] };
  [field: string]: unknown;
}

/** The terminal prints a missing value as ".". */
export function dotOr(x: number | null, digits: number): string {
  return x === null ? "." : fixedText(x, digits);
}

/** `pyFixed` with en-US grouping of the integer part (the screen's number style). */
export function fixedText(x: number, digits: number): string {
  const text = pyFixed(x, digits);
  if (!Number.isFinite(x)) return text;
  const [whole, fraction] = text.replace("-", "").split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${text.startsWith("-") ? "-" : ""}${grouped}${fraction === undefined ? "" : `.${fraction}`}`;
}

/** The Ti/Tv ratio of the terminal's statistics choice (`run_variant_analysis_ui`): "inf", "." (none) or 3 decimals. */
export function tiTvStatisticsText(ratio: number | string | null): string {
  return ratio === null ? "." : ratioText(ratio);
}

/** The Ti/Tv ratio of the engine's report (`build_variant_report`): "inf", "N/A" (none) or 3 decimals. */
export function tiTvReportText(ratio: number | string | null): string {
  return ratioText(ratio);
}

/** The terminal's 17 statistics fields (choice 5), in its order and formats. */
export function statisticsRows(s: VariantStatistics): Row[] {
  return [
    ["Total", formatInt(s.total_variants)],
    ["Unique", formatInt(s.unique_variants)],
    ["SNVs", formatInt(s.snvs)],
    ["MNVs", formatInt(s.mnvs)],
    ["Insertions", formatInt(s.insertions)],
    ["Deletions", formatInt(s.deletions)],
    ["Indels", formatInt(s.indels)],
    ["Missing QUAL", formatInt(s.missing_quality)],
    ["Mean QUAL", dotOr(s.mean_quality, 2)],
    ["Mean AF", dotOr(s.mean_allele_frequency, 5)],
    ["Median AF", dotOr(s.median_allele_frequency, 5)],
    ["Rare variants", formatInt(s.rare_variants)],
    ["Genes affected", formatInt(s.genes_affected)],
    ["Chromosomes", formatInt(s.chromosomes_affected)],
    ["Transitions", formatInt(s.transition_count)],
    ["Transversions", formatInt(s.transversion_count)],
    ["Ti/Tv ratio", tiTvStatisticsText(s.transition_transversion_ratio)],
  ];
}

/** The terminal's Jaccard similarity: 4 decimals. */
export function jaccardText(x: number): string {
  return fixedText(x, 4);
}

/** The terminal's "REF check against the loaded sequence" line. */
export function referenceCheckText(check: { checked: number; mismatched: number; not_checked: number }): string {
  return `REF check against the loaded sequence: ${formatInt(check.checked)} checked, ${formatInt(check.mismatched)} mismatch(es), ${formatInt(check.not_checked)} not checked.`;
}

/** The terminal's line after a normalization. */
export function normalizedText(total: number, withReference: number, withoutReference: number): string {
  return `Normalized ${formatInt(total)} variant(s): ${formatInt(withReference)} with a reference sequence (REF checked, left-aligned unless flagged), ${formatInt(withoutReference)} without one (common bases trimmed only).`;
}

/** The terminal's per-sample cohort line. */
export function sampleLine(s: SampleSummary): string {
  return `${s.sample}: called=${s.called_variants}, het=${s.heterozygous_calls}, hom_alt=${s.homozygous_alt_calls}, missing=${s.missing_calls}, alt_alleles=${s.allele_count}`;
}
