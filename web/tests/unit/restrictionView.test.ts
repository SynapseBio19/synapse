// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import CutMap from "../../src/app/modules/restriction/CutMap.svelte";
import { boxesIntersect } from "../../src/app/modules/restriction/mapLayout";
import RestrictionView from "../../src/app/modules/restriction/RestrictionView.svelte";
import engine from "./restriction-engine-fixture.json";
import { resetRestrictionState } from "../../src/app/modules/restriction/restrictionState.svelte";
import { EngineError } from "../../src/app/engine/protocol";
import { session, type RecordInfo } from "../../src/app/state/session.svelte";
import { ENZYMES, RNA_ERROR, restrictionData, restrictionView, type Kind } from "./restrictionFixture";

afterEach(() => {
  cleanup();
  resetRestrictionState();
  session.attach(null);
  session.selected = null;
  session.results = {};
  session.runStatus = {};
  session.notices = [];
});

const record = (over: Partial<RecordInfo> = {}): RecordInfo => ({
  index: 0, identifier: "pUC19", description: "", length: 2686, topology: "circular", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-1",
  source_name: "pUC19.fasta", ...over,
});

const TABS = ["Restriction Overview", "Restriction Map", "Digest & Gel Analysis", "Complete Restriction Report", "Cloning Analysis"];
const ANALYSIS = restrictionData("analysis");
const DIGEST = restrictionData("digest");
const fmt = (n: number) => n.toLocaleString("en-US");

interface Options {
  analysis?: (n: number, args: Record<string, unknown>) => Promise<unknown>;
  digest?: (n: number, args: Record<string, unknown>) => Promise<unknown>;
  digestKind?: Kind;
  analysisKind?: Kind;
}

/** A client that answers the restriction calls with the engine's fixtures. */
function attach(opts: Options = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  let analyses = 0;
  let digests = 0;
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      if (fn === "enzymes") return ENZYMES;
      if (fn === "run_restriction_analysis") {
        analyses += 1;
        return opts.analysis ? opts.analysis(analyses, args) : restrictionView("restriction_analysis", `restriction_analysis-${analyses}`, opts.analysisKind ?? "analysis");
      }
      if (fn === "run_restriction") {
        digests += 1;
        return opts.digest ? opts.digest(digests, args) : restrictionView("restriction", `restriction-${digests}`, opts.digestKind ?? "digest");
      }
      if (fn === "page") return { items: [], total: 0 };
      if (fn === "session_state") return { records: 1, selected_orf_key: null, params: {} };
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  return calls;
}

const runs = (calls: { fn: string }[], fn: string) => calls.filter((c) => c.fn === fn).length;

async function openForm() {
  const form = await screen.findByRole("form", { name: "Restriction settings" });
  // The enzyme database arrives from the engine.
  await within(form).findByRole("checkbox", { name: /EcoRI/ });
  return form;
}

async function type(form: HTMLElement, text: string) {
  await fireEvent.input(within(form).getByLabelText("Enzymes"), { target: { value: text } });
}

async function runAnalysis(text = "EcoRI,HindIII") {
  const form = await openForm();
  await type(form, text);
  await fireEvent.click(within(form).getByRole("button", { name: "Run analysis" }));
}

async function runDigest(text = "EcoRI,HindIII") {
  await fireEvent.click(screen.getByRole("tab", { name: "Digest & Gel Analysis" }));
  const form = await openForm();
  await type(form, text);
  await fireEvent.click(within(form).getByRole("button", { name: "Run digest" }));
}

describe("Restriction overview on long sequences", () => {
  const LONG_NOTE = "On long sequences this analysis may not finish in reasonable time (it did not finish within 10 minutes on a 1-Mb sequence). Use Digest & Gel Analysis for cut positions, fragments and gel bands.";

  it("shows the NOTE beside Run analysis above 100,000 bp and not at 100,000 bp", async () => {
    attach();
    session.selected = record({ length: 100_000 });
    const first = render(RestrictionView);
    await openForm();
    expect(screen.queryByText(LONG_NOTE)).toBeNull();
    first.unmount();
    session.selected = record({ length: 100_001, sha256: "sha-2" });
    render(RestrictionView);
    const form = await openForm();
    expect(within(form).getByText(LONG_NOTE)).toBeTruthy();
    expect(within(form).getByText("NOTE")).toBeTruthy();
  });

  it("does not show the NOTE on the Digest & Gel tab", async () => {
    attach();
    session.selected = record({ length: 150_000 });
    render(RestrictionView);
    await openForm();
    await fireEvent.click(screen.getByRole("tab", { name: "Digest & Gel Analysis" }));
    expect(screen.queryByText(LONG_NOTE)).toBeNull();
  });
});

