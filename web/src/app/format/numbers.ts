// SPDX-License-Identifier: AGPL-3.0-or-later
// Display formatting only: the web layer never computes a scientific value.
const LOCALE = "en-US";

export function formatInt(n: number): string {
  return n.toLocaleString(LOCALE, { maximumFractionDigits: 0 });
}

export function formatBp(n: number): string {
  return `${formatInt(n)} bp`;
}

/** A number with a fixed count of decimals and en-US grouping. */
export function formatFixed(x: number, digits = 2): string {
  return x.toLocaleString(LOCALE, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** `x` is already a percentage (50.63 means 50.63 %). */
export function formatPercent(x: number, digits = 2): string {
  return `${formatFixed(x, digits)} %`;
}
