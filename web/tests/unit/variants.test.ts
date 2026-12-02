// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pyFixed } from "../../src/app/format/numbers";
import { downloadText } from "../../src/app/modules/shared/download";
import { resetMutationState } from "../../src/app/modules/mutation/mutationState.svelte";
import MutationVariantView from "../../src/app/modules/mutation/MutationVariantView.svelte";
import { dotOr, statisticsRows, tiTvReportText, tiTvStatisticsText, type VariantStatistics } from "../../src/app/modules/mutation/variantFormat";
import { session, type RecordInfo } from "../../src/app/state/session.svelte";
import { variants } from "../../src/app/state/variants.svelte";
import fixture from "./variants-engine-fixture.json";

// The bridge's own variant views (gen_variants_fixture.py). The expected texts of the statistics, the comparison and the
// cohort are formatted there with the terminal's format strings; nothing below is typed.
const F = fixture as any;
const statsOf = (call: any) => call.statistics as VariantStatistics;

const RECORD: RecordInfo = {
  index: 0, identifier: "TEST_8_REFERENCE", description: "", length: 99, topology: "linear", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-0",
  source_name: "dna.fasta",
};

type Answer = (n: number, args: Record<string, unknown>) => Promise<unknown> | unknown;

/** A session whose engine answers with the fixture; `answers` overrides single functions. */
function attach(answers: Record<string, Answer> = {}, records: RecordInfo[] = [RECORD]) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const counts: Record<string, number> = {};
  const state = { current: F.empty_state, filtered: false };
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      calls.push({ fn, args });
      counts[fn] = (counts[fn] ?? 0) + 1;
      if (answers[fn]) return answers[fn](counts[fn], args);
      switch (fn) {
        case "variants_state": return state.filtered ? F.state_filtered : state.current;
        case "variants_load": state.current = F.state; state.filtered = false; return F.load;
        case "variants_add": state.current = F.state; return F.add;
        case "variants_normalize": return F.normalize;
        case "variants_filter": state.filtered = true; return F.filter;
        case "variants_statistics": return F.statistics;
        case "variants_analyze": return F.analyze;
        case "variants_compare": return F.compare;
        case "variants_cohort": return F.cohort;
        case "variants_export": return args.fmt === "vcf" ? F.export_vcf : F.export_tsv;
        case "variants_report": return { ...F.analyze, report: { result_id: "report-1", text: { total: F.report.length, first: F.report.slice(0, 500) } } };
        case "variants_self_test": return F.self_test;
        case "text_window":
          if (args.field === "text") {
            const full = args.result_id === F.export_vcf.text_result_id ? F.export_vcf_text : F.export_tsv_text;
            return { start: args.start, text: full.slice(args.start as number, (args.start as number) + (args.length as number)), total_length: full.length };
          }
          return { start: args.start, text: F.report.slice(args.start as number, (args.start as number) + (args.length as number)), total_length: F.report.length };
        case "page": return { items: [], total: 0 };
        case "session_state": return { records: records.length, selected_orf_key: null, params: {} };
        default: return {};
      }
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.records = records;
  session.selected = records[0] ?? null;
  return calls;
}

afterEach(() => {
  cleanup();
  resetMutationState();
  variants.reset();
  session.attach(null);
  session.records = [];
  session.selected = null;
  session.results = {};
  session.runStatus = {};
  session.notices = [];
  vi.restoreAllMocks();
});

async function openVariants() {
  render(MutationVariantView);
  await fireEvent.click(await screen.findByRole("button", { name: "Variant Analysis" }));
  return screen.findByRole("tablist");
}

async function loadPlain() {
  await openVariants();
  await fireEvent.input(screen.getByLabelText("Or paste VCF text"), { target: { value: F.texts.plain } });
  await fireEvent.click(screen.getByRole("button", { name: "Load VCF" }));
  await screen.findByTestId("variants-loaded");
}

const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const values = (container: HTMLElement) =>
  [...container.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);

