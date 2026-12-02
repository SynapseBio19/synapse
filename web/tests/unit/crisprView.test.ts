// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { EngineError } from "../../src/app/engine/protocol";
import { LIMITED_TEXT, TERMINAL_ONLY } from "../../src/app/modules/crispr/crisprFormat";
import { resetCrisprState } from "../../src/app/modules/crispr/crisprState.svelte";
import CrisprView from "../../src/app/modules/crispr/CrisprView.svelte";
import { session, type RecordInfo, type ResultView, type SelectedOrf } from "../../src/app/state/session.svelte";
import fixture from "./crispr-engine-fixture.json";

// The bridge's own CRISPR views for pUC19 (gen_crispr_fixture.py): the whole record, the first ORF, a record without
// a PAM, the engine's systems, and the terminal's own GC and score texts. The candidates' `first` is cut to 30.
type Kind = "design" | "orf" | "none";
const FIXTURE = fixture as unknown as Record<Kind, Pick<ResultView, "parameters" | "warnings" | "limitations" | "input_description" | "data">>;
const SYSTEMS = fixture.systems.systems;
const ORF = fixture.selected as SelectedOrf;
const rows = (fixture.design.data as any).candidates.first as any[];
const en = (n: number) => n.toLocaleString("en-US");

function view(id: string, kind: Kind): ResultView {
  return {
    ...structuredClone(FIXTURE[kind]), result_id: id, module: "crispr", input_sha256: "b".repeat(64), synapse_version: "1.0",
    python_version: "3.14", created_at: "2026-12-02T10:00:00+00:00",
  };
}

const record = (over: Partial<RecordInfo> = {}): RecordInfo => ({
  index: 0, identifier: "pUC19", description: "", length: 2686, topology: "circular", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-puc",
  source_name: "pUC19.fasta", ...over,
});
const PUC = record();

afterEach(() => {
  cleanup();
  resetCrisprState();
  session.attach(null);
  session.records = [];
  session.selected = null;
  session.selectedOrf = null;
  session.results = {};
  session.runStatus = {};
  session.notices = [];
});

type Answers = Partial<Record<string, (n: number, args: Record<string, unknown>) => Promise<unknown>>>;

function attach(answers: Answers = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const counts: Record<string, number> = {};
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      counts[fn] = (counts[fn] ?? 0) + 1;
      if (answers[fn]) return answers[fn]!(counts[fn], args);
      if (fn === "crispr_systems") return structuredClone(fixture.systems);
      if (fn === "run_crispr") return view(`crispr-${counts[fn]}`, args.use_selected_orf ? "orf" : "design");
      if (fn === "variants_in_binding_sites") return null; // no variants mapped onto the sequence
      if (fn === "page") return { items: [], total: 0 };
      if (fn === "session_state") return { records: 1, selected_orf_key: null, params: {} };
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.records = [PUC];
  session.selected = PUC;
  return calls;
}

async function open() {
  render(CrisprView);
  const form = await screen.findByRole("form", { name: "CRISPR target discovery settings" });
  await waitFor(() => expect((within(form).getByLabelText("CRISPR system") as HTMLSelectElement).disabled).toBe(false));
  return form;
}

async function run() {
  const form = await open();
  await fireEvent.click(within(form).getByRole("button", { name: "Run target discovery" }));
  return form;
}

/** The ranked table: the result of a finished run is on the Guide Analysis & Ranking tab. */
async function ranked() {
  await fireEvent.click(await screen.findByRole("button", { name: "Show ranked guides" }));
  return screen.findByRole("table", { name: "Ranked guide candidates" });
}

