// SPDX-License-Identifier: AGPL-3.0-or-later
// The form of the CRISPR module and the settings of its latest run. It lives outside the view so that it survives
// leaving the module and coming back; a different record starts afresh.
import type { RegionChoice } from "./crisprFormat";

export type CrisprTab = "discovery" | "ranking";

export const CRISPR_TABS: { id: CrisprTab; label: string }[] = [
  { id: "discovery", label: "Target Discovery" },
  { id: "ranking", label: "Guide Analysis & Ranking" },
];

export const crisprState = $state({
  /** SHA-256 of the record the form belongs to. */
  sha: "",
  tab: "discovery" as CrisprTab,
  system: "SpCas9",
  region: "record" as RegionChoice,
  /** The settings the shown result was run with; the view asks the store for exactly these. */
  applied: null as Record<string, unknown> | null,
});

export function resetCrisprState(): void {
  Object.assign(crisprState, { sha: "", tab: "discovery", system: "SpCas9", region: "record", applied: null });
}

/** Starts the form for another record: its own region choice and no result of its own (the system stays). */
export function syncCrisprRecord(sha: string): void {
  if (crisprState.sha === sha) return;
  Object.assign(crisprState, { sha, region: "record", applied: null });
}
