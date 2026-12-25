// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { EngineError } from "../../src/app/engine/protocol";
import PrimerView from "../../src/app/modules/primer/PrimerView.svelte";
import { resetPrimerState } from "../../src/app/modules/primer/primerState.svelte";
import { session, type RecordInfo, type ResultView } from "../../src/app/state/session.svelte";
import fixture from "./primer-engine-fixture.json";
import { ENZYMES } from "./restrictionFixture";

// The bridge's own primer views for pUC19 (gen_primer_fixture.py): design 380-480, the 52 bp region 396-447 (no pair),
// EcoRI, a single primer, the site list, the binding sites and the engine's defaults.
type Kind = "design" | "none" | "site" | "single";
const FIXTURE = fixture as unknown as Record<Kind, Pick<ResultView, "parameters" | "warnings" | "limitations" | "input_description" | "data">>;
const DEFAULTS = fixture.defaults;
const fmt2 = (x: number) => x.toFixed(2);

function view(module: string, id: string, kind: Kind): ResultView {
  return {
    ...structuredClone(FIXTURE[kind]), result_id: id, module, input_sha256: "b".repeat(64), synapse_version: "1.0",
    python_version: "3.14", created_at: "2026-12-01T10:00:00+00:00",
  };
}

const record = (over: Partial<RecordInfo> = {}): RecordInfo => ({
  index: 0, identifier: "pUC19", description: "", length: 2686, topology: "circular", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-puc",
  source_name: "pUC19.fasta", ...over,
});
const PUC = record();
const PROTEIN = record({ index: 1, identifier: "prot", alphabet: "PROTEIN", length: 70, sha256: "sha-prot" });

afterEach(() => {
  cleanup();
  resetPrimerState();
  session.attach(null);
  session.records = [];
  session.selected = null;
  session.results = {};
  session.runStatus = {};
  session.notices = [];
  session.primerTarget = null;
});

type Answers = Partial<Record<string, (n: number, args: Record<string, unknown>) => Promise<unknown>>>;

function attach(answers: Answers = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const counts: Record<string, number> = {};
  const kinds: Record<string, [string, Kind]> = {
    run_primer: ["primer", "design"], run_primer_site: ["primer_site", "site"], run_primer_single: ["primer_single", "single"],
  };
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      counts[fn] = (counts[fn] ?? 0) + 1;
      if (answers[fn]) return answers[fn]!(counts[fn], args);
      if (fn === "enzymes") return ENZYMES;
      if (fn === "primer_config_defaults") return structuredClone(DEFAULTS);
      if (fn === "primer_sites") return structuredClone(fixture.sites);
      if (fn === "variants_in_binding_sites") return null; // no variants mapped onto the sequence
      if (fn === "primer_binding_sites") return structuredClone(fixture.binding);
      if (fn in kinds) return view(kinds[fn][0], `${kinds[fn][0]}-${counts[fn]}`, kinds[fn][1]);
      if (fn === "page") return { items: [], total: 0 };
      if (fn === "session_state") return { records: 2, selected_orf_key: null, params: {} };
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.records = [PUC, PROTEIN];
  session.selected = PUC;
  return calls;
}

async function open() {
  render(PrimerView);
  const form = await screen.findByRole("form", { name: "Primer design settings" });
  // The engine's defaults fill the conditions.
  await waitFor(() => expect((within(form).getByLabelText("Na+ / salt (mM)") as HTMLInputElement).value).not.toBe(""));
  return form;
}

async function runDesign(target = "380–480") {
  const form = await open();
  await fireEvent.input(within(form).getByLabelText("Target region"), { target: { value: target } });
  await fireEvent.click(within(form).getByRole("button", { name: "Design primers" }));
  return form;
}

