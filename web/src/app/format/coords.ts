// SPDX-License-Identifier: AGPL-3.0-or-later
// Display coordinates only: the engine reports 0-based positions with an inclusive stop; the screen and the
// CSV show 1-based inclusive positions. An ORF of a circular record may end past the last base; it wraps.
import { formatInt } from "./numbers";

export interface DisplayRange {
  /** 1-based first base. */
  start: number;
  /** 1-based last base; after the origin when `wraps`. */
  end: number;
  /** The range runs across the origin of a circular sequence. */
  wraps: boolean;
}

export function displayRange(start0: number, stop0: number, length: number): DisplayRange {
  const start = start0 + 1;
  if (stop0 >= length) return { start, end: stop0 - length + 1, wraps: true };
  return { start, end: stop0 + 1, wraps: false };
}

/** "1,626–2,486" (en dash, en-US grouping). */
export function formatRange(range: DisplayRange): string {
  return `${formatInt(range.start)}–${formatInt(range.end)}`;
}

/** "+1" … "+3", "−1" … "−3" (minus sign) for the engine's signed reading frame. */
export function frameLabel(frame: number): string {
  return `${frame < 0 ? "−" : "+"}${Math.abs(frame)}`;
}

/** "+" or "−" for the engine's strand "+" or "-". */
export function strandLabel(strand: string): string {
  return strand === "-" ? "−" : "+";
}
