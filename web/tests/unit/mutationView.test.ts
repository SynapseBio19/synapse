// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { formatFixed } from "../../src/app/format/numbers";
import { resetMutationState } from "../../src/app/modules/mutation/mutationState.svelte";
import { perKb, ratioText, signedBp } from "../../src/app/modules/mutation/mutationFormat";
import MutationVariantView from "../../src/app/modules/mutation/MutationVariantView.svelte";
import SelfTest from "../../src/app/modules/mutation/SelfTest.svelte";
import { session, type RecordInfo, type ResultView } from "../../src/app/state/session.svelte";
import fixture from "./mutation-engine-fixture.json";

// The bridge's own mutation views for data/examples/dna.fasta (gen_mutation_fixture.py); every expected value below is
// read from them, never typed.
type Key = "missense" | "transitions" | "insertion" | "compound" | "identical";
interface Entry {
  compare: ResultView;
  hgvs: Record<string, { c: string; p: string | null }>;
  report: string;
  report_id: string;
  coding?: ResultView;
  coded_report?: string;
}
const FIXTURE = fixture as unknown as Record<Key, Entry> & { selfTest: { tests: { name: string; passed: boolean }[]; passed: number; total: number } };

const record = (over: Partial<RecordInfo> = {}): RecordInfo => ({
  index: 0, identifier: "TEST_8_REFERENCE", description: "", length: 99, topology: "linear", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-0",
  source_name: "dna.fasta", ...over,
});
const RECORDS = [
  record(),
  record({ index: 1, identifier: "TEST_8_SNP_SYNONYMOUS", sha256: "sha-1" }),
  record({ index: 2, identifier: "TEST_8_SNP_MISSENSE", sha256: "sha-2" }),
  record({ index: 3, identifier: "TEST_8_AMBIGUOUS", alphabet: "", type_evidence: "AMBIGUOUS", sha256: "sha-3" }),
  record({ index: 4, identifier: "prot", alphabet: "PROTEIN", length: 70, sha256: "sha-4" }),
];

afterEach(() => {
  cleanup();
  resetMutationState();
  session.attach(null);
  session.records = [];
  session.selected = null;
  session.selectedOrf = null;
  session.results = {};
  session.runStatus = {};
  session.notices = [];
});

type Answer = (n: number, args: Record<string, unknown>) => Promise<unknown>;

/** A session whose engine answers with the fixture; `variant` says which comparison `run_mutation` returns. */
function attach(variant: Key = "missense", answers: Record<string, Answer> = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const counts: Record<string, number> = {};
  const entry = FIXTURE[variant];
  const text = new Map<string, string>();
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      counts[fn] = (counts[fn] ?? 0) + 1;
      if (answers[fn]) return answers[fn](counts[fn], args);
      if (fn === "run_mutation") return { ...structuredClone(entry.compare), result_id: `mutation-${counts[fn]}` };
      if (fn === "run_coding") return { ...structuredClone(FIXTURE.missense.coding), result_id: `mutation_coding-${counts[fn]}` };
      if (fn === "mutation_report") {
        const coded = calls.some((c) => c.fn === "run_coding");
        const body = coded && entry.coded_report ? entry.coded_report : entry.report;
        text.set(`report-${counts[fn]}`, body);
        return { result_id: `report-${counts[fn]}`, text: { total: body.length, first: body.slice(0, 500) } };
      }
      if (fn === "text_window") {
        // The alignment rows of the comparison (short enough in the fixture to be whole in `first`), else a report text.
        const row = (entry.compare.data as any)[args.field as string];
        const body = row ? (row.first as string) : (text.get(args.result_id as string) ?? "");
        const start = args.start as number;
        return { start, text: body.slice(start, start + (args.length as number)), total_length: body.length };
      }
      if (fn === "mutation_self_test") return FIXTURE.selfTest;
      if (fn === "page") return { items: [], total: 0 };
      if (fn === "session_state") return { records: RECORDS.length, selected_orf_key: null, params: {} };
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.records = RECORDS;
  session.selected = RECORDS[0];
  return calls;
}

async function openCompare() {
  render(MutationVariantView);
  return screen.findByRole("form", { name: "Mutation settings" });
}

async function compare(variantIndex = "2") {
  const form = await openCompare();
  await fireEvent.change(within(form).getByLabelText("Variant"), { target: { value: variantIndex } });
  await fireEvent.click(within(form).getByRole("button", { name: "Compare sequences" }));
  await screen.findByRole("table", { name: "Mutations" });
  return form;
}

