// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import SelectedOrfBar from "../../src/app/components/SelectedOrfBar.svelte";
import OrfMapCircular from "../../src/app/modules/orf/OrfMapCircular.svelte";
import OrfMapLinear from "../../src/app/modules/orf/OrfMapLinear.svelte";
import OrfTable from "../../src/app/modules/orf/OrfTable.svelte";
import type { Orf } from "../../src/app/modules/orf/orfTable";

afterEach(cleanup);

function orf(over: Partial<Orf>): Orf {
  return {
    key: "", rank: 1, strand: "+", frame: 1, start: 0, stop: 74, length: 75, protein_length: 24,
    start_codon: "ATG", stop_codon: "TAA", status: "Complete", genetic_code: 11, ...over,
  };
}
const ORFS: Orf[] = [
  orf({ key: "--3:1625-2485", rank: 1, strand: "-", frame: -3, start: 1625, stop: 2485, length: 861, protein_length: 286 }),
  orf({ key: "+3:185-541", rank: 2, strand: "+", frame: 3, start: 185, stop: 541, length: 357, protein_length: 118 }),
  orf({ key: "+1:2640-2720", rank: 16, strand: "+", frame: 1, start: 2640, stop: 2720, length: 81, protein_length: 26 }),
];

describe("OrfMapLinear", () => {
  it("draws six labelled lanes and a 1-based ruler", () => {
    const { container } = render(OrfMapLinear, { orfs: ORFS, length: 2686, circular: true, name: "pUC19", selectedKey: null, onSelect: () => {} });
    const lanes = [...container.querySelectorAll("text.lane")].map((t) => t.textContent);
    expect(lanes).toEqual(["+1", "+2", "+3", "−1", "−2", "−3"]);
    const ticks = [...container.querySelectorAll("text.tick")].map((t) => t.textContent);
    expect(ticks).toEqual(["1", "500", "1,000", "1,500", "2,000", "2,500"]);
    expect(container.querySelector("svg")?.getAttribute("aria-label")).toBe("ORF map of pUC19 in six reading frames");
  });

  it("makes every ORF a focusable element with the exact aria-label; an ORF across the origin has two segments", () => {
    const { container } = render(OrfMapLinear, { orfs: ORFS, length: 2686, circular: true, name: "pUC19", selectedKey: null, onSelect: () => {} });
    const items = [...container.querySelectorAll('[role="button"]')];
    expect(items.map((i) => i.getAttribute("aria-label"))).toEqual([
      "ORF 1, −3, 1,626–2,486, 861 bp",
      "ORF 2, +3, 186–542, 357 bp",
      "ORF 16, +1, 2,641–35, 81 bp",
    ]);
    for (const item of items) expect(item.getAttribute("tabindex")).toBe("0");
    expect(items[0].querySelectorAll("rect")).toHaveLength(1);
    expect(items[2].querySelectorAll("rect")).toHaveLength(2);
  });

  it("selects by click and by Enter or Space, and marks the selected ORF", async () => {
    const onSelect = vi.fn();
    const { container } = render(OrfMapLinear, { orfs: ORFS, length: 2686, circular: true, name: "pUC19", selectedKey: "+3:185-541", onSelect });
    const items = [...container.querySelectorAll('[role="button"]')];
    expect(items[1].getAttribute("aria-pressed")).toBe("true");
    expect(items[1].classList.contains("selected")).toBe(true);
    expect(items[0].getAttribute("aria-pressed")).toBe("false");
    await fireEvent.click(items[0]);
    await fireEvent.keyDown(items[2], { key: "Enter" });
    await fireEvent.keyDown(items[2], { key: " " });
    await fireEvent.keyDown(items[2], { key: "a" });
    expect(onSelect.mock.calls).toEqual([["--3:1625-2485"], ["+1:2640-2720"], ["+1:2640-2720"]]);
  });
});