describe("downloadText", () => {
  it("saves the text under the given file name through one Blob URL, revoked after the click", async () => {
    const create = vi.fn(() => "blob:synapse-test");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const clicked: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download });
    });
    downloadText("synapse_variants.vcf", "##fileformat=VCFv4.3\n", "text/vcf");
    expect(create).toHaveBeenCalledTimes(1);
    const blob = (create.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.type).toBe("text/vcf");
    expect(await blob.text()).toBe("##fileformat=VCFv4.3\n");
    expect(clicked).toEqual([{ href: "blob:synapse-test", download: "synapse_variants.vcf" }]);
    await waitFor(() => expect(revoke).toHaveBeenCalledTimes(1));
    expect(revoke).toHaveBeenCalledWith("blob:synapse-test");
    // No link stays in the page.
    expect(document.querySelector("a[download]")).toBeNull();
  });
});

describe("statistics formats (the terminal's)", () => {
  it("each scenario equals the terminal's 17 lines: ints, '.' for a missing value, 2 and 5 decimals, inf", () => {
    const cases: [string, any][] = [["plain", F.statistics], ["sparse", F.statistics_sparse], ["mixed", F.statistics_mixed]];
    for (const [name, call] of cases) {
      expect(statisticsRows(statsOf(call)).map((r) => [r[0], r[1]])).toEqual(F.terminal.statistics[name]);
    }
  });

  it("the scenarios cover every format branch", () => {
    const texts = (name: string) => Object.fromEntries(F.terminal.statistics[name]);
    expect(texts("plain")["Ti/Tv ratio"]).toBe("inf");
    expect(texts("sparse")["Mean QUAL"]).toBe(".");
    expect(texts("sparse")["Mean AF"]).toBe(".");
    expect(texts("sparse")["Ti/Tv ratio"]).toBe(".");
    expect(texts("mixed")["Ti/Tv ratio"]).toMatch(/^\d+\.\d{3}$/);
    expect(texts("plain")["Mean QUAL"]).toMatch(/^\d+\.\d{2}$/);
    expect(texts("plain")["Mean AF"]).toMatch(/^\d+\.\d{5}$/);
  });

  it("writes a missing optional value as '.', the Ti/Tv ratio as inf, '.' or 3 decimals", () => {
    expect(dotOr(null, 2)).toBe(".");
    expect(dotOr(83.75, 2)).toBe("83.75");
    expect(dotOr(0.2, 5)).toBe("0.20000");
    // Python rounds the double's exact value: 0.154215 is written 0.15421, as in the terminal.
    expect(dotOr(0.154215, 5)).toBe("0.15421");
    expect(dotOr(1234.5, 2)).toBe("1,234.50");
    expect(dotOr(-0.001, 2)).toBe("-0.00"); // as Python writes it
    expect(tiTvStatisticsText("Infinity")).toBe("inf");
    expect(tiTvStatisticsText(null)).toBe(".");
    expect(tiTvStatisticsText(1)).toBe("1.000");
  });
});

describe("pyFixed", () => {
  it("equals Python's f-string for every value of the fixture (ties half to even, signs, large and tiny values)", () => {
    const num = (v: number | string) => (v === "Infinity" ? Infinity : v === "-Infinity" ? -Infinity : v === "NaN" ? NaN : (v as number));
    expect(F.pyfixed.length).toBeGreaterThan(20);
    for (const row of F.pyfixed) expect(pyFixed(num(row.value), row.digits), `${row.value} / ${row.digits}`).toBe(row.text);
  });
});

describe("Ti/Tv ratio without transitions or transversions", () => {
  it("each tab follows its source: '.' in the statistics choice, N/A in the engine's report", () => {
    const sparseStatistics = Object.fromEntries(F.terminal.statistics.sparse);
    expect(tiTvStatisticsText(null)).toBe(sparseStatistics["Ti/Tv ratio"]);
    const line = (F.report_sparse as string).split(String.fromCharCode(10)).find((l) => l.startsWith("Ti/Tv ratio"))!;
    expect(line.endsWith(tiTvReportText(null))).toBe(true);
    expect(tiTvReportText(null)).toBe("N/A");
    const plain = (F.report as string).split(String.fromCharCode(10)).find((l) => l.startsWith("Ti/Tv ratio"))!;
    expect(plain.endsWith(tiTvReportText("Infinity"))).toBe(true);
  });
});