describe("number formats (the terminal's)", () => {
  it("writes an infinite ratio as inf, a missing one as N/A and a finite one with 3 decimals", () => {
    expect(ratioText("Infinity")).toBe("inf");
    expect(ratioText(Infinity)).toBe("inf");
    expect(ratioText(null)).toBe("N/A");
    expect(ratioText(0)).toBe("0.000");
    expect(ratioText(2)).toBe("2.000");
    expect(ratioText(1 / 3)).toBe("0.333");
  });

  it("writes the net length as +d bp and the density with 2 decimals per kb", () => {
    expect(signedBp(0)).toBe("+0 bp");
    expect(signedBp(3)).toBe("+3 bp");
    expect(signedBp(-1)).toBe("-1 bp");
    expect(signedBp(1234)).toBe("+1,234 bp");
    expect(perKb(10.101010101010102)).toBe("10.10/kb");
    expect(perKb(0)).toBe("0.00/kb");
  });

  it("the engine's view carries the HGVS text of every mutation, equal to its own functions", () => {
    for (const key of ["missense", "insertion", "compound", "identical"] as Key[]) {
      const items = (FIXTURE[key].compare.data as any).mutations.first;
      const expected = FIXTURE[key].hgvs;
      expect(items.map((m: any) => String(m.mutation_id))).toEqual(Object.keys(expected));
      for (const m of items) {
        expect(m.hgvs_c).toBe(expected[String(m.mutation_id)].c);
        expect(m.hgvs_p).toBe(expected[String(m.mutation_id)].p);
      }
    }
    // The protein text keeps its parentheses, exactly as the engine writes it.
    expect(FIXTURE.missense.hgvs["1"].p).toMatch(/^p\.\(.+\)$/);
  });
});

describe("Self-test list", () => {
  it("shows [PASS] / [FAIL] per test and the engine's N/N line", () => {
    const tests = [{ name: "alpha", passed: true }, { name: "beta", passed: false }];
    render(SelfTest, { tests, passed: 1, total: 2 });
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent?.trim());
    expect(rows).toEqual(["[PASS] alpha", "[FAIL] beta"]);
    expect(screen.getByText("1/2 tests passed.")).toBeTruthy();
  });
});

