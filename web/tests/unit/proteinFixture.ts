// SPDX-License-Identifier: AGPL-3.0-or-later
// The bridge's run_protein views as the engine computed them (written by gen_protein_fixture.py): pUC19 ORF 1 with
// genetic code 11, and the same protein as a pasted protein record ">bla". Lists are cut to their first two items.
import engineProtein from "./protein-engine-fixture.json";
import type { ResultView } from "../../src/app/state/session.svelte";

type Kind = "orf" | "record";
const FIXTURE = engineProtein as unknown as Record<Kind, Omit<ResultView, "result_id" | "module" | "input_sha256" | "synapse_version" | "python_version" | "created_at">>;

/** The engine's data of one run (a copy, with `over` applied on top). */
export function proteinData(kind: Kind = "orf", over: Record<string, unknown> = {}): Record<string, any> {
  return { ...structuredClone(FIXTURE[kind].data), ...over };
}

/** A whole result view with the engine's parameters, warnings and limitations of that run. */
export function proteinView(id: string, kind: Kind = "orf", data: Record<string, unknown> = proteinData(kind)): ResultView {
  const engine = FIXTURE[kind];
  return {
    result_id: id, module: "protein", parameters: engine.parameters, warnings: engine.warnings,
    limitations: engine.limitations, input_sha256: "a".repeat(64), input_description: engine.input_description,
    synapse_version: "1.0", python_version: "3.14", created_at: "2026-12-01T10:00:00+00:00", data,
  };
}

/** The bridge's input error for a DNA record without a selected ORF. */
export const ENGINE_NO_ORF_MESSAGE: string = (engineProtein as unknown as { no_orf_message: string }).no_orf_message;

/** The engine's molecular weight of a protein with B/Z (a range) and of one with an X (undetermined). */
export const ENGINE_WEIGHTS = (engineProtein as unknown as {
  molecular_weights: Record<"ambiguous" | "undetermined", { min: number | null; max: number | null; ambiguous: boolean; undetermined: boolean; known_mass: number }>;
}).molecular_weights;