describe("Primer views: tabs and conditions", () => {
  it("offers the terminal's three entries by name", async () => {
    attach();
    await open();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Design Primers", "Design Primers Around a Restriction Site", "Single Primer Analysis",
    ]);
  });

  it("the conditions start at the engine's defaults, and the Tm model is the terminal's choice of three", async () => {
    attach();
    const form = await open();
    const t = DEFAULTS.thermodynamics;
    const value = (label: string) => (within(form).getByLabelText(label) as HTMLInputElement).value;
    expect([value("Na+ / salt (mM)"), value("Mg2+ (mM)"), value("dNTPs (mM)"), value("Primer concentration (nM)")])
      .toEqual([t.sodium_mM, t.magnesium_mM, t.dntp_mM, t.primer_nM].map(String));
    const model = within(form).getByLabelText("Tm model") as HTMLSelectElement;
    expect([...model.options].map((o) => o.textContent)).toEqual(["Nearest-neighbor", "Wallace", "Salt-adjusted"]);
    expect(model.value).toBe(DEFAULTS.design.tm_method);
  });

  it("a protein record gets the reason instead of a form, and the single-primer tab still works", async () => {
    attach();
    session.selected = PROTEIN;
    render(PrimerView);
    expect(await screen.findByText("Primer design needs a record that is determined to be DNA or RNA.")).toBeTruthy();
    await fireEvent.click(screen.getByRole("tab", { name: "Single Primer Analysis" }));
    expect(await screen.findByRole("form", { name: "Single primer settings" })).toBeTruthy();
  });
});

describe("Design Primers", () => {
  it("sends the 1-based target and the conditions, and shows the pairs with the engine's Tm, GC and product size", async () => {
    const calls = attach();
    await runDesign("380–480");
    await screen.findByRole("table", { name: "Ranked primer pairs" });
    const sent = calls.find((c) => c.fn === "run_primer")!.args as any;
    expect(sent).toEqual({
      target_start: 380, target_end: 480,
      config: { tm_method: DEFAULTS.design.tm_method, thermodynamics: {
        sodium_mM: DEFAULTS.thermodynamics.sodium_mM, magnesium_mM: DEFAULTS.thermodynamics.magnesium_mM,
        dntp_mM: DEFAULTS.thermodynamics.dntp_mM, primer_nM: DEFAULTS.thermodynamics.primer_nM } },
    });
    const pairs = (FIXTURE.design.data as any).ranked_pairs.first;
    const rows = screen.getAllByTestId("pair-row");
    expect(rows).toHaveLength(pairs.length);
    pairs.forEach((p: any, i: number) => {
      const row = within(rows[i]);
      expect(row.getByTestId("forward-tm").textContent).toBe(fmt2(p.forward_thermodynamics.tm_C));
      expect(row.getByTestId("reverse-tm").textContent).toBe(fmt2(p.reverse_thermodynamics.tm_C));
      expect(row.getByTestId("product-size").textContent).toBe(String(p.pair.amplicon_length));
      expect(row.getByTestId("forward-gc").textContent).toBe(fmt2(p.pair.forward.gc_percent));
      expect(row.getByTestId("amplicon").textContent).toBe(`${p.pair.amplicon_start + 1}–${p.pair.amplicon_end}`);
    });
    // The first pair's detail: positions are the engine's start + 1, end as given.
    const first = pairs[0].pair;
    expect(screen.getByTestId("pair-1-forward-position").textContent).toBe(`${first.forward.start + 1}–${first.forward.end}`);
    expect(screen.getByTestId("pair-1-specificity").textContent).toBe("NOT SCREENED");
  });

  it("states that the hairpin and dimer checks are screens and that a Tm is not an annealing temperature", async () => {
    attach();
    await runDesign();
    await screen.findByRole("table", { name: "Ranked primer pairs" });
    expect(screen.getByText("Hairpin and dimer checks are screens (length of the longest complementary stretch), not free energies.")).toBeTruthy();
    expect(screen.getByText("A predicted Tm is not an annealing temperature: determine that with a gradient PCR.")).toBeTruthy();
  });

  it("draws the binding sites of the top pairs from the bridge, not from the page", async () => {
    const calls = attach();
    await runDesign();
    const strip = await screen.findByTestId("binding-strip");
    const features = fixture.binding.features;
    expect(calls.find((c) => c.fn === "primer_binding_sites")!.args).toEqual({ result_id: "primer-1", top_n: 5 });
    expect(strip.querySelectorAll("[data-binding]")).toHaveLength(features.length);
    const first = strip.querySelector("[data-binding]")!;
    expect(first.getAttribute("data-start")).toBe(String(features[0].start));
    expect(first.getAttribute("data-end")).toBe(String(features[0].end));
  });

  it("the 52 bp region 396-447 yields the engine's answer: 0 pairs and its reason", async () => {
    attach({ run_primer: async (n) => view("primer", `primer-${n}`, "none") });
    await runDesign("396–447");
    expect(await screen.findByText("No acceptable primer pair was found.")).toBeTruthy();
    const reason = (FIXTURE.none.data as any).failure_reasons[0];
    expect(screen.getByText(reason)).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Ranked primer pairs" })).toBeNull();
    expect(screen.getByTestId("kpi-pairs-ranked").textContent).toContain("0");
  });

  it("refuses a target that is not start–end before any run", async () => {
    const calls = attach();
    await runDesign("396");
    expect(await screen.findByText("Enter the target as start–end, for example 396–447 (1-based, inclusive).")).toBeTruthy();
    expect(calls.some((c) => c.fn === "run_primer")).toBe(false);
  });

  it("the Sequence viewer's range fills the target (0-based to 1-based) and is cleared once applied", async () => {
    attach();
    session.primerTarget = { start0: 395, end0Inclusive: 446 };
    const form = await open();
    expect((within(form).getByLabelText("Target region") as HTMLInputElement).value).toBe("396–447");
    expect(session.primerTarget).toBeNull();
  });

  it("a result is current only for the exact settings; changed settings are announced", async () => {
    attach();
    const form = await runDesign("380–480");
    await screen.findByRole("table", { name: "Ranked primer pairs" });
    const t = DEFAULTS.thermodynamics;
    const same = {
      target_start: 380, target_end: 480,
      config: { tm_method: "nearest_neighbor", thermodynamics: { sodium_mM: t.sodium_mM, magnesium_mM: t.magnesium_mM, dntp_mM: t.dntp_mM, primer_nM: t.primer_nM } },
    };
    expect(session.hasCurrent("primer", same)).toBe(true);
    expect(session.hasCurrent("primer", { ...same, target_end: 481 })).toBe(false);
    expect(session.hasCurrent("primer", { ...same, config: { ...same.config, tm_method: "wallace" } })).toBe(false);
    await fireEvent.input(within(form).getByLabelText("Target region"), { target: { value: "380–481" } });
    expect(await screen.findByText("Settings changed since the last run. Run again to apply them.")).toBeTruthy();
    // Another record (another SHA-256) makes it stale.
    session.selected = { ...PUC, sha256: "sha-other" };
    expect(session.hasCurrent("primer", same)).toBe(false);
  });

  it("a cancelled run shows the NOTE and Run again", async () => {
    let first = true;
    const calls = attach({
      run_primer: async (n) => {
        if (first) { first = false; throw new EngineError("cancelled", "Cancelled"); }
        return view("primer", `primer-${n}`, "design");
      },
    });
    await runDesign();
    const note = await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    expect(note.closest(".notice")?.textContent).toContain("NOTE");
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(await screen.findByRole("table", { name: "Ranked primer pairs" })).toBeTruthy();
    const sent = calls.filter((c) => c.fn === "run_primer").map((c) => c.args);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  });
});

