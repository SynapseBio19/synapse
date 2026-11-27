// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import OverviewView from "../../src/app/modules/overview/OverviewView.svelte";
import { session, type RecordInfo } from "../../src/app/state/session.svelte";

afterEach(() => {
  cleanup();
  session.attach(null);
  session.selected = null;
  session.results = {};
  session.notices = [];
});

const unavailable = { available: false, message: "Not available in this test.", reason: null };
const profile = { points: [], total_windows: 0, shown: 0 };
// The engine's molecular_weight: min/max are its double-stranded (ds_min/ds_max) values.
const data = {
  length: 12, gc_content: 50, gc_content_range: { gc_min: 50, gc_max: 50, ambiguous: false },
  sequence_complexity: 0.5, nucleotide_counts: { A: 3, C: 3, G: 3, T: 3 },
  nucleotide_percentages: { A: 25, C: 25, G: 25, T: 25 },
  molecular_weight: {
    ss_min: 3700.4, ss_max: 3700.4, ds_min: 7400.8, ds_max: 7400.8, min: 7400.8, max: 7400.8,
    ambiguous: false, evaluated_positions: 12, method: "Composition-based nucleotide residue estimate",
  },
  summary: { cpg_islands: 0, homopolymer_regions: 0 }, homopolymers: [], ambiguous_bases: {},
  gc_profile: profile, gc_profile_statistics: null, gc_profile_availability: unavailable,
  complexity_profile: profile, complexity_profile_statistics: null, complexity_profile_availability: unavailable,
};

async function show(alphabet: "DNA" | "RNA") {
  const record: RecordInfo = {
    index: 0, identifier: "r", description: "", length: 12, topology: "linear", alphabet,
    type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0,
    sha256: "x", source_name: "r.fasta",
  };
  session.attach({
    async call(fn: string) {
      if (fn === "run_overview") {
        return {
          result_id: "overview-1", module: "sequence_overview", parameters: { profile_window: 100, profile_step: 1 },
          warnings: [], limitations: [], input_sha256: "y", input_description: "r", synapse_version: "0",
          python_version: "3", created_at: "2026-11-27T00:00:00+00:00", data,
        };
      }
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.selected = record;
  await session.run("overview");
  render(OverviewView);
  const label = await screen.findByText(/^Molecular weight/);
  return label.closest(".kpi") as HTMLElement;
}

describe("Overview molecular weight card", () => {
  it("says the engine's value is the double-stranded DNA estimate and keeps the engine's method", async () => {
    const card = await show("DNA");
    expect(card.querySelector(".l")?.textContent).toBe("Molecular weight (dsDNA)");
    expect(card.querySelector(".v")?.textContent).toBe("7,401 Da");
    expect(card.querySelector(".n")?.textContent).toBe("Composition-based nucleotide residue estimate");
  });

  it("for an RNA record says the value is for its DNA form, as the engine computes it", async () => {
    const card = await show("RNA");
    expect(card.querySelector(".l")?.textContent).toBe("Molecular weight (dsDNA)");
    expect(card.querySelector(".v")?.textContent).toBe("7,401 Da");
    expect(card.querySelector(".n")?.textContent).toBe(
      "Composition-based nucleotide residue estimate, for the DNA form of this RNA (U read as T)",
    );
  });
});
