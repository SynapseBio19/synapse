// SPDX-License-Identifier: AGPL-3.0-or-later
// The form of the Mutation module and the settings of its latest runs. They live outside the view so that they survive
// leaving the module and coming back. The comparison is about two records chosen by the user (bridge indexes, any
// file), not about the selected record, so a different selected record does not reset the choice.
import { session, type SelfTestData } from "../../state/session.svelte";
import { parseHgvs, type HgvsText } from "./mutationFormat";

export type MutationTab = "compare" | "statistics" | "coding" | "report" | "selftest";

export interface CodingParams {
  use_selected_orf: boolean;
  reference_cds: string | null;
  variant_cds: string | null;
}

export const mutationState = $state({
  /** The terminal's first menu: the two analyses of "Mutation & variants". */
  side: "mutation" as "mutation" | "variant",
  tab: "compare" as MutationTab,
  /** Chosen record indexes (0-based bridge indexes); null until chosen, then the page offers its default. */
  reference: null as number | null,
  variant: null as number | null,
  /** The exact settings the comparison on show was run with. */
  applied: null as { reference_index: number; variant_index: number } | null,
  useOrf: true,
  referenceCds: "",
  variantCds: "",
  /** The coding run on show: its settings, the selected ORF it ran with and the comparison (result id) it belongs to. */
  coding: null as { params: CodingParams; orf: string | null; comparisonId: string } | null,
  selfTest: { status: "idle", result: null } as { status: "idle" | "running" | "done" | "cancelled" | "error"; result: SelfTestData | null },
});

export function resetMutationState(): void {
  Object.assign(mutationState, {
    side: "mutation", tab: "compare", reference: null, variant: null, applied: null, useOrf: true, referenceCds: "",
    variantCds: "", coding: null, selfTest: { status: "idle", result: null },
  });
  report = { key: "", text: null, failed: false };
  hgvs = { comparisonId: "", byId: {} };
}

/** Runs the comparison and records its settings (the store de-duplicates a run with the same settings under way). */
export function startMutation(params: { reference_index: number; variant_index: number }): void {
  mutationState.applied = { ...params };
  mutationState.coding = null;
  void session.ensureMutation({ ...params });
}

/** Runs the coding analysis of the comparison `comparisonId` and records its settings and the ORF it may read. */
export function startCoding(params: CodingParams, orf: string | null, comparisonId: string): void {
  mutationState.coding = { params: { ...params }, orf, comparisonId };
  void session.ensureMutationCoding({ ...params });
}

/** Runs the engine's self-test (it reads no record). */
export async function runSelfTest(): Promise<void> {
  mutationState.selfTest = { status: "running", result: null };
  const { result, cancelled } = await session.mutationSelfTest();
  mutationState.selfTest = { status: result ? "done" : cancelled ? "cancelled" : "error", result };
}

// ---- The report text --------------------------------------------------------------------------------------------
// The engine's report of the current comparison (with the coding block once a coding run exists) is read once per
// comparison and coding run; the mutation table takes its HGVS texts from it.

/** The report is read in windows of at most 20,000 characters (the bridge's limit). */
const WINDOW = 20_000;

let report = $state.raw({ key: "", text: null as string | null, failed: false });
let hgvs = $state.raw({ comparisonId: "", byId: {} as Record<number, HgvsText> });

/** The engine's report text for `key`, or null while it is being read (or after a failure). */
export function reportText(key: string): { text: string | null; failed: boolean } {
  return report.key === key ? { text: report.text, failed: report.failed } : { text: null, failed: false };
}

/** The HGVS texts of the comparison `comparisonId` once its report was read. */
export function hgvsOf(comparisonId: string): Record<number, HgvsText> | null {
  return hgvs.comparisonId === comparisonId ? hgvs.byId : null;
}

/** Reads the report for `key` (the comparison and the coding run it belongs to) unless it is read or being read. */
export async function loadReport(key: string, comparisonId: string): Promise<void> {
  if (report.key === key) return;
  report = { key, text: null, failed: false };
  const head = await session.mutationReport();
  let text = "";
  if (head) {
    while (text.length < head.text.total) {
      // Another comparison or coding run was chosen meanwhile.
      if (report.key !== key) return;
      const next = await session.textWindow(head.result_id, "report_text", text.length, WINDOW);
      if (!next || next.text.length === 0) break;
      text += next.text;
    }
  }
  if (report.key !== key) return;
  if (!head || text.length < head.text.total) {
    report = { key, text: null, failed: true };
    return;
  }
  report = { key, text, failed: false };
  hgvs = { comparisonId, byId: parseHgvs(text) };
}
