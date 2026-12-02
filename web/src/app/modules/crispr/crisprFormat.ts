// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the CRISPR views (Limited): the terminal's labels and number formats (ui/crispr_menu.py,
// `_print_candidate_table`). Nothing here computes a scientific value; every position is the engine's, 1-based.
import { formatInt } from "../../format/numbers";
import { fixedText } from "../mutation/variantFormat";

/** The banner above every CRISPR result. */
export const LIMITED_TEXT =
  "Limited: CRISPR guide design here has no CFD score and no genome-wide off-target search; the off-target search covers only this sequence. Validate guides experimentally.";

/** The terminal's sentence above its ranked table (`_print_candidate_table`). */
export const SCORE_NOTE = "Score = transparent computational prioritization heuristic.";

export const REGION_CHOICES = [
  { id: "record", label: "Whole record" },
  { id: "orf", label: "Selected ORF" },
] as const;
export type RegionChoice = (typeof REGION_CHOICES)[number]["id"];

/** The main-menu entries of the terminal that the web app does not offer, with the terminal's own names. */
export const TERMINAL_ONLY: { name: string; note: string }[] = [
  { name: "Sequence & Region", note: "a typed sequence and any region; the web designs on the selected record or its selected ORF" },
  { name: "Batch Analysis", note: "guide design for every record of a FASTA file" },
  { name: "Analyze Individual Guide", note: "inside Guide Analysis & Ranking: the report of one guide" },
  { name: "Mutation / Variant Targeting", note: "guides that overlap a typed variant" },
  { name: "Base Editing", note: "editing-window analysis for a variant" },
  { name: "Prime Editing", note: "pegRNA candidates for a variant" },
  { name: "Off-Target Analysis", note: "local search in reference sequences you supply" },
  { name: "Specificity Profile", note: "the local specificity of one guide" },
  { name: "Reports & Export", note: "full guide report, guide export, batch summary" },
  { name: "CRISPR Self-Test", note: "the engine's own checks" },
];

/** The fields of a candidate the table shows (`GuideCandidate`; positions 1-based inclusive on the forward strand). */
export interface GuideRow {
  candidate_id: string;
  guide: string;
  pam: string;
  strand: string;
  guide_start: number;
  guide_end: number;
  pam_start: number;
  pam_end: number;
  cut_site: number;
  cut_site_complementary: number;
  metrics: { gc_content: number };
  rank_score: number;
  flags: string[];
}

/** "a–b" with en-US grouping (1-based, inclusive). */
export function positionText(start: number, end: number): string {
  return `${formatInt(start)}–${formatInt(end)}`;
}

/** The forward position after which the modeled break lies ("." when the engine models none); the second strand's if it differs. */
export function cutText(row: Pick<GuideRow, "cut_site" | "cut_site_complementary">): string {
  if (!row.cut_site) return ".";
  return row.cut_site === row.cut_site_complementary
    ? formatInt(row.cut_site)
    : `${formatInt(row.cut_site)} / ${formatInt(row.cut_site_complementary)}`;
}

/** The terminal's GC column: one decimal, Python's rounding. */
export function gcText(row: GuideRow): string {
  return `${fixedText(row.metrics.gc_content, 1)}%`;
}

/** The terminal's Score column: two decimals, Python's rounding. */
export function scoreText(row: GuideRow): string {
  return fixedText(row.rank_score, 2);
}

export function flagsText(row: GuideRow): string {
  return row.flags.length > 0 ? row.flags.join(", ") : "None";
}
