// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import RestrictionView from "../../src/app/modules/restriction/RestrictionView.svelte";
import { resetRestrictionState } from "../../src/app/modules/restriction/restrictionState.svelte";
import { EngineError } from "../../src/app/engine/protocol";
import { session, type RecordInfo, type ResultView } from "../../src/app/state/session.svelte";
import fixture from "./cloning-engine-fixture.json";
import { ENZYMES } from "./restrictionFixture";

// The bridge's own cloning views for the rendered-menu vector and insert (gen_cloning_fixture.py).
type Kind = "planner" | "design" | "evaluation" | "invalid" | "none";
const FIXTURE = fixture as unknown as Record<Kind, Pick<ResultView, "parameters" | "warnings" | "limitations" | "input_description" | "data">>;

function view(module: string, id: string, kind: Kind): ResultView {
  const run = structuredClone(FIXTURE[kind]);
  return {
    ...run, result_id: id, module, input_sha256: "b".repeat(64), synapse_version: "1.0", python_version: "3.14",
    created_at: "2026-12-01T10:00:00+00:00",
  };
}

const record = (over: Partial<RecordInfo> = {}): RecordInfo => ({
  index: 0, identifier: "vec", description: "", length: 912, topology: "linear", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-vec",
  source_name: "pair.fasta", ...over,
});
const RECORDS = [
  record(),
  record({ index: 1, identifier: "ins", length: 252, sha256: "sha-ins" }),
  record({ index: 2, identifier: "mrna", alphabet: "RNA", type_evidence: "PROBABLE", sha256: "sha-rna" }),
  record({ index: 3, identifier: "prot", alphabet: "PROTEIN", length: 70, sha256: "sha-prot" }),
];

afterEach(() => {
  cleanup();
  resetRestrictionState();
  session.attach(null);
  session.records = [];
  session.selected = null;
  session.results = {};
  session.runStatus = {};
  session.notices = [];
});

function attach(answers: Partial<Record<string, (n: number, args: Record<string, unknown>) => Promise<unknown>>> = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const counts: Record<string, number> = {};
  const kinds: Record<string, Kind> = { run_cloning: "planner", run_cloning_design: "design", run_cloning_evaluation: "evaluation" };
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      if (fn === "enzymes") return ENZYMES;
      if (fn in kinds) {
        counts[fn] = (counts[fn] ?? 0) + 1;
        if (answers[fn]) return answers[fn]!(counts[fn], args);
        const result = view(fn.replace("run_", ""), `${fn}-${counts[fn]}`, kinds[fn]);
        if (fn === "run_cloning") {
          // The engine reports the count it was asked for and lists that many strategies.
          result.parameters.top_n = args.top_n;
          (result.data as any).strategies.first = (result.data as any).strategies.first.slice(0, args.top_n as number);
        }
        return result;
      }
      if (fn === "page") return { items: [], total: 0 };
      if (fn === "session_state") return { records: 4, selected_orf_key: null, params: {} };
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.records = RECORDS;
  session.selected = RECORDS[0];
  return calls;
}

async function openCloning() {
  render(RestrictionView);
  await fireEvent.click(await screen.findByRole("tab", { name: "Cloning Analysis" }));
  const form = await screen.findByRole("form", { name: "Cloning settings" });
  // The enzyme database arrives from the engine.
  await waitFor(() => expect(form.querySelectorAll("datalist option").length).toBeGreaterThan(0));
  return form;
}

