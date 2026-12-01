// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ProteinView from "../../src/app/modules/protein/ProteinView.svelte";
import { codonResult, GUIDE_HELP, molecularWeight, NO_ORF_SELECTED, sortedComposition } from "../../src/app/modules/protein/proteinFormat";
import { EngineError } from "../../src/app/engine/protocol";
import { session, type RecordInfo } from "../../src/app/state/session.svelte";
import { ENGINE_NO_ORF_MESSAGE, ENGINE_WEIGHTS, proteinData, proteinView } from "./proteinFixture";

afterEach(() => {
  cleanup();
  session.attach(null);
  session.selected = null;
  session.selectedOrf = null;
  session.results = {};
  session.runStatus = {};
  session.notices = [];
});

const record = (over: Partial<RecordInfo> = {}): RecordInfo => ({
  index: 0, identifier: "pUC19", description: "", length: 2686, topology: "circular", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-1",
  source_name: "pUC19.fasta", ...over,
});
const proteinRecord = () =>
  record({ identifier: "bla", length: 286, topology: "linear", alphabet: "PROTEIN", sha256: "sha-2", source_name: "pasted-sequence.txt" });

// The engine's values of the fixture, formatted the way the page shows numbers (en-US grouping).
const ORF = proteinData("orf");
const fixed = (x: number, digits: number) => x.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** A client that answers the Protein calls; `proteinRuns` decides what run_protein does (default: the fixture). */
function attach(opts: { proteinRuns?: (n: number, args: Record<string, unknown>) => Promise<unknown> } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  let protein = 0;
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      if (fn === "run_protein") {
        protein += 1;
        if (opts.proteinRuns) return opts.proteinRuns(protein, args);
        return session.selected?.alphabet === "PROTEIN" ? proteinView(`protein-${protein}`, "record") : proteinView(`protein-${protein}`);
      }
      if (fn === "page") return { items: [], total: 0 };
      if (fn === "text_window") {
        const text = ORF.protein.first as string;
        return { start: args.start, text: text.slice(Number(args.start), Number(args.start) + Number(args.length)), total_length: text.length };
      }
      if (fn === "session_state") return { records: 1, selected_orf_key: null, params: {} };
      if (fn === "select_orf") return args.key ? { ...ORF.selected_orf, key: args.key } : null;
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  return calls;
}

const runs = (calls: { fn: string }[]) => calls.filter((c) => c.fn === "run_protein").length;

async function withOrf() {
  session.selected = record();
  await session.selectOrf(ORF.selected_orf.key);
}