describe("OrfMapCircular", () => {
  it("draws one arc per ORF on the strand rings, the origin and ticks every 500 bp", () => {
    const { container } = render(OrfMapCircular, { orfs: ORFS, length: 2686, name: "pUC19", selectedKey: null, onSelect: () => {} });
    const items = [...container.querySelectorAll('[role="button"]')];
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item.tagName.toLowerCase()).toBe("path");
      // One arc: a single move and a single arc command.
      const d = item.getAttribute("d") ?? "";
      expect(d.match(/M/g)).toHaveLength(1);
      expect(d.match(/A/g)).toHaveLength(1);
    }
    expect(items[2].getAttribute("aria-label")).toBe("ORF 16, +1, 2,641–35, 81 bp");
    const ticks = [...container.querySelectorAll("text.tick")].map((t) => t.textContent);
    expect(ticks).toEqual(["500", "1,000", "1,500", "2,000", "2,500"]);
    expect(container.querySelector("text.origin")?.textContent).toContain("origin");
    const rings = [...container.querySelectorAll("text.ring")].map((t) => t.textContent);
    expect(rings).toEqual(["+ strand", "− strand"]);
  });
});

describe("SelectedOrfBar", () => {
  const selected = {
    key: "--3:1625-2485", rank: 1, strand: "-", frame: -3, start: 1625, stop: 2485, length: 861,
    protein_length: 286, genetic_code: 11, status: "Complete",
  };
  it("shows the exact selection text with 1-based coordinates", () => {
    const { getByTestId } = render(SelectedOrfBar, { orf: selected, length: 2686, onClear: () => {} });
    expect(getByTestId("selected-orf-bar").textContent?.replace(/\s+/g, " ").trim()).toBe(
      "Selected ORF: ORF 1 · − strand · 1,626–2,486 · 861 bp · 286 aa · genetic code 11 feeds RNA and Protein Clear",
    );
  });
  it("wraps across the origin and Clear calls back", async () => {
    const onClear = vi.fn();
    const { getByTestId, getByRole } = render(SelectedOrfBar, {
      orf: { ...selected, key: "+1:2640-2720", rank: 16, strand: "+", frame: 1, start: 2640, stop: 2720, length: 81, protein_length: 26 },
      length: 2686, onClear,
    });
    expect(getByTestId("selected-orf-bar").textContent).toContain("ORF 16 · + strand · 2,641–35 · 81 bp · 26 aa · genetic code 11");
    await fireEvent.click(getByRole("button", { name: "Clear" }));
    expect(onClear).toHaveBeenCalledOnce();
  });
});

describe("OrfTable CSV export", () => {
  it("writes no file and reports an ERROR when not every ORF could be loaded", async () => {
    const createObjectURL = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const onError = vi.fn();
    const onLoadAll = vi.fn(async () => {});
    const { getByRole } = render(OrfTable, {
      orfs: ORFS, total: 600, length: 2686, ranking: "length", name: "pUC19", selectedKey: null,
      onSelect: () => {}, onLoadMore: async () => {}, onLoadAll, onError,
    });
    await fireEvent.click(getByRole("button", { name: "CSV" }));
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
    expect(onLoadAll).toHaveBeenCalled();
    expect(onError.mock.calls[0][0]).toContain("The CSV was not written: only 3 of 600 ORFs");
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("writes the file when every ORF is loaded", async () => {
    const createObjectURL = vi.fn(() => "blob:x");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const onError = vi.fn();
    const { getByRole } = render(OrfTable, {
      orfs: ORFS, total: 3, length: 2686, ranking: "length", name: "pUC19", selectedKey: null,
      onSelect: () => {}, onLoadMore: async () => {}, onLoadAll: async () => {}, onError,
    });
    await fireEvent.click(getByRole("button", { name: "CSV" }));
    await vi.waitFor(() => expect(createObjectURL).toHaveBeenCalledOnce());
    expect(onError).not.toHaveBeenCalled();
  });
});
