// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import OrfView from "../../src/app/modules/orf/OrfView.svelte";
import { session, type RecordInfo } from "../../src/app/state/session.svelte";

afterEach(() => {
  cleanup();
  session.attach(null);
  session.selected = null;
  session.notices = [];
});

// A protein record: the view shows the search form but does not search on its own.
const record: RecordInfo = {
  index: 0, identifier: "p", description: "", length: 70, topology: "linear", alphabet: "PROTEIN",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0,
  sha256: "x", source_name: "p.fasta",
};

function mount() {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      if (fn === "genetic_codes") {
        return {
          genetic_codes: [{ id: 11, name: "Bacterial" }],
          start_codon_policies: ["atg_only"],
          rankings: ["length"],
          defaults: { genetic_code: 11, start_codon_policy: "atg_only", min_length: 75, nested: false, include_partial: false, ranking: "length" },
        };
      }
      if (fn === "run_orfs") return new Promise(() => {});
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.selected = record;
  render(OrfView);
  return calls;
}

describe("ORF search settings", () => {
  it("an empty minimum length blocks the search with a NOTE by the field and sends nothing", async () => {
    const calls = mount();
    const input = (await screen.findByLabelText("Minimum length (nt, stop included)")) as HTMLInputElement;
    await fireEvent.input(input, { target: { value: "" } });
    await fireEvent.submit(screen.getByRole("form", { name: "Search settings" }));
    expect(calls.filter((c) => c.fn === "run_orfs").map((c) => c.args)).toEqual([]);
    expect(input.required).toBe(true);
    const note = await screen.findByText("Enter a minimum length.");
    expect(note.closest(".notice")?.textContent).toContain("NOTE");
    expect(input.getAttribute("aria-describedby")).toBe(note.closest(".notice")?.id);

    // A number clears the NOTE and runs the search with it.
    await fireEvent.input(input, { target: { value: "120" } });
    expect(screen.queryByText("Enter a minimum length.")).toBeNull();
    await fireEvent.submit(screen.getByRole("form", { name: "Search settings" }));
    expect(calls.filter((c) => c.fn === "run_orfs").map((c) => c.args.min_length)).toEqual([120]);
  });
});
