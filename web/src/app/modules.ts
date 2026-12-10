// SPDX-License-Identifier: AGPL-3.0-or-later
export type ModuleId =
  | "overview" | "orfs" | "rna" | "protein"
  | "restriction" | "primers" | "mutation" | "crispr"
  | "blast" | "literature" | "planner"
  | "reports" | "help";

export interface ModuleEntry {
  id: ModuleId;
  label: string;
  badge?: string;
  disabled?: boolean;
}

export interface ModuleGroup {
  title: string;
  entries: ModuleEntry[];
}

export const GROUPS: ModuleGroup[] = [
  {
    title: "SEQUENCE ANALYSIS",
    entries: [
      { id: "overview", label: "Sequence overview" },
      { id: "orfs", label: "ORFs" },
      { id: "rna", label: "RNA" },
      { id: "protein", label: "Protein" },
    ],
  },
  {
    title: "DESIGN & COMPARISON",
    entries: [
      { id: "restriction", label: "Restriction & cloning" },
      { id: "primers", label: "Primer design" },
      { id: "mutation", label: "Mutation & variants" },
      { id: "crispr", label: "CRISPR", badge: "Limited" },
    ],
  },
  {
    title: "SEARCH",
    entries: [
      { id: "blast", label: "BLAST (NCBI)" },
      { id: "literature", label: "Literature" },
      { id: "planner", label: "AI Experiment Planner", badge: "Coming soon", disabled: true },
    ],
  },
  {
    title: "SESSION",
    entries: [
      { id: "reports", label: "Reports & export" },
      { id: "help", label: "Help" },
    ],
  },
];

/**
 * Modules that open without a loaded sequence: their views that need one say so (Literature, BLAST by request ID,
 * Variant Analysis of a VCF, Single Primer Analysis, Help). Every other module needs a loaded sequence.
 */
const WITHOUT_SEQUENCE: ReadonlySet<ModuleId> = new Set<ModuleId>(["literature", "blast", "mutation", "primers", "help"]);

export function worksWithoutSequence(id: ModuleId): boolean {
  return WITHOUT_SEQUENCE.has(id);
}

/** The sentence a module that needs a sequence shows above the loading controls. */
export function needsSequenceText(id: ModuleId): string {
  return `${labelOf(id)} needs a sequence. Load a FASTA or GenBank file, paste a sequence or open an example below.`;
}

export function labelOf(id: ModuleId): string {
  for (const group of GROUPS) for (const e of group.entries) if (e.id === id) return e.label;
  return id;
}

export interface NoticeItem {
  level: "error" | "warning" | "note";
  text: string;
  /** Marks notices the session replaces itself, such as the type notice of the selected record. */
  source?: string;
}
