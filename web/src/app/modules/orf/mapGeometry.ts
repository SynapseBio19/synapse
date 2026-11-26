// SPDX-License-Identifier: AGPL-3.0-or-later
// Pixel geometry and labels shared by the ORF maps; no scientific value is computed here.
import { displayRange, formatRange, frameLabel } from "../../format/coords";
import { formatInt } from "../../format/numbers";
import type { Orf } from "./orfTable";

/** The screen reader name of an ORF in a map: "ORF <rank>, <strand><frame>, <start>–<end>, <bp> bp". */
export function orfAriaLabel(orf: Orf, length: number): string {
  return `ORF ${orf.rank}, ${frameLabel(orf.frame)}, ${formatRange(displayRange(orf.start, orf.stop, length))}, ${formatInt(orf.length)} bp`;
}

/** The smallest step of 1, 2 or 5 × 10^k that gives at most `maxTicks` ticks over `length`. */
export function niceStep(length: number, maxTicks = 6): number {
  for (let power = 1; ; power *= 10) {
    for (const m of [1, 2, 5]) if (length / (m * power) <= maxTicks) return m * power;
  }
}

/**
 * The 0-based half-open base intervals an ORF covers on a sequence of `length`: one interval, or two when it
 * runs across the origin of a circular sequence.
 */
export function segments(orf: Orf, length: number): [number, number][] {
  const end = orf.stop + 1;
  if (end <= length) return [[orf.start, end]];
  return [[orf.start, length], [0, end - length]];
}

/** Selects on Enter or Space, like a button. */
export function activateKey(event: KeyboardEvent, action: () => void): void {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    action();
  }
}
