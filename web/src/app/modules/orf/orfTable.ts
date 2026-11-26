// SPDX-License-Identifier: AGPL-3.0-or-later
// Sorting, filtering and CSV export of the engine's ORF list. Every value comes from the engine; this file only
// orders, selects and writes them out (coordinates converted to 1-based inclusive for display and CSV).
import { displayRange, formatRange, frameLabel } from "../../format/coords";
import { formatInt } from "../../format/numbers";

/** The fields of an engine ORF that the module uses (the bridge adds `key`). */
export interface Orf {
  key: string;
  rank: number;
  strand: string;
  frame: number;
  /** 0-based first base. */
  start: number;
  /** 0-based last base (stop codon included); may exceed the length on a circular record. */
  stop: number;
  length: number;
  protein_length: number;
  start_codon: string;
  stop_codon: string;
  status: string;
  genetic_code: number;
}

export type SortKey = "rank" | "length" | "start" | "frame";
export type SortDir = "asc" | "desc";

export interface OrfFilter {
  text?: string;
  strand?: "+" | "-";
  frame?: number;
  minLength?: number;
  /** Matches the start of the engine's status ("Partial" keeps "Partial - Missing Stop"). */
  status?: "Complete" | "Partial";
}

export const CSV_HEADER =
  "rank,strand,frame,start,end,crosses_origin,length_bp,length_aa,start_codon,stop_codon,genetic_code,status";

/** The lane order of the map: +1 +2 +3 −1 −2 −3. */
const FRAME_ORDER = [1, 2, 3, -1, -2, -3];

function frameIndex(frame: number): number {
  const i = FRAME_ORDER.indexOf(frame);
  return i < 0 ? FRAME_ORDER.length : i;
}

function sortValue(orf: Orf, key: SortKey): number {
  if (key === "frame") return frameIndex(orf.frame);
  return orf[key];
}

export function sortOrfs(orfs: readonly Orf[], key: SortKey, dir: SortDir): Orf[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...orfs].sort((a, b) => sign * (sortValue(a, key) - sortValue(b, key)) || a.rank - b.rank);
}

/** The text a row shows, for the free-text filter. */
function searchText(orf: Orf, length?: number): string {
  const parts: (string | number)[] = [orf.rank, frameLabel(orf.frame), orf.frame, orf.length, orf.protein_length,
    `${orf.start_codon}/${orf.stop_codon}`, orf.status];
  if (length !== undefined) {
    const range = displayRange(orf.start, orf.stop, length);
    parts.push(range.start, range.end, formatInt(range.start), formatInt(range.end), formatRange(range));
    if (range.wraps) parts.push("crosses origin");
  } else {
    parts.push(orf.start + 1, formatInt(orf.start + 1));
  }
  return parts.join(" ").toLowerCase();
}

/** `length` (the record's length) lets the text filter match the displayed end of an ORF across the origin. */
export function filterOrfs(orfs: readonly Orf[], filter: OrfFilter, length?: number): Orf[] {
  const text = filter.text?.trim().toLowerCase() ?? "";
  return orfs.filter(
    (orf) =>
      (filter.strand === undefined || orf.strand === filter.strand) &&
      (filter.frame === undefined || orf.frame === filter.frame) &&
      (filter.minLength === undefined || orf.length >= filter.minLength) &&
      (filter.status === undefined || orf.status.startsWith(filter.status)) &&
      (text === "" || searchText(orf, length).includes(text)),
  );
}

function csvField(value: string | number | boolean): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Why a CSV must not be written: fewer ORFs could be loaded than the search found; null when complete. */
export function incompleteCsvMessage(loaded: number, total: number): string | null {
  if (loaded >= total) return null;
  return `The CSV was not written: only ${formatInt(loaded)} of ${formatInt(total)} ORFs could be loaded from the engine. Run the search again and export again.`;
}

/** CSV with the exact header, 1-based inclusive coordinates and plain integers; LF line ends. */
export function orfsToCsv(orfs: readonly Orf[], sequenceLength: number): string {
  const lines = [CSV_HEADER];
  for (const orf of orfs) {
    const range = displayRange(orf.start, orf.stop, sequenceLength);
    lines.push(
      [orf.rank, orf.strand, orf.frame, range.start, range.end, range.wraps, orf.length, orf.protein_length,
        orf.start_codon, orf.stop_codon, orf.genetic_code, orf.status].map(csvField).join(","),
    );
  }
  return lines.join("\n") + "\n";
}