describe("Cloning Analysis", () => {
  it("lists every record; RNA and protein are disabled with the reason; the defaults are the first two DNA records", async () => {
    attach();
    const form = await openCloning();
    const vector = within(form).getByLabelText("Vector") as HTMLSelectElement;
    const options = [...vector.options];
    expect(options.map((o) => o.disabled)).toEqual([false, false, true, true]);
    expect(options[2].textContent).toContain("RNA: restriction enzymes cut DNA");
    expect(options[3].textContent).toContain("Protein: restriction enzymes cut DNA");
    expect(vector.value).toBe("0");
    expect((within(form).getByLabelText("Insert") as HTMLSelectElement).value).toBe("1");
  });

  it("Find best strategy asks the engine for one strategy and shows its enzymes, score, ends and the limitation line", async () => {
    const calls = attach();
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("button", { name: "Find best strategy" }));
    const best = await screen.findByTestId("best-strategy");
    expect(calls.filter((c) => c.fn === "run_cloning").map((c) => c.args)).toEqual([{ vector_index: 0, insert_index: 1, top_n: 1 }]);
    const b = (FIXTURE.planner.data as any).best;
    expect(within(best).getByTestId("strategy-enzymes").textContent)
      .toBe(`Vector ${b.vector.left.enzyme} + ${b.vector.right.enzyme} · Insert ${b.insert.left.enzyme} + ${b.insert.right.enzyme}`);
    expect(within(best).getByTestId("strategy-score").textContent).toBe(`${b.score.score}/${b.score.maximum} ${b.score.category}`);
    expect(best.textContent).toContain(b.strategy.status);
    expect(best.textContent).toContain(b.junctions.left.mechanism);
    expect(screen.getByTestId("cloning-limitation").textContent).toBe(FIXTURE.planner.limitations.join(" "));
    // The count was one: no ranked list.
    expect(screen.queryByTestId("strategy-list")).toBeNull();
  });

  it("Show top strategies uses the engine default of five and lists the strategies as ranked", async () => {
    const calls = attach();
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("button", { name: "Show top strategies" }));
    const list = await screen.findByTestId("strategy-list");
    expect(calls.find((c) => c.fn === "run_cloning")!.args).toEqual({ vector_index: 0, insert_index: 1, top_n: 5 });
    const ranked = (FIXTURE.planner.data as any).strategies.first;
    expect(within(list).getAllByRole("listitem")).toHaveLength(ranked.length);
    expect(within(list).getAllByTestId("strategy-score").map((e) => e.textContent))
      .toEqual(ranked.map((s: any) => `${s.score.score}/${s.score.maximum} ${s.score.category}`));
  });

  it("a number that is not a positive integer is refused as the terminal refuses it", async () => {
    const calls = attach();
    const form = await openCloning();
    await fireEvent.input(within(form).getByLabelText("Number of strategies to display"), { target: { value: "0" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Show top strategies" }));
    expect(await within(form).findByText("Please enter a number from 1 to 100.")).toBeTruthy();
    expect(calls.some((c) => c.fn === "run_cloning")).toBe(false);
  });

  it("the insert must be another record than the vector", async () => {
    const calls = attach();
    const form = await openCloning();
    await fireEvent.change(within(form).getByLabelText("Insert"), { target: { value: "0" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Find best strategy" }));
    expect(await within(form).findByText("The insert must be another record than the vector.")).toBeTruthy();
    expect(calls.some((c) => c.fn === "run_cloning")).toBe(false);
  });

  it("a planner without a strategy shows the engine's reason, recommendations and site diagnostics", async () => {
    attach({ run_cloning: async (n) => view("cloning", `cloning-${n}`, "none") });
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("button", { name: "Find best strategy" }));
    const data = FIXTURE.none.data as any;
    expect(await screen.findByText(data.diagnostics.primary_reason)).toBeTruthy();
    expect(screen.getByText(data.diagnostics.recommendations[0])).toBeTruthy();
    const table = screen.getByRole("table", { name: "Vector site diagnostics" });
    expect(table.textContent).toContain(data.diagnostics.vector.enzyme_diagnostics[0].status);
    expect(screen.queryByTestId("best-strategy")).toBeNull();
  });

  it("Select enzyme sends the enzyme for vector and insert and shows the junction, ends and score", async () => {
    const calls = attach();
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("radio", { name: "Single-Enzyme Analysis" }));
    await fireEvent.input(within(form).getByLabelText("Enzyme"), { target: { value: "EcoRI" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Select enzyme" }));
    const junction = await screen.findByTestId("cloning-junction");
    expect(calls.find((c) => c.fn === "run_cloning_design")!.args)
      .toEqual({ vector_index: 0, insert_index: 1, vector_enzyme: "EcoRI", insert_enzyme: "EcoRI" });
    const c = (FIXTURE.design.data as any).compatibility;
    expect(junction.textContent).toContain(c.status);
    expect(junction.textContent).toContain(`${c.vector_end} → ${c.insert_end}`);
    expect(junction.textContent).toContain(c.mechanism);
  });

  it("an unknown enzyme is refused with the terminal's wording before any run", async () => {
    const calls = attach();
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("radio", { name: "Single-Enzyme Analysis" }));
    await fireEvent.input(within(form).getByLabelText("Enzyme"), { target: { value: "NotAnEnzyme" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Select enzyme" }));
    expect(await within(form).findByText("Unknown enzyme(s): NotAnEnzyme")).toBeTruthy();
    expect(calls.some((c) => c.fn === "run_cloning_design")).toBe(false);
  });

  it("the two-enzyme analysis shows the engine's invalid architecture status and reason", async () => {
    attach({ run_cloning_evaluation: async (n) => view("cloning_evaluation", `cloning_evaluation-${n}`, "invalid") });
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("radio", { name: "Two-Enzyme Strategy Analysis" }));
    const fields: [string, string][] = [
      ["Vector left enzyme", "EcoRI"], ["Vector right enzyme", "XhoI"], ["Insert left enzyme", "EcoRI"], ["Insert right enzyme", "BamHI"],
    ];
    for (const [label, value] of fields) await fireEvent.input(within(form).getByLabelText(label), { target: { value } });
    await fireEvent.click(within(form).getByRole("button", { name: "Run analysis" }));
    const data = FIXTURE.invalid.data as any;
    expect(await screen.findByText(data.reason)).toBeTruthy();
    expect(screen.getByText(`Status: ${data.status}`)).toBeTruthy();
  });

  it("a cancelled run shows the NOTE and Run again, which runs it with the same settings", async () => {
    let first = true;
    const calls = attach({
      run_cloning: async (n) => {
        if (first) {
          first = false;
          throw new EngineError("cancelled", "Cancelled");
        }
        return view("cloning", `cloning-${n}`, "planner");
      },
    });
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("button", { name: "Find best strategy" }));
    const note = await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    expect(note.closest(".notice")?.textContent).toContain("NOTE");
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(await screen.findByTestId("best-strategy")).toBeTruthy();
    expect(calls.filter((c) => c.fn === "run_cloning").map((c) => c.args)).toEqual([
      { vector_index: 0, insert_index: 1, top_n: 1 }, { vector_index: 0, insert_index: 1, top_n: 1 },
    ]);
  });

  it("a result is current only for the exact settings and the records it read", async () => {
    attach();
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("button", { name: "Find best strategy" }));
    await screen.findByTestId("best-strategy");
    const same = { vector_index: 0, insert_index: 1, top_n: 1 };
    expect(session.hasCurrent("cloning", same)).toBe(true);
    expect(session.hasCurrent("cloning", { ...same, top_n: 5 })).toBe(false);
    expect(session.hasCurrent("cloning", { ...same, vector_index: 1, insert_index: 0 })).toBe(false);
    // The insert's sequence changed (another SHA-256): the result no longer answers.
    session.records = RECORDS.map((r) => (r.index === 1 ? { ...r, sha256: "sha-other" } : r));
    expect(session.hasCurrent("cloning", same)).toBe(false);
  });

  it("a protein record selected: the module opens on the Cloning Analysis tab while two DNA records are loaded", async () => {
    attach();
    session.selected = RECORDS[3];
    render(RestrictionView);
    const form = await screen.findByRole("form", { name: "Cloning settings" });
    expect(screen.getByRole("tab", { name: "Cloning Analysis" }).getAttribute("aria-selected")).toBe("true");
    expect((within(form).getByLabelText("Vector") as HTMLSelectElement).value).toBe("0");
    await fireEvent.click(screen.getByRole("tab", { name: "Restriction Overview" }));
    expect(screen.getByText("The restriction analysis needs a record that is determined to be DNA.")).toBeTruthy();
  });

  it("selecting another record keeps the cloning form and its result", async () => {
    attach();
    const form = await openCloning();
    await fireEvent.click(within(form).getByRole("button", { name: "Find best strategy" }));
    await screen.findByTestId("best-strategy");
    session.selected = RECORDS[1];
    await waitFor(() => expect(screen.getByRole("tab", { name: "Cloning Analysis" }).getAttribute("aria-selected")).toBe("true"));
    expect(screen.getByTestId("best-strategy")).toBeTruthy();
    expect((within(screen.getByRole("form", { name: "Cloning settings" })).getByLabelText("Vector") as HTMLSelectElement).value).toBe("0");
  });

  it("more strategies than the page allows are refused before any run", async () => {
    const calls = attach();
    const form = await openCloning();
    await fireEvent.input(within(form).getByLabelText("Number of strategies to display"), { target: { value: "101" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Show top strategies" }));
    expect(await within(form).findByText("Please enter a number from 1 to 100.")).toBeTruthy();
    expect(calls.some((c) => c.fn === "run_cloning")).toBe(false);
  });

  it("an enzyme list that cannot be loaded is an ERROR, not an endless loading state", async () => {
    attach();
    (session as any).enzymes = null;
    const client = (session as any).client;
    const call = client.call.bind(client);
    client.call = async (fn: string, args: Record<string, unknown>) => {
      if (fn === "enzymes") throw new Error("The engine could not read the enzyme list.");
      return call(fn, args);
    };
    render(RestrictionView);
    await fireEvent.click(await screen.findByRole("tab", { name: "Cloning Analysis" }));
    const form = await screen.findByRole("form", { name: "Cloning settings" });
    const alert = await within(form).findByRole("alert");
    expect(alert.textContent).toContain("ERROR");
    expect(alert.textContent).toContain("The enzyme list could not be loaded.");
  });
});
