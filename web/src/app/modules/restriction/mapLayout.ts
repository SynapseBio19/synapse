// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the labels of the restriction map go. The layout is collision-free by construction: every label has a box
// (text width estimated from its length; the browser's own metrics are not needed) and a label is placed only where
// its box meets no other box; a label that does not fit is left out (null) and the page says so.

export interface Box { x0: number; y0: number; x1: number; y1: number }

export interface Placed {
  text: string;
  /** Text anchor point (baseline y) and its alignment. */
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  box: Box;
  /** The lane of a linear label (0 = nearest the axis). */
  lane: number;
  /** The leader line, from the tick to the label. */
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/** The label font is monospace 12 px: about 7.2 px per character. */
export const CHAR_W = 7.2;
export const LABEL_H = 14;
const GAP = 3;

export const CIRCLE = { size: 680, c: 340, r: 150 };
export const LINEAR = { width: 800, left: 40, right: 760, axis: 140, lanes: 6 };

export const labelWidth = (text: string): number => text.length * CHAR_W + 4;

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

export function polar(angle: number, radius: number): { x: number; y: number } {
  return { x: CIRCLE.c + radius * Math.sin(angle), y: CIRCLE.c - radius * Math.cos(angle) };
}

/** The x of 1-based `position` on the linear map. */
export function linearX(position: number, length: number): number {
  return LINEAR.left + ((position - 1) / Math.max(length - 1, 1)) * (LINEAR.right - LINEAR.left);
}

/**
 * Circular map: labels stand in two columns beside the circle (right half, left half), each as high as its tick,
 * pushed down just far enough that no two boxes meet. Leader lines run from the ticks to the labels.
 */
export function circularLayout(items: { text: string; angle: number }[]): (Placed | null)[] {
  const out: (Placed | null)[] = items.map(() => null);
  const top = LABEL_H / 2 + 4;
  const bottom = CIRCLE.size - LABEL_H / 2 - 4;
  for (const right of [true, false]) {
    const side = items
      .map((item, index) => ({ item, index, tick: polar(item.angle, CIRCLE.r + 8) }))
      .filter(({ item }) => (Math.sin(item.angle) >= 0) === right)
      .sort((a, b) => a.tick.y - b.tick.y || a.index - b.index);
    let last = -Infinity;
    for (const { item, index, tick } of side) {
      const y = Math.max(tick.y, last + LABEL_H + GAP, top);
      if (y > bottom) continue;
      last = y;
      const width = labelWidth(item.text);
      const x = right ? CIRCLE.c + CIRCLE.r + 55 : CIRCLE.c - CIRCLE.r - 55;
      out[index] = {
        text: item.text, x, y: y + 4, anchor: right ? "start" : "end", lane: 0,
        box: { x0: right ? x : x - width, y0: y - LABEL_H / 2, x1: right ? x + width : x, y1: y + LABEL_H / 2 },
        from: tick, to: { x: right ? x - 3 : x + 3, y },
      };
    }
  }
  return out;
}

/** Linear map: labels above the axis in the first lane where their box meets no other; none when every lane is taken. */
export function linearLayout(items: { text: string; x: number }[]): (Placed | null)[] {
  const out: (Placed | null)[] = items.map(() => null);
  const placed: Box[] = [];
  const order = items.map((item, index) => ({ item, index })).sort((a, b) => a.item.x - b.item.x || a.index - b.index);
  for (const { item, index } of order) {
    const width = labelWidth(item.text);
    const x0 = Math.min(Math.max(item.x - width / 2, 2), LINEAR.width - 2 - width);
    for (let lane = 0; lane < LINEAR.lanes; lane++) {
      const y = LINEAR.axis - 24 - lane * (LABEL_H + GAP);
      const box = { x0: x0 - 1, y0: y - LABEL_H / 2, x1: x0 + width + 1, y1: y + LABEL_H / 2 };
      if (placed.some((other) => boxesIntersect(box, other))) continue;
      placed.push(box);
      out[index] = {
        text: item.text, x: x0 + width / 2, y: y + 4, anchor: "middle", lane, box,
        from: { x: item.x, y: LINEAR.axis - 8 }, to: { x: item.x, y: y + LABEL_H / 2 },
      };
      break;
    }
  }
  return out;
}
