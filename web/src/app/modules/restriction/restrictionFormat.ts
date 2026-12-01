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

/** What the page looks up to name the ends of a fragment: the engine's site and cut records and enzyme database. */
export interface EndLookup {
  length: number;
  database: EnzymeDatabase | null;
  /** Restriction map entries (enzyme, top_cut, overhang_sequence); empty where the run has no map. */
  sites: any[];
  /** Digest cut records (enzyme, position_1based, cut_info.overhang). */
  cuts: any[];
}

const OVERHANG_WORDS: Record<string, string> = { "5_prime": "5′ overhang", "3_prime": "3′ overhang" };

function cutEnd(event: { enzyme: string; position_1based: number }, lookup: EndLookup): string {
  const entry = [...(lookup.database?.type_ii ?? []), ...(lookup.database?.type_iis ?? [])].find((e) => e.name === event.enzyme);
  const site = lookup.sites.find((s) => s.enzyme === event.enzyme && s.top_cut === event.position_1based);
  const cut = lookup.cuts.find((c) => c.enzyme === event.enzyme && c.position_1based === event.position_1based);
  if (entry?.is_blunt || site?.overhang_type === "blunt") return `${event.enzyme}, blunt`;
  const kind = OVERHANG_WORDS[entry?.overhang_type ?? site?.overhang_type ?? ""];
  if (!kind) return `${event.enzyme}, overhang not reported`;
  const sequence = site?.overhang_sequence || cut?.cut_info?.overhang;
  return `${event.enzyme}, ${kind} ${sequence || "(sequence not reported)"}`;
}

/**
 * The left and right end of a fragment as the engine reports them: the cut events at its two boundaries (the engine's
 * `cut_events`, matched to the fragment's own start and end) joined to the engine's site data for that cut. A molecule's
 * own end is named as such; anything the engine does not report is "not reported", never derived.
 */
export function fragmentEnds(fragment: any, lookup: EndLookup): { left: string; right: string } {
  const events: { enzyme: string; position_1based: number }[] = fragment.cut_events ?? [];
  const at = (boundary0: number) => [...new Set(events.filter((e) => e.position_1based - 1 === boundary0).map((e) => cutEnd(e, lookup)))];
  const left = at(fragment.start_0based);
  const right = at(fragment.end_0based_exclusive);
  return {
    left: left.join(" / ") || (fragment.start_0based === 0 ? "Sequence start" : "not reported"),
    right: right.join(" / ") || (fragment.end_0based_exclusive === lookup.length ? "Sequence end" : "not reported"),
  };
}

/** The engine's relative abundance of a gel band. */
export function abundance(value: number | undefined): string {
  return value === undefined ? "not reported" : value.toLocaleString("en-US", { maximumFractionDigits: 3 });
}

/** Why a record cannot be a vector or an insert (restriction enzymes cut DNA), or null when it can. */
export function cloningRecordIssue(record: { alphabet: string; type_evidence: string }): string | null {
  if (record.alphabet === "RNA") return "RNA: restriction enzymes cut DNA";
  if (record.alphabet === "PROTEIN") return "Protein: restriction enzymes cut DNA";
  if (record.alphabet !== "DNA" || record.type_evidence === "INVALID" || record.type_evidence === "AMBIGUOUS") {
    return "not determined to be DNA, and restriction enzymes cut DNA";
  }
  return null;
}

/** A cloning dialog takes one Type II enzyme per field, as the terminal's enzyme prompt does. */
export function checkCloningEnzyme(raw: string, database: EnzymeDatabase): { name: string; error: string | null } {
  const name = raw.trim();
  if (name === "") return { name, error: "Please select an enzyme." };
  if (!database.type_ii.some((entry) => entry.name === name)) return { name, error: `Unknown enzyme(s): ${name}` };
  return { name, error: null };
}

/** The terminal's yes/no and pass/fail words for an engine boolean. */
export const yesNo = (value: boolean) => (value ? "YES" : "NO");
export const passFail = (value: boolean) => (value ? "PASS" : "FAIL");