describe("Restriction module view", () => {
  it("opens with the five tabs in the terminal's names and runs nothing until the user asks (R14)", async () => {
    const calls = attach();
    session.selected = record();
    render(RestrictionView);
    await openForm();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Restriction & cloning");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(TABS);
    expect(runs(calls, "run_restriction_analysis")).toBe(0);
    expect(runs(calls, "run_restriction")).toBe(0);
  });

  it("a typed EcoRI,HindIII list runs the analysis for the record's topology; the overview shows the engine's fragments", async () => {
    const calls = attach();
    session.selected = record();
    render(RestrictionView);
    await runAnalysis();
    const source = await screen.findByTestId("restriction-source");
    expect(source.textContent).toBe("Source: pUC19 · 2,686 bp · Circular · Enzymes: EcoRI, HindIII");
    expect(calls.filter((c) => c.fn === "run_restriction_analysis").map((c) => c.args)).toEqual([
      { enzymes: ["EcoRI", "HindIII"], topology: "circular" },
    ]);
    const table = screen.getByRole("table", { name: "Fragments" });
    const rows = within(table).getAllByRole("row").slice(1).map((r) => r.textContent ?? "");
    const fragments = ANALYSIS.digest.fragments.first;
    expect(rows).toHaveLength(2);
    expect(fragments.map((f: any) => f.length)).toEqual([51, 2635]);
    expect(rows[0]).toContain("51");
    expect(rows[1]).toContain("2,635");
    // 1-based start and end as the engine reports them; a fragment that spans the origin says so.
    expect(rows[0]).toContain(fmt(fragments[0].start));
    expect(rows[0]).toContain(fmt(fragments[0].end));
    expect(rows[1]).toContain(fmt(fragments[1].start));
    expect(rows[1]).toContain(fmt(fragments[1].end));
    expect(rows[1]).toContain("Spans the origin");
    expect(rows[0]).not.toContain("Spans the origin");
    expect(rows[0]).toContain("EcoRI, HindIII");
    // The ends as the engine reports them: the cut enzyme and its overhang.
    const map = ANALYSIS.restriction_map.first;
    const over = (name: string) => map.find((s: any) => s.enzyme === name).overhang_sequence;
    expect(rows[0]).toContain(`EcoRI, 5′ overhang ${over("EcoRI")}`);
    expect(rows[0]).toContain(`HindIII, 5′ overhang ${over("HindIII")}`);
    expect(screen.getByText("End compatibility between fragments is reported by the engine in the Cloning Analysis tab.")).toBeTruthy();
  });

  it("the map lists the cuts with the engine's 1-based positions and draws them with labels", async () => {
    attach();
    session.selected = record();
    render(RestrictionView);
    await runAnalysis();
    await fireEvent.click(await screen.findByRole("tab", { name: "Restriction Map" }));
    const sites = ANALYSIS.restriction_map.first;
    const rows = within(screen.getByRole("table", { name: "Restriction map" })).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    for (const [i, site] of sites.entries()) {
      const cells = [...rows[i].querySelectorAll("td")].map((td) => td.textContent);
      expect(cells.slice(0, 3)).toEqual([site.enzyme, fmt(site.site_position), `${fmt(site.top_cut)} / ${fmt(site.bottom_cut)}`]);
      expect(cells).toContain(site.cut_type);
      expect(cells).toContain(site.overhang_sequence);
    }
    const map = screen.getByTestId("cut-map");
    expect(map.getAttribute("data-shape")).toBe("circular");
    const labels = [...map.querySelectorAll("text.site-label")].map((t) => t.textContent);
    expect(labels).toEqual(sites.map((s: any) => `${s.enzyme} ${fmt(s.site_position)}`));
    expect(screen.getByText("2 of 2 shown")).toBeTruthy();
  });

  it("a circular record can be drawn linear; a linear record has no circular map", async () => {
    attach();
    session.selected = record();
    render(RestrictionView);
    await runAnalysis();
    await fireEvent.click(await screen.findByRole("tab", { name: "Restriction Map" }));
    await fireEvent.click(screen.getByRole("radio", { name: "Linear map" }));
    expect(screen.getByTestId("cut-map").getAttribute("data-shape")).toBe("linear");
    cleanup();
    resetRestrictionState();
    session.results = {};
    session.runStatus = {};
    attach({ analysisKind: "analysis_linear" });
    session.selected = record({ topology: "linear", sha256: "sha-2" });
    render(RestrictionView);
    const form = await openForm();
    expect((within(form).getByRole("radio", { name: "Linear" }) as HTMLInputElement).checked).toBe(true);
    await type(form, "EcoRI,HindIII");
    await fireEvent.click(within(form).getByRole("button", { name: "Run analysis" }));
    await fireEvent.click(await screen.findByRole("tab", { name: "Restriction Map" }));
    expect(screen.getByTestId("cut-map").getAttribute("data-shape")).toBe("linear");
    expect(screen.queryByRole("radio", { name: "Circular map" })).toBeNull();
  });

  it("the digest runs with the Type IIS-capable list; fragments and the gel come from the engine", async () => {
    const calls = attach();
    session.selected = record();
    render(RestrictionView);
    await runDigest();
    await screen.findByTestId("gel");
    expect(calls.filter((c) => c.fn === "run_restriction").map((c) => c.args)).toEqual([
      { enzymes: ["EcoRI", "HindIII"], topology: "circular", include_possible: false },
    ]);
    const rows = within(screen.getByRole("table", { name: "Fragments" })).getAllByRole("row").slice(1).map((r) => r.textContent ?? "");
    expect(rows[0]).toContain("51");
    expect(rows[1]).toContain("2,635");
    const gel = screen.getByTestId("gel");
    const bands = DIGEST.gel_bands.first;
    expect([...gel.querySelectorAll("[data-band]")].map((b) => b.getAttribute("data-size"))).toEqual(bands.map((b: any) => `${b.size}`));
    expect([...gel.querySelectorAll("text.band-label")].map((t) => t.textContent)).toEqual(bands.map((b: any) => `${fmt(b.size)} bp`));
    // The engine gives no size ladder, so none is drawn.
    expect(screen.getByText(/no size ladder/i)).toBeTruthy();
    expect(gel.querySelector("[data-ladder]")).toBeNull();
    const bandRows = within(screen.getByRole("table", { name: "Predicted gel bands" })).getAllByRole("row").slice(1);
    // The engine's relative abundance is in the table, so the darkness of a band is not the only carrier.
    expect(bandRows.map((r) => r.querySelectorAll("td")[2].textContent)).toEqual(bands.map((b: any) => `${b.relative_abundance}`));
    expect(screen.queryByText(/Drawn: /)).toBeNull();
  });

  it("when the gel draws only the bands loaded so far, the caption says how many", async () => {
    attach({ digestKind: "three" });
    session.selected = record();
    render(RestrictionView);
    await runDigest("EcoRI,HindIII,PstI");
    const total = restrictionData("three").gel_bands.total;
    const loaded = restrictionData("three").gel_bands.first.length;
    expect(total).toBeGreaterThan(loaded);
    expect((await screen.findByTestId("gel")).closest("figure")?.textContent).toContain(`Drawn: ${loaded} of ${total} bands`);
  });

  it("the circular map of the engine's dense cloning-site set has no intersecting label boxes", () => {
    const sites = (engine as any).mcs_sites as { enzyme: string; site_position: number }[];
    render(CutMap, { sites, length: 2686, shape: "circular" });
    const labels = [...document.querySelectorAll("text.site-label")];
    expect(labels).toHaveLength(sites.length);
    const boxes = labels.map((l) => {
      const [x0, y0, x1, y1] = l.getAttribute("data-box")!.split(",").map(Number);
      return { x0, y0, x1, y1 };
    });
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(boxesIntersect(boxes[i], boxes[j])).toBe(false);
  });

  it("Type IIS cuts are listed with the terminal's wording, and the guide's hint is shown", async () => {
    attach({ digestKind: "type_iis" });
    session.selected = record();
    render(RestrictionView);
    await runDigest("BsaI,EcoRI");
    const table = await screen.findByRole("table", { name: "Type IIS cuts" });
    const cut = restrictionData("type_iis").type_iis_cuts.first[0];
    const cells = [...within(table).getAllByRole("row")[1].querySelectorAll("td")].map((td) => td.textContent);
    expect(cells).toEqual([
      cut.enzyme, cut.strand, fmt(cut.site_position_1based), `after ${fmt(cut.top_cut_0based)}`,
      `after ${fmt(cut.bottom_cut_0based)}`, cut.cut_info.overhang,
    ]);
    expect(screen.getByText("Positions are 1-based; a cut lies after the base given. The overhang is the top-strand sequence between the two cuts.")).toBeTruthy();
    expect(screen.getAllByText("Type IIS enzymes cut outside their recognition site, so the overhang can be chosen freely.").length).toBeGreaterThan(0);
  });

  it("a methylation note of the engine is shown with its enzyme", async () => {
    attach({ digestKind: "methylation" });
    session.selected = record();
    render(RestrictionView);
    await runDigest("XbaI");
    const notes = restrictionData("methylation").methylation_notes;
    expect((await screen.findByText(`Methylation note (XbaI): ${notes.XbaI}`)).closest(".notice")?.textContent).toContain("NOTE");
  });

  it("the picker: unknown names and Type IIS names in the overview are refused with the terminal's words, and nothing runs", async () => {
    const calls = attach();
    session.selected = record();
    render(RestrictionView);
    const form = await openForm();
    await type(form, "EcoRI,Foo");
    await fireEvent.click(within(form).getByRole("button", { name: "Run analysis" }));
    expect((await within(form).findByText("Unknown enzyme(s): Foo")).closest(".notice")?.textContent).toContain("ERROR");
    await type(form, "BsaI");
    await fireEvent.click(within(form).getByRole("button", { name: "Run analysis" }));
    expect(await within(form).findByText("Unknown enzyme(s): BsaI")).toBeTruthy();
    await type(form, "");
    await fireEvent.click(within(form).getByRole("button", { name: "Run analysis" }));
    expect(await within(form).findByText("Please select at least 1 enzyme(s).")).toBeTruthy();
    expect(runs(calls, "run_restriction_analysis")).toBe(0);
  });

  it("ALL runs every Type II enzyme of the engine's list; the checkboxes and the search work on the same list", async () => {
    const calls = attach();
    session.selected = record();
    render(RestrictionView);
    const form = await openForm();
    expect(within(form).queryByRole("group", { name: "Type IIS" })).toBeNull();
    await fireEvent.input(within(form).getByLabelText("Search enzymes"), { target: { value: "hind" } });
    expect(within(form).getAllByRole("checkbox")).toHaveLength(1);
    await fireEvent.input(within(form).getByLabelText("Search enzymes"), { target: { value: "" } });
    await fireEvent.click(within(form).getByRole("checkbox", { name: /EcoRI/ }));
    expect((within(form).getByLabelText("Enzymes") as HTMLInputElement).value).toBe("EcoRI");
    await type(form, "ALL");
    await fireEvent.click(within(form).getByRole("button", { name: "Run analysis" }));
    await screen.findByTestId("restriction-source");
    expect(calls.find((c) => c.fn === "run_restriction_analysis")?.args.enzymes).toEqual(ENZYMES.type_ii.map((e) => e.name));
  });

  it("the digest picker offers the Type IIS group with the engine's (n/m) notation", async () => {
    attach();
    session.selected = record();
    render(RestrictionView);
    await fireEvent.click(screen.getByRole("tab", { name: "Digest & Gel Analysis" }));
    const form = await openForm();
    const group = within(form).getByRole("group", { name: "Type IIS" });
    const bsai = ENZYMES.type_iis.find((e) => e.name === "BsaI")!;
    expect(within(group).getByRole("checkbox", { name: /BsaI/ }).closest("label")?.textContent).toContain(
      `${bsai.recognition_sequence} (${bsai.cut_offsets![0]}/${bsai.cut_offsets![1]})`);
    expect(within(group).getByText("Type IIS enzymes cut outside their recognition site, so the overhang can be chosen freely.")).toBeTruthy();
  });

  it("an edited form keeps the shown result and says the settings changed; Run applies them", async () => {
    const calls = attach();
    session.selected = record();
    render(RestrictionView);
    await runAnalysis();
    await screen.findByTestId("restriction-source");
    const form = screen.getByRole("form", { name: "Restriction settings" });
    expect(within(form).queryByText(/Settings changed/)).toBeNull();
    await fireEvent.click(within(form).getByRole("radio", { name: "Linear" }));
    const changed = within(form).getByText("Settings changed since the last run. Run again to apply them.");
    expect(changed.getAttribute("role")).toBe("status");
    expect(screen.getByTestId("restriction-source")).toBeTruthy();
    await fireEvent.click(within(form).getByRole("button", { name: "Run analysis" }));
    await waitFor(() => expect(runs(calls, "run_restriction_analysis")).toBe(2));
    expect(calls.filter((c) => c.fn === "run_restriction_analysis").at(-1)?.args).toEqual({ enzymes: ["EcoRI", "HindIII"], topology: "linear" });
  });

  it("a result is shown only for the settings it ran with (R16): another record hides it", async () => {
    attach();
    session.selected = record();
    render(RestrictionView);
    await runAnalysis();
    await screen.findByTestId("restriction-source");
    expect(session.hasCurrent("restriction_analysis", { enzymes: ["EcoRI", "HindIII"], topology: "circular" })).toBe(true);
    expect(session.hasCurrent("restriction_analysis", { enzymes: ["EcoRI", "HindIII"], topology: "linear" })).toBe(false);
    expect(session.hasCurrent("restriction_analysis", { enzymes: ["EcoRI"], topology: "circular" })).toBe(false);
    session.selected = record({ sha256: "sha-other", identifier: "other" });
    await waitFor(() => expect(screen.queryByTestId("restriction-source")).toBeNull());
  });

  it("a cancelled analysis shows the NOTE and Run again, which runs it with the same settings", async () => {
    let first = true;
    const calls = attach({
      analysis: async (n) => {
        if (first) {
          first = false;
          throw new EngineError("cancelled", "Cancelled");
        }
        return restrictionView("restriction_analysis", `restriction_analysis-${n}`, "analysis");
      },
    });
    session.selected = record();
    render(RestrictionView);
    await runAnalysis();
    const note = await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    expect(note.closest(".notice")?.textContent).toContain("NOTE");
    // The tabs stay reachable.
    expect(screen.getAllByRole("tab")).toHaveLength(5);
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(await screen.findByTestId("restriction-source")).toBeTruthy();
    expect(calls.filter((c) => c.fn === "run_restriction_analysis").map((c) => c.args)).toEqual([
      { enzymes: ["EcoRI", "HindIII"], topology: "circular" }, { enzymes: ["EcoRI", "HindIII"], topology: "circular" },
    ]);
  });

  it("an RNA record is refused by the engine: its message is the ERROR and Run again is offered", async () => {
    attach({ analysis: async () => { throw new EngineError("input", RNA_ERROR); } });
    session.selected = record({ alphabet: "RNA", type_evidence: "PROBABLE", sha256: "sha-rna" });
    render(RestrictionView);
    await runAnalysis("EcoRI");
    await waitFor(() => expect(session.notices.map((n) => n.text)).toContain(RNA_ERROR));
    expect(session.notices.find((n) => n.text === RNA_ERROR)?.level).toBe("error");
    expect(await screen.findByRole("button", { name: "Run again" })).toBeTruthy();
  });

  it("the Cloning Analysis tab holds the cloning form instead of the restriction form", async () => {
    attach();
    session.selected = record();
    render(RestrictionView);
    await openForm();
    await fireEvent.click(screen.getByRole("tab", { name: "Cloning Analysis" }));
    expect(screen.getByRole("form", { name: "Cloning settings" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Restriction settings" })).toBeNull();
  });

  it("the complete report adds the engine's recommended pairs with their reasons", async () => {
    attach();
    session.selected = record();
    render(RestrictionView);
    await runAnalysis();
    await fireEvent.click(await screen.findByRole("tab", { name: "Complete Restriction Report" }));
    const pair = ANALYSIS.recommended_pairs[0];
    const body = screen.getByRole("tabpanel");
    expect(body.textContent).toContain(`${pair.enzyme_a} + ${pair.enzyme_b} (${pair.score}/${pair.maximum})`);
    for (const reason of pair.reasons) expect(body.textContent).toContain(reason);
    expect(body.textContent).toContain("Circular DNA: the number of fragments equals the number of distinct physical cut boundaries.");
    expect(body.textContent).toContain(`Site events: ${ANALYSIS.site_statistics.total_site_events}`);
  });

  it("a protein record gets a message and no form", () => {
    attach();
    session.selected = record({ alphabet: "PROTEIN", sha256: "sha-p" });
    render(RestrictionView);
    expect(screen.getByText("The restriction analysis needs a record that is determined to be DNA.")).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Restriction settings" })).toBeNull();
  });
});