describe("CRISPR (Limited) frame", () => {
  it("shows the Limited banner with the exact text, before and above a result", async () => {
    attach();
    await open();
    const exact = "Limited: CRISPR guide design here has no CFD score and no genome-wide off-target search; the off-target search covers only this sequence. Validate guides experimentally.";
    expect(LIMITED_TEXT).toBe(exact);
    expect(screen.getByTestId("limited-banner").textContent).toBe(exact);
    await fireEvent.click(screen.getByRole("button", { name: "Run target discovery" }));
    await ranked();
    const banner = screen.getByTestId("limited-banner");
    expect(banner.textContent).toBe(exact);
    // Above the result table in the document.
    expect(banner.compareDocumentPosition(screen.getByRole("table", { name: "Ranked guide candidates" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByTestId("limited-banner")).toHaveLength(1);
  });

  it("has the terminal's two entries as tabs, the engine's systems and its descriptions, and runs nothing by itself", async () => {
    const calls = attach();
    const form = await open();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Target Discovery", "Guide Analysis & Ranking"]);
    const select = within(form).getByLabelText("CRISPR system") as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(SYSTEMS.map((s: any) => s.name));
    expect(select.value).toBe("SpCas9");
    expect(screen.getByTestId("system-details").textContent).toContain(SYSTEMS[0].description);
    await fireEvent.change(select, { target: { value: "Cas12a" } });
    const cas12a = SYSTEMS.find((s: any) => s.name === "Cas12a");
    expect(screen.getByTestId("system-details").textContent).toContain(cas12a!.description);
    const region = within(form).getByLabelText("Region") as HTMLSelectElement;
    expect([...region.options].map((o) => o.textContent)).toEqual(["Whole record", "Selected ORF"]);
    expect(region.options[1].disabled).toBe(true);
    expect(calls.some((c) => c.fn === "run_crispr")).toBe(false);
    expect(screen.queryByRole("table", { name: "Ranked guide candidates" })).toBeNull();
  });

  it("lists the terminal-only entries by the terminal's own names", async () => {
    attach();
    await open();
    const list = screen.getByRole("heading", { name: "In the terminal version" }).closest("section")!;
    const shown = within(list).getAllByRole("listitem").map((li) => li.querySelector("b")!.textContent);
    expect(shown).toEqual(TERMINAL_ONLY.map((e) => e.name));
    // Each name is one the terminal's menu prints (ui/crispr_menu.py, read only).
    const terminal = readFileSync(resolve(process.cwd(), "../ui/crispr_menu.py"), "utf-8");
    for (const name of shown) expect(terminal).toContain(`'${name}'`);
    // The entries the web app does offer are not in the list.
    for (const offered of ["Target Discovery", "Guide Analysis & Ranking", "CRISPR System", "Supported Systems"]) expect(shown).not.toContain(offered);
  });
});

describe("Target Discovery and ranking", () => {
  it("sends the system and region, and shows the engine's candidates with 1-based positions and the terminal's number texts", async () => {
    const calls = attach();
    await run();
    const table = await ranked();
    expect(calls.find((c) => c.fn === "run_crispr")!.args).toEqual({ system: "SpCas9", use_selected_orf: false });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "#", "ID", "Guide", "PAM", "Strand", "Guide position", "PAM position", "Cut after", "GC", "Rank score", "Flags",
    ]);
    const body = within(table).getAllByRole("row").slice(1);
    expect(body).toHaveLength(rows.length);
    rows.forEach((c, i) => {
      const cells = within(body[i]).getAllByRole("cell").map((cell) => cell.textContent);
      expect(cells).toEqual([
        String(i + 1), c.candidate_id, c.guide, c.pam, c.strand, `${en(c.guide_start)}–${en(c.guide_end)}`,
        `${en(c.pam_start)}–${en(c.pam_end)}`, c.cut_site === c.cut_site_complementary ? en(c.cut_site) : `${en(c.cut_site)} / ${en(c.cut_site_complementary)}`,
        `${fixture.formatted[i].gc}%`, fixture.formatted[i].score, c.flags.length ? c.flags.join(", ") : "None",
      ]);
    });
    const total = (fixture.design.data as any).candidates.total;
    expect(screen.getByText(`${rows.length} of ${en(total)} shown`)).toBeTruthy();
    // The scores are a heuristic: the sentence stands above the table, and there is no CFD or efficacy column.
    expect(screen.getByText(/Score = transparent computational prioritization heuristic\./)).toBeTruthy();
    expect(screen.queryByText(/CFD/, { selector: "th" })).toBeNull();
  });

  it("shows the engine's counts, region and system facts, and the limitation line of the engine", async () => {
    attach();
    await run();
    const data = FIXTURE.design.data as any;
    const facts = await screen.findByTestId("discovery-facts");
    expect(facts.textContent).toContain(`${data.sequence_name} (${en(data.sequence_length)} bp)`);
    expect(facts.textContent).toContain(data.system.cut_model);
    expect(facts.textContent).toContain(data.analysis_metadata.ranking_method);
    expect(screen.getByText("Candidates found").nextElementSibling!.textContent).toBe(en(data.candidate_count));
    expect(screen.getByText("Heuristic quality-pass").nextElementSibling!.textContent).toBe(`${en(data.high_quality_count)}/${en(data.candidate_count)}`);
    for (const text of FIXTURE.design.limitations) expect(screen.getByText(text)).toBeTruthy();
  });

  it("reads the candidates beyond the first through the bridge's page", async () => {
    const more = rows.slice(0, 2).map((c) => ({ ...c, candidate_id: `${c.candidate_id}x` }));
    const calls = attach({ page: async () => ({ items: more, total: (fixture.design.data as any).candidates.total }) });
    await run();
    await ranked();
    await fireEvent.click(screen.getByRole("button", { name: "Show more Ranked guide candidates" }));
    await waitFor(() => expect(within(screen.getByRole("table", { name: "Ranked guide candidates" })).getAllByRole("row").length).toBe(1 + rows.length + more.length));
    expect(calls.find((c) => c.fn === "page")!.args).toMatchObject({ result_id: "crispr-1", field: "candidates", offset: rows.length });
  });

  it("the engine's answer for a record without a PAM is no candidate, with its warnings", async () => {
    attach({ run_crispr: async (n) => view(`crispr-${n}`, "none") });
    await run();
    expect(await screen.findAllByText("Candidates found")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Show ranked guides" }));
    expect(await screen.findByText("No candidates.")).toBeTruthy();
    for (const text of FIXTURE.none.warnings) expect(screen.getByText(text)).toBeTruthy();
  });

  it("asks for Target Discovery first on the ranking tab", async () => {
    attach();
    await open();
    await fireEvent.click(screen.getByRole("tab", { name: "Guide Analysis & Ranking" }));
    expect(screen.getByText("Run Target Discovery first.")).toBeTruthy();
  });

  it("a cancelled run shows the NOTE and Run again", async () => {
    let first = true;
    const calls = attach({
      run_crispr: async (n) => {
        if (first) { first = false; throw new EngineError("cancelled", "Cancelled"); }
        return view(`crispr-${n}`, "design");
      },
    });
    await run();
    const note = await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    expect(note.closest(".notice")?.textContent).toContain("NOTE");
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(await ranked()).toBeTruthy();
    const sent = calls.filter((c) => c.fn === "run_crispr").map((c) => c.args);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });

  it("an engine refusal (an RNA or protein record) reaches the user as the engine's notice, and Run again is offered", async () => {
    const message = "CRISPR guide design needs a DNA sequence.";
    attach({ run_crispr: async () => { throw new EngineError("input", message); } });
    await run();
    expect(await screen.findByRole("button", { name: "Run again" })).toBeTruthy();
    await waitFor(() => expect(session.notices.some((n) => n.text.includes(message))).toBe(true));
  });
});

describe("Currency (R16) and region", () => {
  it("a result is current only for its settings and record; a changed form is announced", async () => {
    attach();
    await run();
    await screen.findByRole("button", { name: "Show ranked guides" });
    const same = { system: "SpCas9", use_selected_orf: false };
    expect(session.hasCurrent("crispr", same)).toBe(true);
    expect(session.hasCurrent("crispr", { ...same, system: "Cas12a" })).toBe(false);
    // The finished run draws the form anew.
    await fireEvent.click(screen.getByRole("tab", { name: "Target Discovery" }));
    await fireEvent.change(screen.getByLabelText("CRISPR system"), { target: { value: "SaCas9" } });
    expect(await screen.findByText("Settings changed since the last run. Run again to apply them.")).toBeTruthy();
    session.selected = { ...PUC, sha256: "sha-other" };
    expect(session.hasCurrent("crispr", same)).toBe(false);
  });

  it("the selected ORF is an option once selected; the run sends it, and another ORF makes the result stale", async () => {
    const calls = attach();
    session.selectedOrf = ORF;
    const form = await open();
    const region = within(form).getByLabelText("Region") as HTMLSelectElement;
    expect(region.options[1].disabled).toBe(false);
    await fireEvent.change(region, { target: { value: "orf" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Run target discovery" }));
    await screen.findByRole("button", { name: "Show ranked guides" });
    expect(calls.find((c) => c.fn === "run_crispr")!.args).toEqual({ system: "SpCas9", use_selected_orf: true });
    expect((fixture.orf.data as any).region.feature_type).toBe("ORF");
    expect(screen.getAllByText("Target region")[0].nextElementSibling!.textContent).toBe(
      `${en((fixture.orf.data as any).region.start)}–${en((fixture.orf.data as any).region.end)}`);
    // Another ORF: the result no longer answers.
    session.selectedOrf = { ...ORF, key: "other", genetic_code: 11 };
    expect(await screen.findByText("The selected ORF changed since the last run. Run again to apply it.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show ranked guides" })).toBeNull();
  });

  it("the ORF region without a selected ORF is refused before any run", async () => {
    const calls = attach();
    const form = await open();
    const region = within(form).getByLabelText("Region") as HTMLSelectElement;
    // A selection cleared after the choice was made.
    session.selectedOrf = ORF;
    await fireEvent.change(region, { target: { value: "orf" } });
    session.selectedOrf = null;
    await fireEvent.click(within(form).getByRole("button", { name: "Run target discovery" }));
    expect(await screen.findByText("Select an ORF in the ORFs module first, or design on the whole record.")).toBeTruthy();
    expect(calls.some((c) => c.fn === "run_crispr")).toBe(false);
  });
});
