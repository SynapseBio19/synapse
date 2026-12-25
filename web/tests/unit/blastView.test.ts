// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import BlastView from "../../src/app/modules/blast/BlastView.svelte";
import {
  BLAST_TABS, buttonOf, EVALUE_HELP, NAME_NOTICE, resumeQuestion, TERMINAL_ONLY,
} from "../../src/app/modules/blast/blastFormat";
import { downloadText } from "../../src/app/modules/shared/download";
import type { BlastJob } from "../../src/app/persistence/projectFile";
import JobStatus from "../../src/app/modules/blast/JobStatus.svelte";
import { blast, BlastStore, type Clock } from "../../src/app/state/blast.svelte";
import { session, type RecordInfo, type ResultView } from "../../src/app/state/session.svelte";
import fixture from "./blast-engine-fixture.json";

vi.mock("../../src/app/modules/shared/download", () => ({ downloadText: vi.fn() }));

// The bridge's own BLAST views for the recorded search (gen_blast_fixture.py): options, query, the collected result
// with its hits and evidence, the hit detail, taxonomy, both comparisons, the three exports and the self-test.
const CONSENT_SENTENCE =
  "The query sequence will be sent to NCBI (blast.ncbi.nlm.nih.gov) and processed on NCBI servers. Do not submit confidential or unpublished sequences unless this is acceptable.";
const NO_RELAY = "NCBI BLAST is not available in this web app yet: no relay is configured.";
const RID = fixture.submitted.rid;

const PUC: RecordInfo = {
  index: 0, identifier: "lacZ_fragment", description: "", length: 60, topology: "linear", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-lacz",
  source_name: "lacz.fasta",
};

function resultView(): ResultView {
  return structuredClone(fixture.view) as unknown as ResultView;
}

afterEach(() => {
  cleanup();
  blast.reset();
  blast.options = null;
  session.attach(null);
  session.records = [];
  session.selected = null;
  session.selectedOrf = null;
  session.notices = [];
  vi.mocked(downloadText).mockClear();
});

type Answers = Partial<Record<string, (args: any, n: number) => unknown>>;