describe("Protein module view", () => {
  it("a selected ORF: the run, the five tabs in the terminal's order, the source line and the KPI cards", async () => {
    const calls = attach();
    await withOrf();
    render(ProteinView);
    const source = await screen.findByTestId("protein-source");
    expect(source.textContent).toBe("Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)");
    expect(calls.filter((c) => c.fn === "run_protein").map((c) => c.args)).toEqual([{}]);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Protein Overview", "Translation & Sequence", "Amino Acid Composition", "Physicochemical & Structural Properties",
      "Complete Protein Report",
    ]);
    const cards = document.querySelector(".kpis")!.textContent!;
    expect(cards).toContain(`${ORF.length} aa`);
    expect(cards).toContain(`${fixed(ORF.molecular_weight.min, 0)} Da`);
    expect(cards).toContain(fixed(ORF.pI, 2));
    expect(cards).toContain(fixed(ORF.instability_index, 2));
  });

  it("a DNA record without a selected ORF shows the terminal's NOTE and does not run", () => {
    const calls = attach();
    session.selected = record();
    render(ProteinView);
    const note = screen.getByTestId("protein-no-orf");
    expect(note.textContent).toContain("NOTE");
    expect(note.textContent).toContain("No ORF has been selected.");
    // Line 2 names the web app's sidebar entry instead of the terminal's "[2] ORF Analysis".
    expect(note.textContent).toContain("Please run ORFs first and select an ORF.");
    expect(note.textContent).toContain("Protein Analysis will not use the full DNA sequence as a fallback.");
    // The bridge's own input error (engine-generated fixture) is the same text.
    expect(NO_ORF_SELECTED).toBe(ENGINE_NO_ORF_MESSAGE);
    expect(runs(calls)).toBe(0);
  });

  it("a protein record runs straight away and has no translation context", async () => {
    const calls = attach();
    session.selected = proteinRecord();
    render(ProteinView);
    expect((await screen.findByTestId("protein-source")).textContent).toBe("Analyzed: Protein record (bla)");
    expect(runs(calls)).toBe(1);
    await fireEvent.click(screen.getByRole("tab", { name: "Translation & Sequence" }));
    const body = screen.getByRole("tabpanel");
    expect(body.textContent).toContain("Translation context: Not supplied.");
    expect(body.textContent).toContain("Protein sequence was supplied directly.");
  });

  it("an undetermined record gets a message and no run", () => {
    const calls = attach();
    session.selected = record({ type_evidence: "AMBIGUOUS", alphabet: "" });
    render(ProteinView);
    expect(screen.getByText("The protein analysis needs a protein record, or a DNA or RNA record with a selected ORF.")).toBeTruthy();
    expect(runs(calls)).toBe(0);
  });

  it("the guide's explanations stand beside MW, pI, GRAVY, instability index and extinction coefficient", async () => {
    attach();
    await withOrf();
    render(ProteinView);
    await screen.findByTestId("protein-source");
    const help = () => [...document.querySelectorAll("[data-help]")].map((node) => node.textContent!.replace(/\s+/g, " ").trim());
    expect(help()).toEqual(expect.arrayContaining([
      "Molecular weight: the average mass of the chain.",
      "Isoelectric point (pI): the pH at which the protein carries no net charge. It is computed from the sequence; modifications and folding shift the real value.",
      "GRAVY: the average Kyte-Doolittle hydropathy; positive values suggest a hydrophobic, possibly membrane-associated protein.",
      "Instability index (Guruprasad et al. 1990): above 40 a protein is predicted to be unstable in a test tube. It is an empirical rule from 1990 data, not a measurement.",
    ]));
    await fireEvent.click(screen.getByRole("tab", { name: "Physicochemical & Structural Properties" }));
    expect(help()).toContain("Extinction coefficient: absorbance at 280 nm, used to measure protein concentration; it assumes the protein in water.");
    expect(Object.keys(GUIDE_HELP)).toEqual(["molecular_weight", "pI", "gravy", "instability_index", "extinction_coefficient"]);
  });

  it("each tab shows its terminal view with the engine's values", async () => {
    attach();
    await withOrf();
    render(ProteinView);
    await screen.findByTestId("protein-source");
    const body = () => screen.getByRole("tabpanel");

    // Overview: input context, quality status from the engine's booleans, applicability from the engine.
    expect(body().textContent).toContain("ORF-001");
    expect(body().textContent).toContain("Reading frame−3");
    expect(body().textContent).toContain("VALID - fully resolved");
    expect(body().textContent).toContain(ORF.interpretation.applicability.reason);
    expect(body().textContent).toContain(ORF.protein.first);

    await fireEvent.click(screen.getByRole("tab", { name: "Translation & Sequence" }));
    // The terminal labels the translation with the ORF's own frame.
    expect(body().textContent).toContain("Reading frame−3");
    expect(body().textContent).toContain(`Codons processed${ORF.translation.codons_processed}`);
    expect(within(body()).getByText(`2 of ${ORF.translation.codon_records.total} shown`)).toBeTruthy();
    await waitFor(() => expect(body().textContent).toContain((ORF.protein.first as string).slice(0, 60)));
    expect(body().querySelector('[data-line="0"] .rng')?.textContent).toBe("1–60");

    await fireEvent.click(screen.getByRole("tab", { name: "Amino Acid Composition" }));
    const rows = within(body()).getByRole("table", { name: "Amino acid composition" }).querySelectorAll("tbody tr");
    expect(rows).toHaveLength(Object.keys(ORF.composition.counts).length);
    const [code, count] = sortedComposition(ORF.composition.counts)[0];
    expect(rows[0].textContent).toContain(ORF.amino_acids[code].name);
    expect(rows[0].textContent).toContain(String(count));
    expect(body().textContent).toContain(`${ORF.interpretation.most_abundant.residue} (${ORF.amino_acids[ORF.interpretation.most_abundant.residue].name})`);

    await fireEvent.click(screen.getByRole("tab", { name: "Physicochemical & Structural Properties" }));
    for (const label of [ORF.interpretation.hydropathy, ORF.interpretation.charge, ORF.interpretation.stability]) {
      expect(body().textContent).toContain(label);
    }
    expect(body().textContent).toContain(fixed(ORF.interpretation.flexibility.average, 3));
    expect(body().textContent).toContain(`${fixed(ORF.extinction_coefficient.reduced_cysteine, 0)} M⁻¹ cm⁻¹`);
    // The engine's region positions are 1-based already: shown as they are.
    const region = ORF.hydrophobic_regions.first[0];
    expect(within(body()).getByRole("table", { name: "Hydrophobic regions" }).textContent).toContain(`${region.start}–${region.end}`);

    await fireEvent.click(screen.getByRole("tab", { name: "Complete Protein Report" }));
    for (const title of ["1. Input", "2. Translation", "3. Sequence quality", "4. Composition", "5. Physicochemistry",
      "6. Structural screening", "7. Extinction coefficient", "8. Interpretation"]) {
      expect(within(body()).getByRole("heading", { name: title })).toBeTruthy();
    }
  });

  it("a cancelled run shows the NOTE and Run again, which runs the analysis", async () => {
    let first = true;
    const calls = attach({
      proteinRuns: async (n) => {
        if (first) {
          first = false;
          throw new EngineError("cancelled", "Cancelled");
        }
        return proteinView(`protein-${n}`);
      },
    });
    await withOrf();
    render(ProteinView);
    const note = await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    expect(note.closest(".notice")?.textContent).toContain("NOTE");
    expect(runs(calls)).toBe(1);
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(await screen.findByTestId("protein-source")).toBeTruthy();
    expect(runs(calls)).toBe(2);
  });

  it("clearing the ORF hides the result and shows the NOTE; another ORF recomputes, the same one is current again", async () => {
    const calls = attach();
    await withOrf();
    render(ProteinView);
    await screen.findByTestId("protein-source");
    await session.selectOrf(null);
    expect(await screen.findByTestId("protein-no-orf")).toBeTruthy();
    expect(screen.queryByTestId("protein-source")).toBeNull();
    await session.selectOrf("+3:185-541");
    expect(await screen.findByTestId("protein-source")).toBeTruthy();
    expect(runs(calls)).toBe(2);
    // The ORF of the run held by the engine: its result is current again without a new run.
    await session.selectOrf("+3:185-541");
    expect(screen.getByTestId("protein-source")).toBeTruthy();
    expect(runs(calls)).toBe(2);
  });
});

