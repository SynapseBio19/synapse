// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import RnaStructure from "../../src/app/modules/rna/RnaStructure.svelte";
import RnaView from "../../src/app/modules/rna/RnaView.svelte";
import { EngineError } from "../../src/app/engine/protocol";
import { session, type RecordInfo } from "../../src/app/state/session.svelte";
import { rnaData, structureData, view } from "./rnaFixture";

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

/** A client that answers the RNA calls; `rnaRuns` decides what run_rna does (default: the fixture). */
function attach(opts: { rnaRuns?: (n: number) => Promise<unknown> } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  let rna = 0;
  let structure = 0;
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      if (fn === "run_rna") {
        rna += 1;
        return opts.rnaRuns ? opts.rnaRuns(rna) : view("rna", `rna-${rna}`, rnaData());
      }
      if (fn === "run_rna_structure") {
        structure += 1;
        return view("rna_structure", `structure-${structure}`, structureData());
      }
      if (fn === "page") return { items: [], total: 0 };
      if (fn === "text_window") {
        return { start: args.start, text: "AUGAGUAUUCAACAUUUCCGUGUCGCCCUUAUUCCCUUUUUUGCGGCAUUUUGCCUUCCU", total_length: 861 };
      }
      if (fn === "session_state") return { records: 1, selected_orf_key: null, params: {} };
      if (fn === "select_orf") {
        return args.key
          ? { key: args.key, genetic_code: 11, rank: 1, strand: "-", frame: -3, start: 1625, stop: 2485, length: 861, protein_length: 286, status: "Complete" }
          : null;
      }
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  return calls;
}

const runs = (calls: { fn: string }[], fn: string) => calls.filter((c) => c.fn === fn).length;

