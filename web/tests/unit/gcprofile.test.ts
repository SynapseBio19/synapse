// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "@testing-library/svelte";
afterEach(cleanup);
import GcProfile from "../../src/app/modules/overview/GcProfile.svelte";

const base = { title: "GC profile", total: 5, shown: 5, length: 500, window: 100, yLabel: "GC content (%)", digits: 1, unit: "%" };

describe("GcProfile with unresolved windows", () => {
  it("breaks the line at null points and never draws them as zero", () => {
    const points: [number, number | null][] = [[1, 50], [2, 52], [3, null], [4, 51], [5, 53]];
    const { container } = render(GcProfile, {
      ...base, points,
      statistics: { count: 4, minimum: 50, maximum: 53, average: 51.5, minimum_position: { start: 1, end: 100 }, maximum_position: { start: 5, end: 104 } },
    });
    const d = container.querySelector("path.line")!.getAttribute("d")!;
    expect(d.match(/M/g)).toHaveLength(2);
    // The y axis is scaled from the resolved values only (about 50 to 53), so no tick reads 0.
    const ticks = [...container.querySelectorAll("text.tick")].map((t) => t.textContent);
    expect(ticks).not.toContain("0.0");
  });

  it("renders without throwing when every window is unresolved", () => {
    const points: [number, number | null][] = [[1, null], [2, null]];
    const { container, queryByText } = render(GcProfile, {
      ...base, points,
      statistics: { count: 0, minimum: null, maximum: null, average: null, minimum_position: null, maximum_position: null },
    });
    expect(container.querySelector("path.line")).toBeNull();
    expect(queryByText(/Minimum/)).toBeNull();
    expect(container.textContent).toContain("No windows could be resolved");
  });
});

describe("GcProfile isolated windows", () => {
  it("draws a resolved window between two unresolved ones as a marker", () => {
    const points: [number, number | null][] = [[1, null], [2, 55], [3, null], [4, 50], [5, 52], [6, null]];
    const { container } = render(GcProfile, { ...base, points });
    expect(container.querySelectorAll("circle.dot")).toHaveLength(1);
    expect(container.querySelector("path.line")!.getAttribute("d")).toMatch(/^M[\d.,]+L[\d.,]+$/);
  });
});
