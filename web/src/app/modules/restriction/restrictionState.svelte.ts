// SPDX-License-Identifier: AGPL-3.0-or-later
// The form of the Restriction module and the settings of its latest runs. They live outside the view so that they
// survive leaving the module and coming back; a different record starts them afresh.

export interface DigestParams {
  enzymes: string[];
  topology: "linear" | "circular";
  include_possible: boolean;
}
export interface AnalysisParams {
  enzymes: string[];
  topology: "linear" | "circular";
}

export const restrictionState = $state({
  /** SHA-256 of the record the form belongs to. */
  sha: "",
  text: "",
  topology: "linear" as "linear" | "circular",
  includePossible: false,
  tab: "overview",
  mapShape: "circular" as "linear" | "circular",
  /** The settings the shown results were run with; the views ask the store for exactly these. */
  analysis: null as AnalysisParams | null,
  digest: null as DigestParams | null,
});

export function resetRestrictionState(): void {
  Object.assign(restrictionState, {
    sha: "", text: "", topology: "linear", includePossible: false, tab: "overview", mapShape: "circular",
    analysis: null, digest: null,
  });
}

/** Starts the form for another record: its own topology (as the terminal offers it), no enzymes, no results. */
export function syncRecord(sha: string, topology: "linear" | "circular"): void {
  if (restrictionState.sha === sha) return;
  resetRestrictionState();
  restrictionState.sha = sha;
  restrictionState.topology = topology;
  restrictionState.mapShape = topology;
}
