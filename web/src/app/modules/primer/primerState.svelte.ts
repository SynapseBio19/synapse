// SPDX-License-Identifier: AGPL-3.0-or-later
// The form of the Primer module and the settings of its latest runs. They live outside the view so that they survive
// leaving the module and coming back; a different record starts the design forms afresh (the conditions and the single
// primer are about no record and stay).
import type { PrimerDefaults, PrimerSites, RunModule } from "../../state/session.svelte";

export type PrimerTab = "design" | "site" | "single";

/** The terminal's three entries, in its order, with the module each one runs. */
export const PRIMER_TABS: { id: PrimerTab; label: string; module: RunModule }[] = [
  { id: "design", label: "Design Primers", module: "primer" },
  { id: "site", label: "Design Primers Around a Restriction Site", module: "primer_site" },
  { id: "single", label: "Single Primer Analysis", module: "primer_single" },
];

export const primerState = $state({
  /** SHA-256 of the record the design forms belong to. */
  sha: "",
  tab: "design" as PrimerTab,
  /** The target as typed: 1-based "start–end"; empty is the complete sequence. */
  target: "",
  enzyme: "",
  /** The sites the engine listed for `enzyme`, and the 0-based start of the chosen one. */
  sites: null as PrimerSites | null,
  siteStart: null as number | null,
  flank: "",
  /** The conditions form, as text: the engine's defaults until the user changes them. */
  tmMethod: "",
  sodium: "",
  magnesium: "",
  dntp: "",
  primerNM: "",
  single: "",
  /** The settings the shown results were run with; the views ask the store for exactly these. */
  applied: { design: null, site: null, single: null } as Record<PrimerTab, Record<string, unknown> | null>,
});

/** Puts the engine's defaults in the fields that are still empty (once, when the defaults arrive). */
export function fillDefaults(defaults: PrimerDefaults): void {
  const t = defaults.thermodynamics;
  if (primerState.sodium === "") primerState.sodium = String(t.sodium_mM);
  if (primerState.magnesium === "") primerState.magnesium = String(t.magnesium_mM);
  if (primerState.dntp === "") primerState.dntp = String(t.dntp_mM);
  if (primerState.primerNM === "") primerState.primerNM = String(t.primer_nM);
  if (primerState.flank === "") primerState.flank = String(defaults.flank);
  if (primerState.tmMethod === "") primerState.tmMethod = defaults.design.tm_method;
}

export function resetPrimerState(): void {
  Object.assign(primerState, {
    sha: "", tab: "design", target: "", enzyme: "", sites: null, siteStart: null, flank: "",
    tmMethod: "", sodium: "", magnesium: "", dntp: "", primerNM: "", single: "",
    applied: { design: null, site: null, single: null },
  });
}

/** Starts the design forms for another record: no target, no sites, no results of its own. */
export function syncPrimerRecord(sha: string): void {
  if (primerState.sha === sha) return;
  Object.assign(primerState, {
    sha, target: "", enzyme: "", sites: null, siteStart: null,
    applied: { design: null, site: null, single: primerState.applied.single },
  });
}
