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
