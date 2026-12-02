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

/**
 * `x` with `digits` decimals exactly as Python's `f"{x:.{digits}f}"` writes it: the exact binary value of the double is
 * rounded, half to even on an exact tie (30.125 -> "30.12", 0.015625 -> "0.01562"); no grouping. NaN and the infinities
 * read "nan", "inf" and "-inf"; a negative value keeps its sign even when it rounds to zero ("-0.00").
 */
export function pyFixed(x: number, digits: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x < 0 ? "-inf" : "inf";
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const negative = bits >> 63n === 1n;
  const exponentBits = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & 0xfffffffffffffn;
  // |x| = mantissa * 2^exponent exactly.
  const mantissa = exponentBits === 0 ? fraction : fraction | (1n << 52n);
  const exponent = (exponentBits === 0 ? 1 : exponentBits) - 1075;
  const scale = 10n ** BigInt(digits);
  let scaled: bigint;
  if (exponent >= 0) {
    scaled = (mantissa << BigInt(exponent)) * scale;
  } else {
    const numerator = mantissa * scale;
    const denominator = 1n << BigInt(-exponent);
    scaled = numerator / denominator;
    const twice = (numerator % denominator) * 2n;
    if (twice > denominator || (twice === denominator && scaled % 2n === 1n)) scaled += 1n;
  }
  const text = scaled.toString().padStart(digits + 1, "0");
  const body = digits === 0 ? text : `${text.slice(0, -digits)}.${text.slice(-digits)}`;
  return negative ? `-${body}` : body;
}