describe("Design Primers Around a Restriction Site", () => {
  async function openSite() {
    await open();
    await fireEvent.click(screen.getByRole("tab", { name: "Design Primers Around a Restriction Site" }));
    return screen.findByRole("form", { name: "Primer site settings" });
  }

  it("lists the enzyme's sites as the terminal does, then designs around the chosen one", async () => {
    const calls = attach();
    const form = await openSite();
    await fireEvent.input(within(form).getByLabelText("Enzyme"), { target: { value: "ecori" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Find sites" }));
    const site = fixture.sites.sites[0];
    const radio = await within(form).findByRole("radio", {
      name: `Position ${site.site_start + 1}–${site.site_end} ${site.site_sequence} (cut after ${site.top_cut})`,
    });
    expect((radio as HTMLInputElement).checked).toBe(true);
    expect(calls.find((c) => c.fn === "primer_sites")!.args).toEqual({ enzyme: "ecori" });
    expect((within(form).getByLabelText("Bases searched on each side") as HTMLInputElement).value).toBe(String(DEFAULTS.flank));
    await fireEvent.click(within(form).getByRole("button", { name: "Design primers" }));
    await screen.findByTestId("site-summary");
    const sent = calls.find((c) => c.fn === "run_primer_site")!.args as any;
    expect(sent.enzyme).toBe("EcoRI");
    expect(sent.site_start).toBe(site.site_start);
    expect(sent.flank).toBe(DEFAULTS.flank);
    const data = FIXTURE.site.data as any;
    expect(screen.getByTestId("site-summary").textContent).toContain(`${data.site_start + 1}–${data.site_end}`);
    expect(screen.getByTestId("site-forward-region").textContent).toBe(`${data.forward_region[0] + 1}–${data.forward_region[1]}`);
    expect(screen.getByTestId("site-reverse-region").textContent).toBe(`${data.reverse_region[0] + 1}–${data.reverse_region[1]}`);
    const rows = screen.getByRole("table", { name: "Amplicons and predicted digest" }).querySelectorAll("tbody tr");
    expect(rows).toHaveLength(data.amplicon_digests.first.length);
    const d = data.amplicon_digests.first[0];
    expect(rows[0].textContent).toContain(`${d.amplicon_start + 1}–${d.amplicon_end}`);
    expect(rows[0].textContent).toContain(d.fragment_lengths.first.join(" + "));
    expect(screen.getAllByTestId("pair-row")).toHaveLength(data.report.ranked_pairs.first.length);
  });

  it("an enzyme without a site shows the engine's refusal in the form", async () => {
    attach({ primer_sites: async () => { throw new EngineError("input", "XhoI has no confirmed site in this sequence."); } });
    const form = await openSite();
    await fireEvent.input(within(form).getByLabelText("Enzyme"), { target: { value: "XhoI" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Find sites" }));
    expect(await within(form).findByText("XhoI has no confirmed site in this sequence.")).toBeTruthy();
    expect(within(form).queryByRole("button", { name: "Design primers" })).toBeNull();
  });
});

describe("Single Primer Analysis", () => {
  async function openSingle() {
    await open();
    await fireEvent.click(screen.getByRole("tab", { name: "Single Primer Analysis" }));
    return screen.findByRole("form", { name: "Single primer settings" });
  }

  it("shows all three Tm values, labeled, with no Tm model choice", async () => {
    const calls = attach();
    const form = await openSingle();
    expect(within(form).queryByLabelText("Tm model")).toBeNull();
    await fireEvent.input(within(form).getByLabelText("Primer sequence"), { target: { value: "agcggataacaatttcacacagga" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Analyze primer" }));
    const result = await screen.findByTestId("single-result");
    const data = FIXTURE.single.data as any;
    expect(within(result).getByTestId("tm-nearest-neighbor").textContent).toBe(`${fmt2(data.nearest_neighbor_tm)} °C`);
    expect(within(result).getByTestId("tm-wallace").textContent).toBe(`${fmt2(data.wallace_tm)} °C`);
    expect(within(result).getByTestId("tm-salt-adjusted").textContent).toBe(`${fmt2(data.salt_adjusted_tm)} °C`);
    expect(result.textContent).toContain(`${data.hairpin.max_stem} bp (${data.hairpin.severity})`);
    expect(result.textContent).toContain(`${data.self_dimer.max_stem} bp (${data.self_dimer.severity})`);
    const sent = calls.find((c) => c.fn === "run_primer_single")!.args as any;
    expect(sent.sequence).toBe("agcggataacaatttcacacagga");
    expect(Object.keys(sent.config).sort()).toEqual(["dntp_mM", "magnesium_mM", "primer_nM", "sodium_mM"]);
    expect(screen.getByText("A predicted Tm is not an annealing temperature: determine that with a gradient PCR.")).toBeTruthy();
  });

  it("is current only for its exact settings and reads no record", async () => {
    attach();
    const form = await openSingle();
    await fireEvent.input(within(form).getByLabelText("Primer sequence"), { target: { value: "AGCGGATAACAATTTCACACAGGA" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Analyze primer" }));
    await screen.findByTestId("single-result");
    const t = DEFAULTS.thermodynamics;
    const same = { sequence: "AGCGGATAACAATTTCACACAGGA", config: { sodium_mM: t.sodium_mM, magnesium_mM: t.magnesium_mM, dntp_mM: t.dntp_mM, primer_nM: t.primer_nM } };
    expect(session.hasCurrent("primer_single", same)).toBe(true);
    expect(session.hasCurrent("primer_single", { ...same, sequence: "AGCGGATAACAATTTCACACAGG" })).toBe(false);
    session.selected = { ...PUC, sha256: "sha-other" };
    expect(session.hasCurrent("primer_single", same)).toBe(true);
  });

  it("an empty primer is refused with the terminal's words before any run", async () => {
    const calls = attach();
    const form = await openSingle();
    await fireEvent.click(within(form).getByRole("button", { name: "Analyze primer" }));
    expect(await within(form).findByText("Primer sequence is empty.")).toBeTruthy();
    expect(calls.some((c) => c.fn === "run_primer_single")).toBe(false);
  });
});
