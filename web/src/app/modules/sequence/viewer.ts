// SPDX-License-Identifier: AGPL-3.0-or-later
// Layout and display helpers of the sequence viewer. Pure functions: no scientific value is computed here; the
// engine's hits and windows are laid out, converted to 1-based numbers and formatted.
import { formatInt } from "../../format/numbers";

export interface LineLayout {
  lineWidth: number;
  group: number;
  lineCount: number;
  totalLength: number;
}

export function lineLayout(totalLength: number, lineWidth = 60, group = 10): LineLayout {
  return { lineWidth, group, lineCount: Math.ceil(totalLength / lineWidth), totalLength };
}

/** The bases of line `line` (0-based): its first base (0-based) and how many it has. */
export function lineRange(layout: LineLayout, line: number): { start0: number; length: number } {
  const start0 = line * layout.lineWidth;
  return { start0, length: Math.max(0, Math.min(layout.lineWidth, layout.totalLength - start0)) };
}

/** The ruler number of a line: its first base, 1-based, with en-US grouping. */
export function lineLabel(layout: LineLayout, line: number): string {
  return formatInt(line * layout.lineWidth + 1);
}

export function lineIndexOf(layout: LineLayout, position0: number): number {
  return Math.floor(position0 / layout.lineWidth);
}

/** Bases per fetched window: whole lines of 60, never above the bridge's 20,000-base limit. */
export const WINDOW_BASES = 333 * 60;
/** Copy and FASTA download are limited to this many selected bases. */
export const MAX_COPY_BASES = 1_000_000;

export function windowOfLine(line: number, lineWidth: number): number {
  return Math.floor((line * lineWidth) / WINDOW_BASES);
}

/** The lines in view and `overscan` more on each side; `last` is inclusive and below `first` when there are none. */
export function visibleLines(
  scrollTop: number, lineHeight: number, viewportHeight: number, overscan: number, lineCount = Infinity,
): { first: number; last: number } {
  if (lineCount <= 0) return { first: 0, last: -1 };
  const first = Math.max(0, Math.floor(scrollTop / lineHeight) - overscan);
  const last = Math.min(lineCount - 1, Math.ceil((scrollTop + viewportHeight) / lineHeight) - 1 + overscan);
  return { first: Math.min(first, lineCount - 1), last };
}

export interface BaseRange {
  start0: number;
  end0Inclusive: number;
}

export function selectionToRange(anchor0: number, focus0: number): BaseRange {
  return { start0: Math.min(anchor0, focus0), end0Inclusive: Math.max(anchor0, focus0) };
}

/** "1,201–1,260" for 0-based `start0` and `end0` (inclusive). */
export function rangeLabel(start0: number, end0: number): string {
  return `${formatInt(start0 + 1)}–${formatInt(end0 + 1)}`;
}

/** FASTA text: header `>{identifier} {start}-{end}` (1-based) and the sequence in lines of `width`. */
export function fastaText(identifier: string, start0: number, end0: number, sequence: string, width = 60): string {
  const lines = [`>${identifier} ${start0 + 1}-${end0 + 1}`];
  for (let i = 0; i < sequence.length; i += width) lines.push(sequence.slice(i, i + width));
  return lines.join("\n") + "\n";
}

/** "2 hits", or "100 of 5,372 hits shown" when only a part is listed. */
export function hitCountText(shown: number, total: number): string {
  const noun = total === 1 ? "hit" : "hits";
  return shown >= total ? `${formatInt(total)} ${noun}` : `${formatInt(shown)} of ${formatInt(total)} hits shown`;
}

export interface HitPosition {
  start_0based: number;
  end_0based_inclusive: number;
  strand: string;
}

/** A motif hit as the engine reports it (0-based positions and the 1-based ones to show). */
export interface MotifHit extends HitPosition {
  start_1_based: number;
  end_1_based: number;
  matched: string;
}

/** True when 0-based `position0` lies in the hit (a hit across the origin has its end before its start). */
export function hitCovers(hit: HitPosition, position0: number, total: number): boolean {
  if (hit.end_0based_inclusive >= hit.start_0based) {
    return position0 >= hit.start_0based && position0 <= hit.end_0based_inclusive;
  }
  return (position0 >= hit.start_0based && position0 < total) || position0 <= hit.end_0based_inclusive;
}

/**
 * Which bases of one line lie in a hit of each strand. A hit across the origin of a circular record (end before
 * start) covers its start to the last base and the first base to its end.
 */
export function markLine(
  hits: HitPosition[], start0: number, length: number, total: number,
): { plus: boolean[]; minus: boolean[] } {
  const plus: boolean[] = new Array(length).fill(false);
  const minus: boolean[] = new Array(length).fill(false);
  const end = start0 + length - 1;
  const paint = (target: boolean[], from: number, to: number) => {
    for (let p = Math.max(from, start0); p <= Math.min(to, end); p++) target[p - start0] = true;
  };
  for (const hit of hits) {
    const target = hit.strand === "-" ? minus : plus;
    if (hit.end_0based_inclusive >= hit.start_0based) paint(target, hit.start_0based, hit.end_0based_inclusive);
    else {
      paint(target, hit.start_0based, total - 1);
      paint(target, 0, hit.end_0based_inclusive);
    }
  }
  return { plus, minus };
}

/** A least-recently-used cache; `get` and `set` make an entry the newest. */
export class LruCache<K, V> {
  private map = new Map<K, V>();
  constructor(private capacity = 50) {}

  get size(): number {
    return this.map.size;
  }

  has(key: K): boolean {
    return this.map.has(key);
  }

  get(key: K): V | undefined {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key) as V;
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: K, value: V): void {
    this.map.delete(key);
    this.map.set(key, value);
    while (this.map.size > this.capacity) this.map.delete(this.map.keys().next().value as K);
  }
}