describe("RNA module view", () => {
  it("opens with the analysis, the six tabs in the terminal's order, the source line and the KPI cards", async () => {
    const calls = attach();
    session.selected = record();
    render(RnaView);
    const source = await screen.findByTestId("rna-source");
    expect(source.textContent).toBe("Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)");
    expect(calls.filter((c) => c.fn === "run_rna").map((c) => c.args)).toEqual([{}]);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "RNA Overview", "Translation & Codon Analysis", "RNA Features", "Complete RNA Report", "RNA Sequence", "Secondary Structure (ViennaRNA)",
    ]);
    const cards = document.querySelector(".kpis")!.textContent!;
    expect(cards).toContain("861 nt");
    expect(cards).toContain("49.13 %");
    expect(cards).toContain("90/100");
  });

  it("each tab shows its terminal view", async () => {
    attach();
    session.selected = record();
    render(RnaView);
    await screen.findByTestId("rna-source");
    const body = () => screen.getByRole("tabpanel");

    // Overview: ORF fields and the quality status from the engine's booleans.
    expect(body().textContent).toContain("ORF-001");
    expect(body().textContent).toContain("VALID - Unambiguous");

    await fireEvent.click(screen.getByRole("tab", { name: "Translation & Codon Analysis" }));
    expect(body().textContent).toContain("Frame +1");
    expect(body().textContent).toContain("286 aa");
    expect(body().textContent).toContain("MSIQHFRVALIPFFAAFCLPVFAHPETLVKVKDAEDQLGARVGYIELDLNSGKILESFRP");
    expect(body().textContent).toContain("Longest/complete frame by heuristic: +1");

    await fireEvent.click(screen.getByRole("tab", { name: "RNA Features" }));
    expect(body().textContent).toContain("90/100");
    expect(body().textContent).toContain("Heuristic stem-loop screening");
    expect(within(body()).getByText("2 of 13 shown")).toBeTruthy();

    await fireEvent.click(screen.getByRole("tab", { name: "Complete RNA Report" }));
    // Ruling R9: the DNA preview comes from the bridge.
    expect(body().textContent).toContain("ATGAGTATTCAACATTTCCGTGTCGCCCTT...ATAGGTGCCTCACTGATTAAGCATTGGTAA");
    expect(body().textContent).toContain("+0.045");

    await fireEvent.click(screen.getByRole("tab", { name: "RNA Sequence" }));
    await waitFor(() => expect(body().textContent).toContain("AUGAGUAUUCAACAUUUCCGUGUCGCCCUUAUUCCCUUUUUUGCGGCAUUUUGCCUUCCU"));
    expect(body().textContent).toContain("861 nt");
  });

  it("a protein record gets a message and no run", () => {
    const calls = attach();
    session.selected = record({ alphabet: "PROTEIN" });
    render(RnaView);
    expect(screen.getByText("The RNA analysis needs a record that is determined to be DNA or RNA.")).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it("a cancelled run shows the NOTE and Run again, which runs the analysis", async () => {
    let first = true;
    const calls = attach({
      rnaRuns: async (n) => {
        if (first) {
          first = false;
          throw new EngineError("cancelled", "Cancelled");
        }
        return view("rna", `rna-${n}`, rnaData());
      },
    });
    session.selected = record();
    render(RnaView);
    const note = await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    expect(note.closest(".notice")?.textContent).toContain("NOTE");
    expect(runs(calls, "run_rna")).toBe(1);
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(await screen.findByTestId("rna-source")).toBeTruthy();
    expect(runs(calls, "run_rna")).toBe(2);
  });

  it("selecting or clearing an ORF recomputes; the old result is never shown for the new input", async () => {
    const calls = attach({
      rnaRuns: async (n) =>
        view("rna", `rna-${n}`, n === 1 ? rnaData() : rnaData({ source_label: "Selected DNA", selected_orf: null, length: 2686 })),
    });
    session.selected = record();
    await session.selectOrf("--3:1625-2485");
    render(RnaView);
    expect(await screen.findByText("Analyzed: Selected ORF (ORF 1, −3, 1,626–2,486)")).toBeTruthy();
    await session.selectOrf(null);
    expect(await screen.findByText("Analyzed: Selected DNA (whole record)")).toBeTruthy();
    expect(screen.queryByText(/Selected ORF \(ORF 1/)).toBeNull();
    expect(runs(calls, "run_rna")).toBe(2);
  });

  it("the settings run the analysis with the window and step typed, and reject values below 1", async () => {
    const calls = attach();
    session.selected = record();
    render(RnaView);
    await screen.findByTestId("rna-source");
    const form = screen.getByRole("form", { name: "RNA settings" });
    const win = within(form).getByLabelText("Profile window (nt)") as HTMLInputElement;
    const step = within(form).getByLabelText("Profile step (nt)") as HTMLInputElement;
    expect(win.value).toBe("100");
    expect(step.value).toBe("1");
    await fireEvent.input(win, { target: { value: "0" } });
    await fireEvent.submit(form);
    expect(runs(calls, "run_rna")).toBe(1);
    expect(screen.getByText("Enter whole numbers of at least 1.").closest(".notice")?.textContent).toContain("NOTE");
    await fireEvent.input(win, { target: { value: "50" } });
    await fireEvent.input(step, { target: { value: "5" } });
    await fireEvent.submit(form);
    await waitFor(() => expect(runs(calls, "run_rna")).toBe(2));
    expect(calls.filter((c) => c.fn === "run_rna").at(-1)?.args).toEqual({ profile_window: 50, profile_step: 5 });
  });
});

const SENTENCE = "Energy-based folding (ViennaRNA) is available in the desktop/terminal version.";
const CAUTION =
  "The hairpin screen lists stretches that could pair with each other (stems of 4-7 nt, loops of 3-12 nt). " +
  "It knows no energies, and most of its candidates are not stable on their own.";

describe("Secondary Structure tab", () => {
  it("shows the ViennaRNA sentence, the engine's reason, the guide's caution and the current RNA result's hairpin screen", async () => {
    const calls = attach();
    session.selected = record();
    render(RnaView);
    await screen.findByTestId("rna-source");
    await fireEvent.click(screen.getByRole("tab", { name: "Secondary Structure (ViennaRNA)" }));
    const body = await screen.findByTestId("rna-structure");
    await waitFor(() => expect(body.textContent).toContain(SENTENCE));
    expect(body.textContent).toContain("ViennaRNA is not available (ModuleNotFoundError: No module named 'RNA').");
    expect(body.textContent!.replace(/\s+/g, " ")).toContain(CAUTION);
    expect(within(body).getByText("2 of 546 shown")).toBeTruthy();
    expect(runs(calls, "run_rna_structure")).toBe(1);
    expect(runs(calls, "run_rna")).toBe(1);
  });

  it("shows only the sentence and the reason when folding is unavailable, with the guide's lead-in", async () => {
    attach();
    session.selected = record();
    render(RnaView);
    await screen.findByTestId("rna-source");
    await fireEvent.click(screen.getByRole("tab", { name: "Secondary Structure (ViennaRNA)" }));
    const body = await screen.findByTestId("rna-structure");
    await waitFor(() => expect(body.textContent).toContain(SENTENCE));
    expect(body.textContent).not.toContain("Not an experimentally determined structure.");
    expect(body.textContent).toContain("From the user guide (terminal version):");
    // The engine's 1-based positions are shown as they are.
    expect(within(body).getByText("141–163")).toBeTruthy();
  });

  it("after a cancelled RNA run the tab is still reachable: sentence and reason, and 'Run the RNA analysis' with the form's settings", async () => {
    let cancel = true;
    const calls = attach({
      rnaRuns: async (n) => {
        if (cancel) {
          cancel = false;
          throw new EngineError("cancelled", "Cancelled");
        }
        return view("rna", `rna-${n}`, rnaData());
      },
    });
    session.selected = record();
    render(RnaView);
    await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    await fireEvent.input(screen.getByLabelText("Profile window (nt)"), { target: { value: "40" } });
    await fireEvent.click(screen.getByRole("tab", { name: "Secondary Structure (ViennaRNA)" }));
    const body = await screen.findByTestId("rna-structure");
    await waitFor(() => expect(body.textContent).toContain(SENTENCE));
    expect(body.textContent).toContain("ViennaRNA is not available");
    expect(runs(calls, "run_rna")).toBe(1);
    expect(within(body).queryByText(/of 546 shown/)).toBeNull();
    await fireEvent.click(within(body).getByRole("button", { name: "Run the RNA analysis" }));
    await waitFor(() => expect(runs(calls, "run_rna")).toBe(2));
    expect(calls.filter((c) => c.fn === "run_rna").at(-1)?.args).toEqual({ profile_window: 40, profile_step: 1 });
    expect(await screen.findByText("2 of 546 shown")).toBeTruthy();
  });

  it("an invalid form never runs the analysis silently with defaults: a NOTE points at the field", async () => {
    const calls = attach();
    session.selected = record();
    render(RnaView);
    await screen.findByTestId("rna-source");
    await fireEvent.input(screen.getByLabelText("Profile step (nt)"), { target: { value: "0" } });
    await session.selectOrf("--3:1625-2485");
    const note = await screen.findByText("Enter whole numbers of at least 1.");
    expect(note.closest(".notice")?.textContent).toContain("NOTE");
    expect(screen.getByLabelText("Profile step (nt)").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Profile step (nt)").getAttribute("aria-describedby")).toBe(note.closest(".notice")?.id);
    expect(runs(calls, "run_rna")).toBe(1);
  });

  it("a blocked run shows an idle frame (no job, no Cancel) until a run really starts", async () => {
    const calls = attach();
    session.selected = record();
    render(RnaView);
    await screen.findByTestId("rna-source");
    await fireEvent.input(screen.getByLabelText("Profile step (nt)"), { target: { value: "0" } });
    await session.selectOrf("--3:1625-2485");
    await screen.findByText("Enter whole numbers of at least 1.");
    await fireEvent.input(screen.getByLabelText("Profile step (nt)"), { target: { value: "2" } });
    expect(screen.queryByText("Enter whole numbers of at least 1.")).toBeNull();
    expect(screen.queryByTestId("module-job")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(runs(calls, "run_rna")).toBe(1);
    await fireEvent.submit(screen.getByRole("form", { name: "RNA settings" }));
    await waitFor(() => expect(runs(calls, "run_rna")).toBe(2));
    expect(await screen.findByTestId("rna-source")).toBeTruthy();
  });

  it("tabs whose panel is not in the document carry no aria-controls", async () => {
    attach({ rnaRuns: async () => { throw new EngineError("cancelled", "Cancelled"); } });
    session.selected = record();
    render(RnaView);
    await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.every((t) => !t.hasAttribute("aria-controls"))).toBe(true);
    await fireEvent.click(screen.getByRole("tab", { name: "Secondary Structure (ViennaRNA)" }));
    await screen.findByTestId("rna-structure");
    expect(screen.getByRole("tab", { name: "Secondary Structure (ViennaRNA)" }).getAttribute("aria-controls")).toBe("panel-structure");
    expect(screen.getByRole("tab", { name: "RNA Overview" }).hasAttribute("aria-controls")).toBe(false);
  });
});

describe("RNA Sequence tab", () => {
  it("shows 50 lines of 60 nt per window, with Previous and Next through text_window", async () => {
    const windows: Record<string, unknown>[] = [];
    session.attach({
      async call(fn: string, args: Record<string, unknown> = {}) {
        if (fn === "run_rna") return view("rna", "rna-1", rnaData({ rna: { total: 7000, first: "A".repeat(500), preview: "A..." }, length: 7000 }));
        if (fn === "text_window") {
          windows.push(args);
          const start = args.start as number;
          const length = Math.min(args.length as number, 7000 - start);
          return { start, text: (start === 0 ? "C" : "G").repeat(length), total_length: 7000 };
        }
        return {};
      },
      cancel: async () => undefined,
      setRestoreState: () => undefined,
    });
    session.selected = record();
    render(RnaView);
    await screen.findByTestId("rna-source");
    await fireEvent.click(screen.getByRole("tab", { name: "RNA Sequence" }));
    expect(await screen.findByText("Showing 1–3,000 of 7,000 nt")).toBeTruthy();
    expect(document.querySelectorAll("[data-line]")).toHaveLength(50);
    expect(windows[0]).toEqual({ result_id: "rna-1", field: "rna", start: 0, length: 3000 });
    expect((screen.getByRole("button", { name: "Previous window" }) as HTMLButtonElement).disabled).toBe(true);
    await fireEvent.click(screen.getByRole("button", { name: "Next window" }));
    expect(await screen.findByText("Showing 3,001–6,000 of 7,000 nt")).toBeTruthy();
    expect(document.querySelector('[data-line="0"] .rng')?.textContent).toBe("3,001–3,060");
    await fireEvent.click(screen.getByRole("button", { name: "Next window" }));
    expect(await screen.findByText("Showing 6,001–7,000 of 7,000 nt")).toBeTruthy();
    expect(document.querySelectorAll("[data-line]")).toHaveLength(17);
    expect(document.querySelector('[data-line="16"] .rng')?.textContent).toBe("6,961–7,000");
    expect((screen.getByRole("button", { name: "Next window" }) as HTMLButtonElement).disabled).toBe(true);
    // Go to a position: the window that holds it.
    await fireEvent.input(screen.getByLabelText("Go to position"), { target: { value: "4500" } });
    await fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(await screen.findByText("Showing 3,001–6,000 of 7,000 nt")).toBeTruthy();
  });
});