describe("protein formatting", () => {
  it("a molecular weight: one value, a range, or undetermined with the known part", () => {
    // The engine's weights: pUC19 ORF 1, a protein with B and Z (MABZKLLAGHW), one with an X (MKTAYIAKQXRQISFVKSHFSRQ).
    expect(molecularWeight(ORF.molecular_weight)).toBe(`${fixed(ORF.molecular_weight.min, 0)} Da`);
    const range = ENGINE_WEIGHTS.ambiguous;
    expect(range.ambiguous && !range.undetermined).toBe(true);
    expect(molecularWeight(range)).toBe(`${fixed(range.min!, 0)} – ${fixed(range.max!, 0)} Da`);
    const unknown = ENGINE_WEIGHTS.undetermined;
    expect([unknown.min, unknown.max, unknown.undetermined]).toEqual([null, null, true]);
    expect(molecularWeight(unknown)).toBe(`Undetermined (known residues: ${fixed(unknown.known_mass, 0)} Da)`);
  });

  it("a codon's result as the terminal names it", () => {
    expect(codonResult({ status: "stop", amino_acid: null, possibilities: [] })).toBe("STOP");
    expect(codonResult({ status: "resolved", amino_acid: "M", possibilities: ["M"] })).toBe("M");
    expect(codonResult({ status: "ambiguous_amino_acid", amino_acid: null, possibilities: ["L", "F"] })).toBe("L/F");
    expect(codonResult({ status: "invalid", amino_acid: null, possibilities: [] })).toBe("?");
  });

  it("the composition in the terminal's order: count down, then code", () => {
    expect(sortedComposition({ A: 2, L: 3, K: 3, C: 1 })).toEqual([["K", 3], ["L", 3], ["A", 2], ["C", 1]]);
  });
});