describe("Variant Analysis", () => {
  beforeEach(() => attach());

  it("replaces the placeholder with the terminal's twelve choices as tabs", async () => {
    const list = await openVariants();
    expect(within(list).getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Load VCF", "Add Variant Manually", "Normalize Variants", "Filter Variants", "Variant Statistics", "Analyze Variants",
      "Compare Variant Sets", "Cohort / Sample Analysis", "Export VCF", "Export TSV", "Full Variant Report", "Self-Test",
    ]);
    expect(screen.queryByText("Available in a coming version of the web app")).toBeNull();
  });

  it("Load VCF sends the text, the file name and the split choice; the engine's count and cards come back", async () => {
    const calls = attach();
    await loadPlain();
    expect(calls.find((c) => c.fn === "variants_load")!.args).toEqual({
      filename: "pasted.vcf", text: F.texts.plain, split_multiallelic: true,
    });
    expect(screen.getByTestId("variants-loaded").textContent).toBe(`Loaded ${F.load.loaded} variant(s).`);
    expect(screen.getByText("Loaded variants").nextElementSibling?.textContent).toBe(String(F.load.data.variants.total));
    expect(variants.count).toBe(F.load.data.variants.total);
    expect(variants.contigs).toEqual(F.state.contigs);
  });

  it("the split-multiallelic choice is sent as it is", async () => {
    const calls = attach();
    await openVariants();
    await fireEvent.input(screen.getByLabelText("Or paste VCF text"), { target: { value: F.texts.plain } });
    await fireEvent.click(screen.getByRole("checkbox", { name: /Split multi-allelic/ }));
    await fireEvent.click(screen.getByRole("button", { name: "Load VCF" }));
    await screen.findByTestId("variants-loaded");
    expect((calls.find((c) => c.fn === "variants_load")!.args as any).split_multiallelic).toBe(false);
  });

  it("a .vcf.gz file is sent by name and the bridge's ERROR text is shown unchanged", async () => {
    const message = "Unzip the .vcf.gz file first; the web app reads uncompressed VCF text.";
    const calls = attach({
      variants_load: () => Promise.reject(Object.assign(new Error(message), { kind: "input", name: "EngineError" })),
    });
    await openVariants();
    const file = new File(["\u001f\u008b binary"], "calls.vcf.gz", { type: "application/gzip" });
    await fireEvent.change(screen.getByLabelText("VCF file"), { target: { files: [file] } });
    await screen.findByTestId("vcf-picked");
    await fireEvent.click(screen.getByRole("button", { name: "Load VCF" }));
    await waitFor(() => expect(session.notices.map((n) => n.text)).toContain(message));
    expect(calls.find((c) => c.fn === "variants_load")!.args).toMatchObject({ filename: "calls.vcf.gz" });
    expect(variants.count).toBe(0);
  });

  it("Variant Statistics shows the terminal's 17 fields", async () => {
    await loadPlain();
    await tab("Variant Statistics");
    await fireEvent.click(screen.getByRole("button", { name: "Show statistics" }));
    const panel = await screen.findByRole("tabpanel");
    await waitFor(() => expect(panel.querySelectorAll("dt")).toHaveLength(17));
    expect(values(panel)).toEqual(F.terminal.statistics.plain);
  });

  it("Compare Variant Sets sends the second text; counts, Jaccard (4 decimals) and the lists are the engine's", async () => {
    const calls = attach();
    await loadPlain();
    await tab("Compare Variant Sets");
    await fireEvent.input(screen.getByLabelText("Or paste second VCF text"), { target: { value: F.texts.mixed } });
    await fireEvent.click(screen.getByRole("button", { name: "Compare variant sets" }));
    await screen.findByRole("table", { name: "Only in second set" });
    const panel = screen.getByRole("tabpanel");
    expect(calls.find((c) => c.fn === "variants_compare")!.args).toEqual({ filename: "pasted.vcf", text: F.texts.mixed });
    expect(values(panel)).toEqual(F.terminal.comparison.fields);
    const column = (name: string) =>
      within(within(panel).getByRole("table", { name })).getAllByRole("row").slice(1).map((r) => r.querySelector("td")?.textContent);
    expect(column("Only in current set")).toEqual(F.terminal.comparison.only_in_left);
    expect(column("Only in second set")).toEqual(F.terminal.comparison.only_in_right);
  });

  it("Cohort / Sample Analysis shows the three counts and the terminal's line per sample", async () => {
    attach({ variants_cohort: () => F.cohort });
    await loadPlain();
    await tab("Cohort / Sample Analysis");
    await fireEvent.click(screen.getByRole("button", { name: "Show cohort summary" }));
    await screen.findByTestId("cohort-samples");
    const panel = screen.getByRole("tabpanel");
    expect(values(panel)).toEqual(F.terminal.cohort.fields);
    expect(within(within(panel).getByTestId("cohort-samples")).getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      F.terminal.cohort.samples,
    );
  });

  it("Filter Variants starts from the engine's defaults, sends all fourteen fields and shows Passed and Failed", async () => {
    const calls = attach();
    await loadPlain();
    await tab("Filter Variants");
    const form = await screen.findByRole("form", { name: "Filter Variants" });
    const defaults = F.state.filter_defaults as Record<string, unknown>;
    expect((within(form).getByLabelText("Minimum QUAL") as HTMLInputElement).value).toBe("");
    expect((within(form).getByRole("checkbox", { name: "Require FILTER=PASS" }) as HTMLInputElement).checked).toBe(defaults.require_pass);
    await fireEvent.input(within(form).getByLabelText("Minimum QUAL"), { target: { value: "90" } });
    await fireEvent.click(within(form).getByRole("checkbox", { name: "Require FILTER=PASS" }));
    await fireEvent.click(within(form).getByRole("button", { name: "Filter variants" }));
    await screen.findByRole("table", { name: "Filter failures" });
    const panel = screen.getByRole("tabpanel");
    const sent = (calls.find((c) => c.fn === "variants_filter")!.args as any).criteria;
    expect(Object.keys(sent).sort()).toEqual(Object.keys(defaults).sort());
    expect(sent).toEqual({ ...defaults, minimum_quality: 90, require_pass: true });
    expect(values(panel).slice(0, 2)).toEqual([
      ["Passed", String(F.filter.filter.data.passed.total)],
      ["Failed", String(F.filter.filter.data.failed.total)],
    ]);
    // Each failed variant shows the terminal's line and the engine's reasons.
    const rows = within(within(panel).getByRole("table", { name: "Filter failures" })).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.querySelector("td")?.textContent)).toEqual(F.filter.filter.data.failed.first.map((v: any) => v.text));
    expect(rows[0].textContent).toContain(F.filter.filter.data.failed.first[0].reasons[0]);
    expect(screen.getByText("Current filter view").nextElementSibling?.textContent).toBe(`${variants.filteredCount} passed`);
  });

  it("Normalize Variants offers the VCF's contigs and 'None: trim only'", async () => {
    const calls = attach();
    await loadPlain();
    await tab("Normalize Variants");
    const select = (await screen.findByLabelText("Contig to map onto the loaded sequence")) as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(["None: trim only", ...F.state.contigs]);
    await fireEvent.click(screen.getByRole("button", { name: "Normalize variants" }));
    await screen.findByTestId("variants-normalized");
    expect(calls.find((c) => c.fn === "variants_normalize")!.args).toEqual({ contig: null });
    expect(screen.getByTestId("variants-normalized").textContent).toContain(F.normalize.notes[0]);
  });

  it("Export VCF saves the bridge's text under the bridge's file name", async () => {
    const created: Blob[] = [];
    Object.assign(URL, { createObjectURL: (blob: Blob) => (created.push(blob), "blob:x"), revokeObjectURL: () => undefined });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await loadPlain();
    await tab("Export VCF");
    await fireEvent.click(screen.getByRole("button", { name: "Export VCF" }));
    await screen.findByTestId("variants-exported");
    expect(names).toEqual([F.export_vcf.filename]);
    expect(created).toHaveLength(1);
    expect(await created[0].text()).toBe(F.export_vcf_text);
  });

  it("Export TSV saves the TSV text", async () => {
    const created: Blob[] = [];
    Object.assign(URL, { createObjectURL: (blob: Blob) => (created.push(blob), "blob:x"), revokeObjectURL: () => undefined });
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    await loadPlain();
    await tab("Export TSV");
    await fireEvent.click(screen.getByRole("button", { name: "Export TSV" }));
    await screen.findByTestId("variants-exported");
    expect(names).toEqual([F.export_tsv.filename]);
    expect(await created[0].text()).toBe(F.export_tsv_text);
  });

  it("Full Variant Report shows the engine's text", async () => {
    await loadPlain();
    await tab("Full Variant Report");
    await fireEvent.click(screen.getByRole("button", { name: "Show report" }));
    expect((await screen.findByTestId("variant-report-text")).textContent).toBe(F.report);
  });

  it("Self-Test shows the engine's N/N line", async () => {
    await openVariants();
    await tab("Self-Test");
    await fireEvent.click(screen.getByRole("button", { name: "Run self-test" }));
    expect(await screen.findByText(`${F.self_test.passed}/${F.self_test.total} tests passed.`)).toBeTruthy();
    expect(within(screen.getByTestId("self-test")).getAllByRole("listitem")).toHaveLength(F.self_test.total);
  });

  it("the filter view and the count come back from the engine's state (a reload)", async () => {
    attach({ variants_state: () => F.state_filtered });
    await openVariants();
    await waitFor(() => expect(variants.count).toBe(F.state_filtered.data.variants.total));
    expect(variants.filteredCount).toBe(F.state_filtered.filter.data.passed.total);
    expect(variants.criteria).toEqual(F.state_filtered.criteria);
    await tab("Filter Variants");
    const form = await screen.findByRole("form", { name: "Filter Variants" });
    expect((within(form).getByLabelText("Minimum QUAL") as HTMLInputElement).value).toBe(String(F.state_filtered.criteria.minimum_quality));
    await within(await screen.findByRole("tabpanel")).findByRole("table", { name: "Filter failures" });
  });

  it("a cancelled call leaves the NOTE and Run again repeats it; the state is read again", async () => {
    const calls = attach({
      variants_statistics: (n) => (n === 1 ? Promise.reject(Object.assign(new Error("The run was cancelled."), { kind: "cancelled" })) : F.statistics),
    });
    await loadPlain();
    await tab("Variant Statistics");
    const before = calls.filter((c) => c.fn === "variants_state").length;
    await fireEvent.click(screen.getByRole("button", { name: "Show statistics" }));
    await screen.findByText("Cancelled. Run the analysis again when you are ready.");
    await waitFor(() => expect(calls.filter((c) => c.fn === "variants_state").length).toBeGreaterThan(before));
    // A cancel is the user's own action: no ERROR.
    expect(session.notices).toEqual([]);
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    const panel = await screen.findByRole("tabpanel");
    await waitFor(() => expect(panel.querySelectorAll("dt")).toHaveLength(17));
    expect(screen.queryByText("Cancelled. Run the analysis again when you are ready.")).toBeNull();
  });

  it("a restore of the session (a cancel, an engine restart, a project) drops the old outputs and notes even when the count is the same", async () => {
    const calls = attach();
    await loadPlain();
    await tab("Variant Statistics");
    await fireEvent.click(screen.getByRole("button", { name: "Show statistics" }));
    await waitFor(() => expect(variants.statistics).not.toBeNull());
    expect(variants.loaded).not.toBeNull();
    const reads = calls.filter((c) => c.fn === "variants_state").length;
    session.restores += 1; // what `resync` and `restoreFrom` do
    await waitFor(() => expect(calls.filter((c) => c.fn === "variants_state").length).toBeGreaterThan(reads));
    await waitFor(() => expect(variants.statistics).toBeNull());
    expect(variants.loaded).toBeNull();
    expect(variants.count).toBeGreaterThan(0);
  });

  it("reset forgets the outputs and notes of the old session (a project is opened, the data are cleared)", async () => {
    attach();
    await loadPlain();
    expect(variants.loaded).not.toBeNull();
    variants.reset();
    expect(variants.loaded).toBeNull();
    expect(variants.count).toBe(0);
  });

  it("a result of a call that a later call overtook is dropped", async () => {
    let release: (value: unknown) => void = () => undefined;
    attach({ variants_statistics: () => new Promise((resolve) => (release = resolve)) });
    await loadPlain();
    await tab("Variant Statistics");
    await fireEvent.click(screen.getByRole("button", { name: "Show statistics" }));
    variants.reset(); // a new session: the old call no longer matters
    release(F.statistics);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(variants.statistics).toBeNull();
    expect(variants.count).toBe(0);
  });

  it("an empty set asks for variants first", async () => {
    await openVariants();
    for (const name of ["Normalize Variants", "Filter Variants", "Variant Statistics", "Compare Variant Sets", "Export VCF"]) {
      await tab(name);
      expect(screen.getByText("No variants loaded.")).toBeTruthy();
    }
  });
});
