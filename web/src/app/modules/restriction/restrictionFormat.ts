// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the restriction views: the typed enzyme list as the terminal reads it, the (n/m) notation of
// Type IIS cuts, label lanes and angles for the map, and the rows of the gel. None of them computes a scientific
// value: every number shown comes from the engine's result.
import { formatInt } from "../../format/numbers";

export interface EnzymeEntry {
  name: string;
  recognition_sequence: string;
  cut_top: number;
  cut_bottom: number;
  overhang_type: string;
  overhang_length: number;
  is_blunt: boolean;
  methylation_note: string | null;
  /** Type IIS only: the engine's cut offsets counted from the end of the recognition site (the terminal's "(n/m)"). */
  cut_offsets?: number[];
}

/** The bridge's `enzymes()`: the engine's enzyme database. */
export interface EnzymeDatabase {
  type_ii: EnzymeEntry[];
  type_iis: EnzymeEntry[];
  database_version?: string;
  type_iis_database_version?: string;
}

/** What the page shows of a list that can outgrow the result: the first items and the total. */
export interface Listed<T> {
  total: number;
  first: T[];
}

export const TYPE_IIS_HINT = "Type IIS enzymes cut outside their recognition site, so the overhang can be chosen freely.";
export const TYPE_IIS_NOTE =
  "Positions are 1-based; a cut lies after the base given. The overhang is the top-strand sequence between the two cuts.";

/** The terminal's reading of "Enzymes": names split at commas, trimmed, empty items dropped, repeats removed. */
export function parseEnzymeList(raw: string): string[] {
  return [...new Set(raw.split(",").map((name) => name.trim()).filter((name) => name !== ""))];
}

/**
 * Checks a typed list as `_synapse_ui_select_enzymes` does: ALL (where allowed) is every Type II enzyme; a name that
 * is not in the allowed lists is unknown; at least one enzyme is needed. Type IIS names are allowed in the digest only.
 */
export function checkEnzymes(
  raw: string, database: EnzymeDatabase, allowed: { typeIIS: boolean; all: boolean },
): { names: string[]; error: string | null } {
  const typeII = database.type_ii.map((e) => e.name);
  if (allowed.all && raw.trim().toUpperCase() === "ALL") return { names: typeII, error: null };
  const names = parseEnzymeList(raw);
  const known = new Set([...typeII, ...(allowed.typeIIS ? database.type_iis.map((e) => e.name) : [])]);
  const unknown = names.filter((name) => !known.has(name));
  if (unknown.length > 0) return { names, error: `Unknown enzyme(s): ${unknown.join(", ")}` };
  if (names.length < 1) return { names, error: "Please select at least 1 enzyme(s)." };
  return { names, error: null };
}

/** The terminal's Type IIS notation after the recognition site, from the engine's cut offsets. */
export function cutNotation(offsets: number[]): string {
  return `(${offsets[0]}/${offsets[1]})`;
}

/** The interpretation sentence of the terminal, chosen from the engine's cut count and topology. */
export function interpretation(cutCount: number, topology: string): string {
  if (cutCount === 0) return "No selected restriction enzyme cuts the sequence.";
  return topology === "circular"
    ? "Circular DNA: the number of fragments equals the number of distinct physical cut boundaries."
    : "Linear DNA: n distinct internal cut boundaries produce n + 1 fragments.";
}

export function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Label lanes for sites at `positions` (1-based) on a molecule of `length`: a site's label goes in the first lane
 * whose previous label is at least `minGap` (a fraction of the length) away, else it gets no label (null). The result
 * follows the order of the input.
 */
export function layoutLabels(positions: number[], length: number, minGap: number, lanes: number): (number | null)[] {
  const order = positions.map((position, index) => ({ position, index })).sort((a, b) => a.position - b.position);
  const last: number[] = Array(lanes).fill(-Infinity);
  const result: (number | null)[] = Array(positions.length).fill(null);
  for (const { position, index } of order) {
    const lane = last.findIndex((at) => position - at >= minGap * length);
    if (lane >= 0) {
      last[lane] = position;
      result[index] = lane;
    }
  }
  return result;
}

/** The angle of 1-based `position` on a circular map: base 1 at the top, clockwise. */
export function siteAngle(position: number, length: number): number {
  return (2 * Math.PI * (position - 1)) / length;
}

/**
 * The vertical rows of the bands of one gel lane, from `top` to `top + span`: the largest fragment nearest the well,
 * sizes on a log scale. This is where the page draws a band; the sizes are the engine's.
 */
export function gelRows(bands: { size: number }[], top: number, span: number): number[] {
  if (bands.length === 0) return [];
  const logs = bands.map((band) => Math.log10(band.size));
  const high = Math.max(...logs);
  const low = Math.min(...logs);
  if (high === low) return logs.map(() => top + span / 2);
  return logs.map((log) => top + ((high - log) / (high - low)) * span);
}

/** A 1-based position or length as the page shows it. */
export const num = formatInt;
