// SPDX-License-Identifier: AGPL-3.0-or-later
// The form of the Restriction module and the settings of its latest runs. They live outside the view so that they
// survive leaving the module and coming back; a different record starts them afresh.

import { session } from "../../state/session.svelte";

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
  resetRestrictionForm();
  restrictionState.tab = "overview";
  resetCloningState();
}

/** The restriction form only: the cloning form is about records chosen by the user and survives a record change. */
function resetRestrictionForm(): void {
  // Another record never moves the user off the cloning tab.
  const tab = restrictionState.tab === "cloning" ? "cloning" : "overview";
  Object.assign(restrictionState, {
    sha: "", text: "", topology: "linear", includePossible: false, tab, mapShape: "circular",
    analysis: null, digest: null,
  });
}

/** Starts the form for another record: its own topology (as the terminal offers it), no enzymes, no results. */
export function syncRecord(sha: string, topology: "linear" | "circular"): void {
  if (restrictionState.sha === sha) return;
  resetRestrictionForm();
  restrictionState.sha = sha;
  restrictionState.topology = topology;
  restrictionState.mapShape = topology;
}

// ---- Cloning Analysis -------------------------------------------------------------------------------------------
// The cloning form is about two records chosen by the user (bridge indexes, any file), not about the selected record,
// so a different selected record does not reset it.

/** The three analyses of the terminal's cloning menu: planner, single-enzyme and two-enzyme. */
export type CloningKind = "cloning" | "cloning_design" | "cloning_evaluation";

export const CLONING_ENTRIES: { kind: CloningKind; label: string }[] = [
  { kind: "cloning", label: "Automatic Cloning Planner" },
  { kind: "cloning_design", label: "Single-Enzyme Analysis" },
  { kind: "cloning_evaluation", label: "Two-Enzyme Strategy Analysis" },
];

/** The engine's default of "Show top strategies" (the terminal's "[default 5]"). */
export const DEFAULT_TOP_N = 5;

export const cloningState = $state({
  /** Chosen record indexes (0-based bridge indexes); null until chosen, then the page offers its default. */
  vector: null as number | null,
  insert: null as number | null,
  kind: "cloning" as CloningKind,
  topN: String(DEFAULT_TOP_N),
  enzyme: "",
  vectorLeft: "",
  vectorRight: "",
  insertLeft: "",
  insertRight: "",
  /** The exact settings each kind's result on show was run with; the views ask the store for exactly these. */
  applied: { cloning: null, cloning_design: null, cloning_evaluation: null } as Record<CloningKind, Record<string, unknown> | null>,
});

export function resetCloningState(): void {
  Object.assign(cloningState, {
    vector: null, insert: null, kind: "cloning", topN: String(DEFAULT_TOP_N), enzyme: "", vectorLeft: "", vectorRight: "",
    insertLeft: "", insertRight: "", applied: { cloning: null, cloning_design: null, cloning_evaluation: null },
  });
}

/** Runs a cloning analysis (the store de-duplicates a run with the same settings under way) and records its settings. */
export function startCloning(kind: CloningKind, params: Record<string, unknown>): void {
  cloningState.kind = kind;
  cloningState.applied[kind] = { ...params };
  const ensure = {
    cloning: session.ensureCloning, cloning_design: session.ensureCloningDesign, cloning_evaluation: session.ensureCloningEvaluation,
  }[kind];
  void ensure.call(session, { ...params });
}