function attach(answers: Answers = {}, relay = true) {
  const calls: { fn: string; args: any }[] = [];
  const counts: Record<string, number> = {};
  let jobs: BlastJob[] = [];
  const options = structuredClone(fixture.options) as any;
  options.relay_configured = relay;
  session.attach({
    async call(fn: string, args: any = {}) {
      calls.push({ fn, args });
      counts[fn] = (counts[fn] ?? 0) + 1;
      if (answers[fn]) return answers[fn]!(args, counts[fn]);
      switch (fn) {
        case "blast_options": return options;
        case "blast_query": return structuredClone(fixture.query);
        case "blast_submit":
          jobs = [{
            rid: RID, program: "blastn", database: "refseq_genomic", query_name: "lacZ_fragment", query_sha256: fixture.query.sha256,
            submitted_at: new Date().toISOString(), rtoe: 67, state: "WAITING", next_check_at: null, message: "",
            parameters: { evalue: 10, max_target_seqs: 5, word_size: null }, source: { record: 0 },
          }];
          return structuredClone(fixture.submitted);
        case "blast_resume_rid":
          jobs = [{
            rid: args.rid, program: null, database: null, query_name: null, query_sha256: null, submitted_at: null, rtoe: null,
            state: "WAITING", next_check_at: null, message: "", parameters: null, source: null,
          }];
          return jobs[0];
        case "blast_jobs": return jobs.map((job) => ({ ...job }));
        case "blast_job_update":
          jobs = jobs.map((job) => (job.rid === args.rid ? { ...job, ...args } : job));
          return jobs.find((job) => job.rid === args.rid);
        case "blast_hit": return structuredClone(fixture.hit);
        case "blast_taxonomy": return structuredClone(fixture.taxonomy);
        case "blast_compare": return structuredClone(fixture.one);
        case "blast_self_test": return structuredClone(fixture.selftest);
        case "page": return { items: [], total: 0 };
        case "session_state": return {};
      }
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  session.records = [PUC];
  session.selected = PUC;
  return { calls, setJobs: (value: BlastJob[]) => (jobs = value) };
}

async function open() {
  render(BlastView);
  const form = await screen.findByRole("form", { name: "BLAST search settings" });
  await waitFor(() => expect(screen.getByTestId("blast-query").textContent).toContain("lacZ_fragment"));
  return form;
}

describe("consent", () => {
  it("shows the engine's sentence and question; nothing is sent by opening, typing or Cancel; one submission on the confirming button", async () => {
    const { calls } = attach();
    const form = await open();
    expect(calls.map((c) => c.fn)).not.toContain("blast_submit");
    expect(fixture.options.texts.privacy_notice).toBe(CONSENT_SENTENCE);
    expect(buttonOf(fixture.options.texts.confirm_question)).toBe("Send this query to NCBI");

    await fireEvent.click(within(form).getByRole("button", { name: "Review and send" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(CONSENT_SENTENCE)).toBeTruthy();
    expect(calls.map((c) => c.fn)).not.toContain("blast_submit");
    await fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(calls.map((c) => c.fn)).not.toContain("blast_submit");

    await fireEvent.click(within(form).getByRole("button", { name: "Review and send" }));
    await fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Send this query to NCBI" }));
    await waitFor(() => expect(calls.filter((c) => c.fn === "blast_submit")).toHaveLength(1));
    expect(calls.find((c) => c.fn === "blast_submit")!.args).toEqual({
      source: { record: 0 }, program: "blastn", database: "core_nt", consent: true,
      parameters: { evalue: 10, max_target_seqs: 50, word_size: null },
    });
    // The request ID of the search is shown, copyable, with Stop waiting.
    expect(await screen.findByTestId("blast-rid")).toHaveProperty("textContent", RID);
    expect(screen.getByRole("button", { name: `Copy request ID ${RID}` })).toBeTruthy();
    expect(screen.getByTestId("blast-state").textContent).toBe("Waiting for NCBI");
  });

  it("adds the web-side sentence that the record's name is sent, beside the name, and leaves the engine's notice as it is", async () => {
    attach();
    const form = await open();
    await fireEvent.click(within(form).getByRole("button", { name: "Review and send" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(CONSENT_SENTENCE)).toBeTruthy();
    expect(NAME_NOTICE).toBe("The name shown above is sent with the sequence, as the FASTA header of the query. Names can contain project or sample names.");
    expect(within(dialog).getByTestId("name-notice").textContent).toBe(NAME_NOTICE);
    expect(dialog.textContent).toContain("Query: lacZ_fragment");
  });

  it("shows the NOTE and no Send button when no relay is configured", async () => {
    const { calls } = attach({}, false);
    render(BlastView);
    expect((await screen.findAllByText(NO_RELAY)).length).toBeGreaterThan(0);
    expect(fixture.options.texts.no_relay).toBe(NO_RELAY);
    expect(screen.getAllByText(NO_RELAY)[0].closest(".notice")!.textContent).toContain("NOTE");
    expect(screen.queryByRole("button", { name: /Review and send|Send this query to NCBI/ })).toBeNull();
    expect(screen.queryByRole("form", { name: "BLAST search settings" })).toBeNull();
    expect(calls.map((c) => c.fn)).not.toContain("blast_submit");
    await fireEvent.click(screen.getByRole("tab", { name: "Resume Search by Request ID" }));
    expect(screen.queryByRole("button", { name: "Resume search" })).toBeNull();
  });

  it("offers only the programs that accept the query and the databases of the program's type", async () => {
    attach();
    const form = await open();
    const programs = within(form).getByLabelText("Program") as HTMLSelectElement;
    expect([...programs.options].map((o) => o.value)).toEqual(fixture.query.compatible_programs);
    await fireEvent.change(programs, { target: { value: "blastx" } });
    const databases = within(form).getByLabelText("NCBI database") as HTMLSelectElement;
    expect([...databases.options].map((o) => o.value)).toEqual(
      fixture.options.remote_databases.filter((d) => d.type === "protein").map((d) => d.name),
    );
    expect(within(form).getByLabelText("E-value threshold")).toHaveProperty("value", "10");
    expect(within(form).getByLabelText("Maximum hits")).toHaveProperty("value", "50");
    expect(screen.getByTestId("evalue-help").textContent).toBe(EVALUE_HELP);
  });

  it("keeps the guide's E-value sentence", () => {
    const guide = readFileSync(resolve(process.cwd(), "../docs/USER_GUIDE.md"), "utf-8");
    expect(guide.replace(/\*\*/g, "").replace(/\s+/g, " ")).toContain(EVALUE_HELP);
  });
});

describe("resume by request ID", () => {
  it("asks the engine's question first; nothing is registered before Contact NCBI, then only the ID", async () => {
    const { calls } = attach();
    render(BlastView);
    await fireEvent.click(await screen.findByRole("tab", { name: "Resume Search by Request ID" }));
    const form = await screen.findByRole("form", { name: "Resume a BLAST search" });
    expect(form.textContent).toContain(fixture.options.texts.resume_notice);
    await fireEvent.input(within(form).getByLabelText("Request ID (RID)"), { target: { value: "ABC123" } });
    await fireEvent.click(within(form).getByRole("button", { name: "Resume search" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Contact NCBI for request ABC123?")).toBeTruthy();
    expect(resumeQuestion(fixture.options.texts.resume_question, "ABC123")).toBe("Contact NCBI for request ABC123?");
    expect(calls.map((c) => c.fn)).not.toContain("blast_resume_rid");
    await fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.map((c) => c.fn)).not.toContain("blast_resume_rid");
    await fireEvent.click(within(form).getByRole("button", { name: "Resume search" }));
    await fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Contact NCBI" }));
    await waitFor(() => expect(calls.filter((c) => c.fn === "blast_resume_rid")).toHaveLength(1));
    expect(calls.find((c) => c.fn === "blast_resume_rid")!.args).toEqual({ rid: "ABC123", consent: true });
    expect((await screen.findByTestId("blast-rid")).textContent).toBe("ABC123");
  });
});

describe("the job panel", () => {
  it("Stop waiting keeps the request ID and offers Wait again; a DONE job offers Collect again", async () => {
    const { setJobs } = attach();
    const job = { rid: RID, program: "blastn", database: "nt", query_name: "q", query_sha256: "00", submitted_at: "2026-12-01T10:00:00+00:00", rtoe: 67, state: "WAITING", next_check_at: Date.now() + 3_600_000, message: "", parameters: null, source: null } as BlastJob;
    setJobs([job]);
    render(BlastView);
    await blast.resumeAll();
    const row = await screen.findByTestId("blast-job");
    expect(within(row).getByTestId("blast-next").textContent).toMatch(/^\d\d:\d\d:\d\d UTC$/);
    await fireEvent.click(within(row).getByRole("button", { name: "Stop waiting" }));
    await waitFor(() => expect(screen.getByTestId("blast-state").textContent).toBe("Stopped waiting"));
    expect(screen.getByTestId("blast-rid").textContent).toBe(RID);
    expect(screen.getByRole("button", { name: "Wait again" })).toBeTruthy();
    blast.jobs = [{ ...job, state: "DONE" }];
    expect(await screen.findByRole("button", { name: "Collect again" })).toBeTruthy();
  });

  it("shows the busy text the relay's Retry-After asks for", async () => {
    attach({ blast_submit: () => ({ retry_after: 7 }) });
    const form = await open();
    await fireEvent.click(within(form).getByRole("button", { name: "Review and send" }));
    await fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Send this query to NCBI" }));
    expect((await screen.findByTestId("blast-busy")).textContent).toBe("NCBI searches are busy; trying again in 1 minute");
  });

  it("shows the engine's sentence of a refused search as an ERROR and keeps the form", async () => {
    attach({ blast_submit: () => { throw new Error("Nothing was sent. The query must be confirmed first."); } });
    const form = await open();
    await fireEvent.click(within(form).getByRole("button", { name: "Review and send" }));
    await fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Send this query to NCBI" }));
    expect(await within(form).findByText("Nothing was sent. The query must be confirmed first.")).toBeTruthy();
    expect(within(form).getByLabelText("E-value threshold")).toHaveProperty("value", "10");
  });
});

describe("the result", () => {
  async function withResult(answers: Answers = {}) {
    const harness = attach(answers);
    render(BlastView);
    await blast.loadOptions();
    blast.result = resultView();
    blast.resultRid = RID;
    await screen.findByTestId("blast-kpis");
    return harness;
  }

  it("has the terminal's entries as tabs, and In the terminal version lists the three that stay there", async () => {
    attach();
    render(BlastView);
    await screen.findByRole("tab", { name: "Run BLAST Search" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(BLAST_TABS.map((t) => t.label));
    expect(BLAST_TABS.map((t) => t.label)).toEqual([
      "Run BLAST Search", "Resume Search by Request ID", "Result Summary", "Hit Detail & Alignment", "Evidence Profile",
      "Taxonomic Overview", "Compare BLAST Runs", "Export Results", "Full BLAST Report", "BLAST Self-Test", "Supported Programs & Databases",
    ]);
    const terminal = screen.getByRole("region", { name: "In the terminal version" });
    expect(within(terminal).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Local BLAST+", "BLAST Database Manager", "Database Status"]);
    expect([...TERMINAL_ONLY]).toEqual(["Local BLAST+", "BLAST Database Manager", "Database Status"]);
  });

  it("lists the engine's hits with identity, coverage, the E-value text, bit score and evidence label", async () => {
    await withResult();
    const rows = screen.getAllByTestId("blast-hit-row");
    expect(rows).toHaveLength(fixture.ranked_hits.length);
    const first = fixture.ranked_hits[0];
    const cells = within(rows[0]).getAllByRole("cell").map((c) => c.textContent!.trim());
    expect(cells[0]).toBe(first.accession);
    expect(cells[1]).toBe(first.best_identity_text);
    expect(cells[2]).toBe(first.best_coverage_text);
    expect(cells[3]).toBe(first.best_evalue_text);
    expect(cells[3]).toBe("1e-25");
    expect(cells[4]).toBe(first.best_bit_score_text);
    expect(cells[5]).toBe(fixture.evidence_profile[0].evidence_band);
    expect(screen.getByTestId("blast-kpis").textContent).toContain(RID);
    for (const limitation of fixture.view.limitations) expect(screen.getByText(limitation)).toBeTruthy();
  });

  it("opens the detail of a hit with every alignment from the engine", async () => {
    const { calls } = await withResult();
    await fireEvent.click(screen.getByRole("button", { name: "Hit detail 1" }));
    const facts = await screen.findByTestId("blast-hit-facts");
    expect(calls.find((c) => c.fn === "blast_hit")!.args).toEqual({ result_id: fixture.view.result_id, rank: 1 });
    expect(facts.textContent).toContain(fixture.hit.hit.definition);
    expect(facts.textContent).toContain(fixture.hit.taxonomy_source);
    for (const hsp of fixture.hit.hit.hsps) expect(screen.getByText(hsp.line)).toBeTruthy();
    for (const alignment of fixture.hit.alignments) {
      const pre = screen.getByLabelText(`Alignment of HSP ${alignment.number}`);
      expect(pre.textContent).toBe(alignment.text);
    }
  });

  it("shows the evidence profile, the taxonomy and the comparison (the engine's sentence with one run, its figures with two)", async () => {
    await withResult();
    await fireEvent.click(screen.getByRole("tab", { name: "Evidence Profile" }));
    const profile = await screen.findByTestId("blast-evidence");
    expect(profile.textContent).toContain(fixture.evidence_profile[0].evidence_band);
    expect(profile.textContent).toContain(fixture.evidence_profile[0].evidence_score_text);
    for (const note of fixture.evidence_profile[0].notes) expect(profile.textContent).toContain(note);
    expect(screen.getByText(EVALUE_HELP)).toBeTruthy();

    await fireEvent.click(screen.getByRole("tab", { name: "Taxonomic Overview" }));
    const taxonomy = await screen.findByTestId("blast-taxonomy");
    expect(taxonomy.textContent).toContain(`Hits analyzed${fixture.taxonomy.hits_analyzed}`);
    expect(screen.getByRole("row", { name: `${fixture.taxonomy.groups[0].name} ${fixture.taxonomy.groups[0].hits}` })).toBeTruthy();

    await fireEvent.click(screen.getByRole("tab", { name: "Compare BLAST Runs" }));
    expect(await screen.findByText(fixture.options.texts.compare_needs_second_run)).toBeTruthy();
  });

  it("compares two runs with the engine's lists", async () => {
    await withResult({ blast_compare: () => structuredClone(fixture.compare) });
    await fireEvent.click(screen.getByRole("tab", { name: "Compare BLAST Runs" }));
    const facts = await screen.findByTestId("blast-compare");
    const compare = fixture.compare as any;
    expect(facts.textContent).toContain(`Query A${compare.query_a}`);
    expect(facts.textContent).toContain(`Common hits${compare.common_accessions.length}`);
    const row = compare.differences[0];
    expect(screen.getByRole("row", { name: `${row.accession} ${row.identity} ${row.coverage}` })).toBeTruthy();
  });

  it("downloads each export as the engine wrote it, under its file name", async () => {
    const calls: any[] = [];
    await withResult({
      blast_export: (args) => {
        calls.push(args);
        const item = (fixture.exports as any)[args.fmt];
        return { filename: `synapse_blast_20261207_120000${item.filename_suffix}`, text_result_id: `blast_export-${args.fmt}`, text: { total: item.total, first: item.first } };
      },
      text_window: (args) => {
        const fmt = String(args.result_id).replace("blast_export-", "");
        const text = [...(fixture.exports as any)[fmt].text];
        return { start: args.start, text: text.slice(args.start, args.start + args.length).join(""), total_length: text.length };
      },
    });
    await fireEvent.click(screen.getByRole("tab", { name: "Export Results" }));
    const group = await screen.findByRole("group", { name: "Export the result" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent!.trim())).toEqual(["JSON", "CSV", "Text"]);
    for (const [label, fmt] of [["JSON", "json"], ["CSV", "csv"], ["Text", "txt"]] as const) {
      vi.mocked(downloadText).mockClear();
      await fireEvent.click(within(group).getByRole("button", { name: label }));
      await waitFor(() => expect(downloadText).toHaveBeenCalledTimes(1));
      const [name, parts] = vi.mocked(downloadText).mock.calls[0];
      expect(name).toBe(`synapse_blast_20261207_120000.${fmt}`);
      expect((parts as string[]).join("")).toBe((fixture.exports as any)[fmt].text);
    }
    expect(calls.map((c) => c.fmt)).toEqual(["json", "csv", "txt"]);
  });

  it("shows the full report as the engine's text export", async () => {
    await withResult({
      blast_export: () => ({ filename: "x.txt", text_result_id: "blast_export-1", text: { total: [...fixture.exports.txt.text].length, first: fixture.exports.txt.text } }),
    });
    await fireEvent.click(screen.getByRole("tab", { name: "Full BLAST Report" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Show the full report" }));
    const report = await screen.findByTestId("blast-report");
    expect(report.textContent).toBe(fixture.exports.txt.text);
  });

  it("runs the self-test and shows the engine's per-check results, failures included", async () => {
    const failing = structuredClone(fixture.selftest);
    failing.tests[0] = { ...failing.tests[0], passed: false, detail: "an expected identity difference" };
    failing.passed = failing.total - 1;
    attach({ blast_self_test: () => failing });
    render(BlastView);
    await fireEvent.click(await screen.findByRole("tab", { name: "BLAST Self-Test" }));
    await fireEvent.click(screen.getByRole("button", { name: "Run BLAST Self-Test" }));
    const list = await screen.findByTestId("selftest");
    expect(within(list).getAllByRole("listitem")).toHaveLength(failing.total);
    expect(list.textContent).toContain(`FAIL ${failing.tests[0].name}: an expected identity difference`);
    expect(screen.getByTestId("selftest-total").textContent).toBe(`${failing.passed} of ${failing.total} checks passed`);
  });

  it("lists the supported programs and remote databases of the engine", async () => {
    attach();
    render(BlastView);
    await fireEvent.click(await screen.findByRole("tab", { name: "Supported Programs & Databases" }));
    const programs = await screen.findByRole("table", { name: "Programs" });
    expect(within(programs).getAllByRole("row")).toHaveLength(fixture.options.programs.length + 1);
    const databases = screen.getByRole("table", { name: "Remote databases" });
    for (const database of fixture.options.remote_databases) expect(within(databases).getByRole("row", { name: new RegExp(`^${database.name} `) })).toBeTruthy();
  });
});

describe("dialog focus", () => {
  it("is modal and gives the focus back to the button that opened it on Cancel, Escape and the confirming button", async () => {
    attach();
    const form = await open();
    const opener = within(form).getByRole("button", { name: "Review and send" });
    for (const close of ["Cancel", "Escape"]) {
      opener.focus();
      await fireEvent.click(opener);
      const dialog = await screen.findByRole("alertdialog");
      expect(dialog.getAttribute("aria-modal")).toBe("true");
      await waitFor(() => expect(document.activeElement).toBe(dialog));
      // The privacy policy is a link of the dialog; a new tab keeps the question open.
      const policy = within(dialog).getByRole("link", { name: "Privacy policy (opens in a new tab)" });
      expect(policy.getAttribute("href")).toBe("/privacy/");
      expect(policy.getAttribute("target")).toBe("_blank");
      expect(policy.getAttribute("rel")).toBe("noopener");
      // Tab stays inside: from the last control (the link) it goes to the first, Shift+Tab from the first to the last.
      const buttons = [...within(dialog).getAllByRole("button"), policy];
      buttons[buttons.length - 1].focus();
      await fireEvent.keyDown(buttons[buttons.length - 1], { key: "Tab" });
      expect(document.activeElement).toBe(buttons[0]);
      await fireEvent.keyDown(buttons[0], { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(buttons[buttons.length - 1]);
      if (close === "Cancel") await fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      else await fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(document.activeElement).toBe(opener);
    }
  });

  it("gives the focus back after the resume dialog's confirmation too", async () => {
    attach();
    render(BlastView);
    await fireEvent.click(await screen.findByRole("tab", { name: "Resume Search by Request ID" }));
    const form = await screen.findByRole("form", { name: "Resume a BLAST search" });
    await fireEvent.input(within(form).getByLabelText("Request ID (RID)"), { target: { value: "ABC123" } });
    const opener = within(form).getByRole("button", { name: "Resume search" });
    opener.focus();
    await fireEvent.click(opener);
    await fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

class StepClock implements Clock {
  t = 1_800_000_000_000;
  private id = 0;
  private timers: { id: number; at: number; fn: () => void }[] = [];
  now() { return this.t; }
  setTimeout(fn: () => void, ms: number) { this.id += 1; this.timers.push({ id: this.id, at: this.t + ms, fn }); return this.id; }
  clearTimeout(handle: unknown) { this.timers = this.timers.filter((timer) => timer.id !== handle); }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      const due = this.timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((timer) => timer !== due);
      this.t = due.at;
      due.fn();
    }
    this.t = end;
  }
}

describe("the job panel's time is the store's clock", () => {
  it("elapsed time and the next status request follow a fake store clock, not Date.now", async () => {
    const clock = new StepClock();
    const store = new BlastStore(clock, { call: async () => ({}) as never });
    const submitted = new Date(clock.t - 5_000).toISOString();
    store.jobs = [{
      rid: RID, program: "blastn", database: "nt", query_name: "q", query_sha256: "00", submitted_at: submitted, rtoe: 67,
      state: "WAITING", next_check_at: clock.t + 62_000, message: "", parameters: null, source: null,
    }];
    render(JobStatus, { store });
    expect(screen.getByTestId("blast-elapsed").textContent).toBe("00:05");
    expect(screen.getByTestId("blast-next").textContent).toBe(`${new Date(clock.t + 62_000).toISOString().slice(11, 19)} UTC`);
    clock.advance(60_000);
    await waitFor(() => expect(screen.getByTestId("blast-elapsed").textContent).toBe("01:05"));
    store.reset();
  });

  it("shows the relay's busy text on the job when a collection is asked to wait", async () => {
    const clock = new StepClock();
    const job = {
      rid: RID, program: "blastn", database: "nt", query_name: "q", query_sha256: "00", submitted_at: null, rtoe: null,
      state: "DONE", next_check_at: null, message: "", parameters: null, source: null,
    } as BlastJob;
    const store = new BlastStore(clock, {
      call: async (fn: string, args?: any) => {
        if (fn === "blast_options") return structuredClone(fixture.options) as never;
        if (fn === "blast_jobs") return [job] as never;
        if (fn === "blast_status") return { status: "READY" } as never;
        if (fn === "blast_collect") return { retry_after: 600 } as never;
        return { ...job, ...args } as never;
      },
    });
    store.jobs = [job];
    await store.loadOptions();
    render(JobStatus, { store });
    await fireEvent.click(screen.getByRole("button", { name: "Collect again" }));
    await waitFor(() => expect(store.jobs[0].state).toBe("WAITING"));
    clock.advance(0);
    expect((await screen.findByTestId("blast-job-busy")).textContent).toBe("NCBI searches are busy; trying again in 10 minutes");
    store.reset();
  });
});
