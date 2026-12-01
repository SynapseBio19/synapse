// SPDX-License-Identifier: AGPL-3.0-or-later
// The bridge's restriction views as the engine computed them (written by gen_restriction_fixture.py): pUC19, circular.
import engine from "./restriction-engine-fixture.json";
import type { ResultView } from "../../src/app/state/session.svelte";
import type { EnzymeDatabase } from "../../src/app/modules/restriction/restrictionFormat";

export type Kind = "analysis" | "analysis_linear" | "digest" | "linear" | "three" | "type_iis" | "methylation";
const FIXTURE = engine as unknown as Record<Kind, Omit<ResultView, "result_id" | "module" | "input_sha256" | "synapse_version" | "python_version" | "created_at">>;

/** The engine's data of one run (a copy, with `over` applied on top). */
export function restrictionData(kind: Kind, over: Record<string, unknown> = {}): Record<string, any> {
  return { ...structuredClone(FIXTURE[kind].data), ...over };
}

/** A whole result view with the engine's parameters, warnings and limitations of that run. */
export function restrictionView(module: string, id: string, kind: Kind, data: Record<string, unknown> = restrictionData(kind)): ResultView {
  const run = FIXTURE[kind];
  return {
    result_id: id, module, parameters: run.parameters, warnings: run.warnings, limitations: run.limitations,
    input_sha256: "a".repeat(64), input_description: run.input_description, synapse_version: "1.0", python_version: "3.14",
    created_at: "2026-12-01T10:00:00+00:00", data,
  };
}

export const ENZYMES = engine.enzymes as unknown as EnzymeDatabase;
/** The engine's refusal of an RNA record. */
export const RNA_ERROR: string = engine.rna_error;
