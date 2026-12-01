// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the primer views: the typed target as the terminal asks it, positions from the engine's 0-based
// data, the terminal's labels. None of them computes a scientific value: every number shown comes from the engine.
import { formatFixed } from "../../format/numbers";
import type { PrimerSite } from "../../state/session.svelte";

export const TARGET_FORMAT = "Enter the target as start–end, for example 396–447 (1-based, inclusive).";

/** The guide's sentences (docs/USER_GUIDE.md, step 6) shown beside the screens and the Tm. */
export const SCREENS_NOTE = "Hairpin and dimer checks are screens (length of the longest complementary stretch), not free energies.";
export const TM_NOTE = "A predicted Tm is not an annealing temperature: determine that with a gradient PCR.";

/**
 * The target region as typed: 1-based, inclusive "start–end". An empty field is the complete sequence; an open start
 * or end (a dash with one number) takes the engine's default (1 or the length). The range check itself is the engine's.
 */
export function parseTarget(text: string): { start: number | null; end: number | null } | { error: string } {
  const raw = text.trim().replace(/,/g, "");
  if (raw === "") return { start: null, end: null };
  const match = /^(\d+)?\s*(?:[-–—]|to)\s*(\d+)?$/i.exec(raw);
  if (!match) return { error: TARGET_FORMAT };
  return { start: match[1] === undefined ? null : Number(match[1]), end: match[2] === undefined ? null : Number(match[2]) };
}

/** The viewer's 0-based, end-inclusive range as the 1-based "start–end" the field holds. */
export function targetText(start0: number, end0Inclusive: number): string {
  return `${start0 + 1}–${end0Inclusive + 1}`;
}

/** An engine region (0-based start, exclusive end) as 1-based "a–b". */
export function regionText(region: readonly [number, number]): string {
  return `${region[0] + 1}–${region[1]}`;
}

export function ampliconText(pair: { amplicon_start: number; amplicon_end: number }): string {
  return `${pair.amplicon_start + 1}–${pair.amplicon_end}`;
}

/** The terminal's site line: "Position a-b SEQ (cut after n)" (`top_cut` is the engine's boundary, shown as it is). */
export function siteLine(site: Pick<PrimerSite, "site_start" | "site_end" | "site_sequence" | "top_cut">): string {
  return `Position ${site.site_start + 1}–${site.site_end} ${site.site_sequence} (cut after ${site.top_cut})`;
}

/** Temperatures have two decimals, as the terminal prints them. */
export function tmText(value: number): string {
  return formatFixed(value, 2);
}

/** The terminal's three words for the specificity screening, from the engine's flag and hit list. */
export function specificityLabel(
  advanced: { specificity_screened: boolean }, pair: { specificity_hits: unknown[] },
): string {
  if (!advanced.specificity_screened) return "NOT SCREENED";
  if (pair.specificity_hits.length > 0) return `${pair.specificity_hits.length} HIT(S)`;
  return "SCREENED — NO SIGNIFICANT HITS";
}

export interface ConditionsForm {
  sodium: string;
  magnesium: string;
  dntp: string;
  primerNM: string;
}

const FIELDS: { key: keyof ConditionsForm; name: string; label: string }[] = [
  { key: "sodium", name: "sodium_mM", label: "Na+ / salt" },
  { key: "magnesium", name: "magnesium_mM", label: "Mg2+" },
  { key: "dntp", name: "dntp_mM", label: "dNTPs" },
  { key: "primerNM", name: "primer_nM", label: "Primer concentration" },
];

/**
 * The settings the bridge takes from the conditions form: with a Tm model the design settings (`tm_method` and the
 * thermodynamics), without one (a single primer) the thermodynamics alone. An empty field keeps the engine's default
 * (it is left out); a value that is not a number is named. The engine validates the numbers.
 */
export function conditionsConfig(
  form: ConditionsForm, tmMethod: string | null,
): { config: Record<string, unknown> } | { error: string } {
  const thermodynamics: Record<string, number> = {};
  for (const { key, name, label } of FIELDS) {
    const raw = form[key].trim();
    if (raw === "") continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) return { error: `${label} must be a number.` };
    thermodynamics[name] = value;
  }
  return { config: tmMethod === null ? thermodynamics : { tm_method: tmMethod, thermodynamics } };
}
