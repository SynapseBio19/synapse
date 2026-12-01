// SPDX-License-Identifier: AGPL-3.0-or-later
// A reshaped RNA result as the bridge returns it (the engine's values for the pUC19 ORF 1 run).
import engineRna from "./rna-engine-fixture.json";
import type { ResultView } from "../../src/app/state/session.svelte";

/** The engine's own result (pUC19 ORF 1), written by gen_rna_fixture.py; lists cut to their first two items. */
export function rnaData(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...(engineRna as Record<string, unknown>), ...over };
}

export function structureData(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    available: false, tool: "ViennaRNA", version: null,
    energy_model: "Turner 2004 nearest-neighbor parameters (ViennaRNA default)",
    reference: "Lorenz R. et al. (2011)", temperature_c: 37.0, length: 861, warnings: [],
    limitations: ["Not an experimentally determined structure."],
    reason: "ViennaRNA is not available (ModuleNotFoundError: No module named 'RNA').",
    structure: null, mfe_kcal_per_mol: null, paired_fraction: null, mfe_hairpins: [],
    source_label: "Selected ORF",
    ...over,
  };
}

export function view(module: string, id: string, data: Record<string, unknown>): ResultView {
  return {
    result_id: id, module, parameters: { profile_window: 100, profile_step: 1, genetic_code: 11 }, warnings: [],
    limitations: ["A limit of the RNA analysis."], input_sha256: "a".repeat(64), input_description: "pUC19 ORF 1",
    synapse_version: "1.0", python_version: "3.14", created_at: "2026-11-30T10:00:00+00:00", data,
  };
}