describe("Mutation & variants", () => {
  it("opens on Mutation Analysis with the terminal's five tabs; Variant Analysis shows the variant menu", async () => {
    attach();
    render(MutationVariantView);
    const mutation = await screen.findByRole("button", { name: "Mutation Analysis" });
    const variant = screen.getByRole("button", { name: "Variant Analysis" });
    expect(mutation.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Compare Sequences", "Mutation Statistics", "Coding Consequence Analysis", "Mutation Report", "Self-Test",
    ]);
    await fireEvent.click(variant);
    expect(screen.queryByText("Available in a coming version of the web app")).toBeNull();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)[0]).toBe("Load VCF");
  });

  it("lists every record: protein is disabled with the reason, the reference is the selected record", async () => {
    attach();
    const form = await openCompare();
    const reference = within(form).getByLabelText("Reference") as HTMLSelectElement;
    const variant = within(form).getByLabelText("Variant") as HTMLSelectElement;
    expect([...variant.options].map((o) => o.disabled)).toEqual([false, false, false, false, true]);
    expect(variant.options[4].textContent).toContain("Protein: the comparison needs DNA or RNA");
    expect(reference.value).toBe("0");
    expect(variant.value).toBe("1");
  });

  it("Compare sequences shows the engine's cards, mutation table with HGVS c. and p., and the alignment", async () => {
    const calls = attach("missense");
    await compare("2");
    expect(calls.find((c) => c.fn === "run_mutation")!.args).toEqual({ reference_index: 0, variant_index: 2 });
    const data = FIXTURE.missense.compare.data as any;
    expect(screen.getByText("Total mutations").nextElementSibling?.textContent).toBe(String(data.mutations.total));
    expect(screen.getByText("Alignment identity").nextElementSibling?.textContent).toBe(`${formatFixed(data.identity_percent, 2)} %`);
    expect(screen.getByText("Sequence similarity").nextElementSibling?.textContent).toBe(`${formatFixed(data.sequence_similarity_percent, 2)} %`);
    const table = screen.getByRole("table", { name: "Mutations" });
    const row = within(table).getAllByRole("row")[1];
    const mutation = data.mutations.first[0];
    expect(row.textContent).toContain(mutation.mutation_type);
    expect(row.textContent).toContain(String(mutation.position));
    expect(row.textContent).toContain(FIXTURE.missense.hgvs["1"].c);
    expect(row.textContent).toContain(FIXTURE.missense.hgvs["1"].p!);
    expect(row.textContent).toContain(mutation.effect);
    // The alignment rows are read through text_window.
    await waitFor(() => expect(calls.some((c) => c.fn === "text_window" && c.args.field === "aligned_reference")).toBe(true));
    expect((await screen.findAllByText(data.aligned_variant.first.slice(0, 60))).length).toBeGreaterThan(0);
  });

  it("Mutation Statistics lists the terminal's 16 fields; inf, N/A and 3 decimals", async () => {
    attach("transitions");
    await compare("5");
    await fireEvent.click(screen.getByRole("tab", { name: "Mutation Statistics" }));
    const labels = [...document.querySelectorAll("#panel-statistics dt")].map((e) => e.textContent);
    expect(labels).toEqual([
      "Total mutations", "Alignment identity", "Sequence similarity", "SNPs", "Insertions", "Deletions", "Transitions",
      "Transversions", "Ti/Tv ratio", "Net length change", "Mutation density", "Synonymous", "Missense", "Nonsense",
      "Frameshifts", "In-frame indels",
    ]);
    const value = (label: string) => [...document.querySelectorAll("#panel-statistics dt")].find((e) => e.textContent === label)!.nextElementSibling!.textContent;
    const s = (FIXTURE.transitions.compare.data as any).statistics;
    expect(s.transition_transversion_ratio).toBe("Infinity");
    expect(value("Ti/Tv ratio")).toBe("inf");
    expect(value("Transitions")).toBe(String(s.transitions));
    expect(value("Net length change")).toBe("+0 bp");
    expect(value("Mutation density")).toBe(perKb(s.mutation_density_per_kb));
  });

  it("a comparison without a ratio shows N/A", async () => {
    attach("insertion");
    await compare("7");
    await fireEvent.click(screen.getByRole("tab", { name: "Mutation Statistics" }));
    const dt = [...document.querySelectorAll("#panel-statistics dt")].find((e) => e.textContent === "Ti/Tv ratio")!;
    expect(dt.nextElementSibling!.textContent).toBe("N/A");
  });

  it("a comparison without mutations says so", async () => {
    attach("identical");
    const form = await openCompare();
    await fireEvent.change(within(form).getByLabelText("Variant"), { target: { value: "0" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Compare sequences" }));
    expect(await screen.findByText("No mutations detected.")).toBeTruthy();
  });

  it("Coding Consequence Analysis shows the engine's counts, proteins and frame warnings", async () => {
    const calls = attach("missense");
    await compare("2");
    await fireEvent.click(screen.getByRole("tab", { name: "Coding Consequence Analysis" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Run coding analysis" }));
    const coding = (FIXTURE.missense.coding!.data as any);
    await waitFor(() => expect(document.querySelector("#panel-coding dl")).not.toBeNull());
    expect(calls.find((c) => c.fn === "run_coding")!.args).toEqual({ use_selected_orf: false, reference_cds: null, variant_cds: null });
    const panel = document.querySelector("#panel-coding")!;
    const value = (label: string) => [...panel.querySelectorAll("dt")].find((e) => e.textContent === label)!.nextElementSibling!.textContent;
    expect(value("Reference protein")).toBe(coding.coding.reference_protein);
    expect(value("Variant protein")).toBe(coding.coding.alternative_protein);
    expect(value("Missense")).toBe(String(coding.coding.missense_count));
    expect(value("Frameshift")).toBe("NO");
    for (const warning of coding.frame_warnings) expect(panel.textContent).toContain(`Coding frame assumption: ${warning}`);
    // Without a selected ORF there is no "use the ORF" choice.
    expect(screen.queryByLabelText("Use the selected ORF as CDS")).toBeNull();
  });

  it("offers the selected ORF as the CDS only when the reference is the selected record and an ORF is selected", async () => {
    const calls = attach("missense");
    session.selectedOrf = {
      key: "orf-1", rank: 1, strand: "+", frame: 1, start: 0, stop: 99, length: 99, protein_length: 32, genetic_code: 1,
      status: "complete",
    };
    await compare("2");
    await fireEvent.click(screen.getByRole("tab", { name: "Coding Consequence Analysis" }));
    const box = (await screen.findByLabelText("Use the selected ORF as CDS")) as HTMLInputElement;
    expect(box.checked).toBe(true);
    await fireEvent.click(screen.getByRole("button", { name: "Run coding analysis" }));
    await waitFor(() => expect(calls.some((c) => c.fn === "run_coding")).toBe(true));
    expect(calls.find((c) => c.fn === "run_coding")!.args.use_selected_orf).toBe(true);
  });

  it("a coding run that read the selected ORF is hidden when another ORF is selected, with an ORF note; the report leaves it out and says so", async () => {
    const calls = attach("missense");
    const orf = (key: string) => ({
      key, rank: 1, strand: "+", frame: 1, start: 0, stop: 99, length: 99, protein_length: 32, genetic_code: 1, status: "complete",
    });
    session.selectedOrf = orf("orf-1");
    await compare("2");
    await fireEvent.click(screen.getByRole("tab", { name: "Coding Consequence Analysis" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Run coding analysis" }));
    await waitFor(() => expect(document.querySelector("#panel-coding dl")).not.toBeNull());
    expect(screen.queryByTestId("coding-orf-changed")).toBeNull();
    session.selectedOrf = orf("orf-2");
    const note = await screen.findByTestId("coding-orf-changed");
    expect(note.textContent).toBe("The selected ORF changed since the last run. Run again to apply it.");
    expect(document.querySelector("#panel-coding dl")).toBeNull();
    await fireEvent.click(screen.getByRole("tab", { name: "Mutation Report" }));
    await screen.findByTestId("mutation-report-text");
    expect(calls.filter((c) => c.fn === "mutation_report").at(-1)!.args).toEqual({ include_coding: false });
    expect(document.querySelector("#panel-report")!.textContent).toContain("The coding analysis is not part of this report");
  });

  it("Mutation Report shows the engine's text with the global alignment", async () => {
    attach("missense");
    await compare("2");
    await fireEvent.click(screen.getByRole("tab", { name: "Mutation Report" }));
    const pre = await screen.findByTestId("mutation-report-text");
    await waitFor(() => expect(pre.textContent).toBe(FIXTURE.missense.report));
    expect(pre.textContent).toContain("GLOBAL ALIGNMENT");
  });

  it("Self-Test runs the engine's tests and shows its N/N line", async () => {
    const calls = attach();
    render(MutationVariantView);
    await fireEvent.click(await screen.findByRole("tab", { name: "Self-Test" }));
    await fireEvent.click(screen.getByRole("button", { name: "Run self-test" }));
    const total = FIXTURE.selfTest.total;
    expect(await screen.findByText(`${FIXTURE.selfTest.passed}/${total} tests passed.`)).toBeTruthy();
    expect(calls.some((c) => c.fn === "mutation_self_test")).toBe(true);
    expect(screen.getAllByRole("listitem")).toHaveLength(total);
    expect(screen.getByText(`[PASS] ${FIXTURE.selfTest.tests[0].name}`)).toBeTruthy();
  });

  it("a record without a determined type: the engine's error stays and the page points to Declare the type", async () => {
    const message = "Sequence comparison (variant) needs a DNA or RNA sequence, and this sequence's type cannot be determined: declare the sequence type.";
    attach("missense", {
      run_mutation: async () => { throw Object.assign(new Error(message), { kind: "input" }); },
    });
    const form = await openCompare();
    await fireEvent.change(within(form).getByLabelText("Variant"), { target: { value: "3" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Compare sequences" }));
    await waitFor(() => expect(session.notices.some((n) => n.level === "error" && n.text === message)).toBe(true));
    const note = await screen.findByTestId("declare-hint");
    expect(note.textContent).toContain("Declare the type");
    expect(note.textContent).toContain("TEST_8_AMBIGUOUS");
  });

  it("a cancelled run shows the NOTE and Run again", async () => {
    let first = true;
    const calls = attach("missense", {
      run_mutation: async (n) => {
        if (first) {
          first = false;
          throw Object.assign(new Error("cancelled"), { kind: "cancelled" });
        }
        return { ...structuredClone(FIXTURE.missense.compare), result_id: `mutation-${n}` };
      },
    });
    const form = await openCompare();
    await fireEvent.click(within(form).getByRole("button", { name: "Compare sequences" }));
    expect(await screen.findByText("Cancelled. Run the analysis again when you are ready.")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    await screen.findByRole("table", { name: "Mutations" });
    expect(calls.filter((c) => c.fn === "run_mutation").map((c) => c.args)).toEqual([
      { reference_index: 0, variant_index: 1 }, { reference_index: 0, variant_index: 1 },
    ]);
  });

  it("a result is current for the exact two records it ran with (R16)", async () => {
    attach("missense");
    await compare("2");
    const params = { reference_index: 0, variant_index: 2 };
    expect(session.hasCurrent("mutation", params)).toBe(true);
    // Another sequence under the same index (another record loaded in its place) makes the result stale.
    session.records = session.records.map((r) => (r.index === 2 ? { ...r, sha256: "changed" } : r));
    expect(session.hasCurrent("mutation", params)).toBe(false);
    session.records = session.records.map((r) => (r.index === 2 ? { ...r, sha256: "sha-2" } : r));
    expect(session.hasCurrent("mutation", params)).toBe(true);
    session.records = session.records.map((r) => (r.index === 0 ? { ...r, sha256: "changed" } : r));
    expect(session.hasCurrent("mutation", params)).toBe(false);
  });
});
