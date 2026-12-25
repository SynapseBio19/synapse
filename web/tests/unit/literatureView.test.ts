// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EngineError } from "../../src/app/engine/protocol";
import LiteratureView from "../../src/app/modules/literature/LiteratureView.svelte";
import {
  completenessText, consentText, DEFAULT_SOURCES, LITERATURE_TABS, LOOKUP_NOTICE, providerNames, pyFloat, RANKING_CAUTION,
} from "../../src/app/modules/literature/literatureFormat";
import { downloadText } from "../../src/app/modules/shared/download";
import { resetLiteratureState } from "../../src/app/state/literature.svelte";
import { session, type RecordInfo, type ResultView } from "../../src/app/state/session.svelte";
import fixture from "./literature-engine-fixture.json";

vi.mock("../../src/app/modules/shared/download", () => ({ downloadText: vi.fn() }));

// The bridge's own Literature views for the recorded query (gen_literature_fixture.py): the context, the sources
// texts, a search over PubMed, Europe PMC and OpenAlex, the same search with the PubMed search answering 503, the
// first article's record and the RIS export.
type Kind = "search" | "failed";
const FIXTURE = fixture as unknown as Record<Kind, Pick<ResultView, "parameters" | "warnings" | "limitations" | "input_description" | "data">>;
const articlesOf = (kind: Kind): any[] => (FIXTURE[kind].data as any).run.articles.first;

function view(id: string, kind: Kind = "search"): ResultView {
  return {
    ...structuredClone(FIXTURE[kind]), result_id: id, module: "literature", input_sha256: null, synapse_version: "1.0",
    python_version: "3.14", created_at: "2026-12-07T10:00:00+00:00",
  };
}

const PUC: RecordInfo = {
  index: 0, identifier: "L09137.2", description: "", length: 2686, topology: "circular", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "sha-puc",
  source_name: "pUC19.fasta",
};

afterEach(() => {
  cleanup();
  resetLiteratureState();
  session.attach(null);
  session.attachNetwork(null);
  session.records = [];
  session.selected = null;
  session.selectedOrf = null;
  session.notices = [];
  vi.mocked(downloadText).mockClear();
});

type Answers = Partial<Record<string, (n: number, args: any) => unknown>>;

function attach(answers: Answers = {}) {
  const analysis: { fn: string; args: any }[] = [];
  session.attach({
    async call(fn: string, args: any = {}) {
      analysis.push({ fn, args });
      if (fn === "literature_context") return structuredClone(fixture.context);
      if (fn === "literature_sources_info") return structuredClone(fixture.sources);
      return {};
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  const network: { fn: string; args: any }[] = [];
  const counts: Record<string, number> = {};
  const cancel = vi.fn(async () => undefined);
  session.attachNetwork({
    async call(fn: string, args: any = {}) {
      network.push({ fn, args });
      counts[fn] = (counts[fn] ?? 0) + 1;
      if (answers[fn]) return answers[fn]!(counts[fn], args);
      if (fn === "literature_search") return view("literature-1");
      return {};
    },
    cancel,
  } as any);
  session.records = [PUC];
  session.selected = PUC;
  return { analysis, network, cancel };
}

async function open() {
  render(LiteratureView);
  const form = await screen.findByRole("form", { name: "Literature search settings" });
  await waitFor(() => expect((within(form).getByLabelText("Search query") as HTMLInputElement).value).not.toBe(""));
  return form;
}

async function search(form: HTMLElement) {
  await fireEvent.click(within(form).getByRole("button", { name: "Search literature" }));
  const dialog = await screen.findByRole("alertdialog");
  await fireEvent.click(within(dialog).getByRole("button", { name: "Search" }));
}

const titles = () => within(screen.getByRole("list", { name: "Ranked articles" })).getAllByRole("heading", { level: 3 }).map((h) => h.textContent!.replace(/^\s*\d+\.\s*/, "").trim());

describe("consent sentence", () => {
  it("names the selected providers: one, two, three and four", () => {
    expect(consentText(["pubmed"])).toBe("The query will be sent to PubMed.");
    expect(consentText(["pubmed", "europe_pmc"])).toBe("The query will be sent to PubMed and Europe PMC.");
    expect(consentText(["pubmed", "europe_pmc", "openalex"])).toBe("The query will be sent to PubMed, Europe PMC and OpenAlex.");
    expect(consentText(["pubmed", "europe_pmc", "openalex", "crossref"])).toBe("The query will be sent to PubMed, Europe PMC, OpenAlex and Crossref.");
    expect(providerNames([])).toBe("");
  });

  it("keeps its sentence and adds the one about the metadata lookups, whatever is ticked", async () => {
    attach();
    const form = await open();
    expect(LOOKUP_NOTICE).toBe(
      "Synapse then looks up missing details of up to 12 of the found articles by PMID or DOI at Europe PMC, PubMed and Crossref, even if you did not select them.",
    );
    await fireEvent.click(within(form).getByRole("button", { name: "Search literature" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/^The query will be sent to/).textContent).toBe("The query will be sent to PubMed, Europe PMC and OpenAlex.");
    expect(within(dialog).getByTestId("lookup-notice").textContent).toBe(LOOKUP_NOTICE);
  });

  it("is what the dialog shows for the boxes that are ticked", async () => {
    attach();
    const form = await open();
    const dialogText = async () => {
      await fireEvent.click(within(form).getByRole("button", { name: "Search literature" }));
      const dialog = await screen.findByRole("alertdialog");
      const text = within(dialog).getByText(/^The query will be sent to/).textContent;
      await fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      return text;
    };
    expect(await dialogText()).toBe("The query will be sent to PubMed, Europe PMC and OpenAlex.");
    await fireEvent.click(within(form).getByLabelText("Crossref"));
    expect(await dialogText()).toBe("The query will be sent to PubMed, Europe PMC, OpenAlex and Crossref.");
    await fireEvent.click(within(form).getByLabelText("OpenAlex"));
    await fireEvent.click(within(form).getByLabelText("Europe PMC"));
    expect(await dialogText()).toBe("The query will be sent to PubMed and Crossref.");
    await fireEvent.click(within(form).getByLabelText("Crossref"));
    expect(await dialogText()).toBe("The query will be sent to PubMed.");
  });
});

describe("nothing is sent before the dialog's confirmation", () => {
  it("shows the suggestion, makes no search call on opening, on the button or on Cancel, and one call on the dialog's Search", async () => {
    const { analysis, network } = attach();
    const form = await open();
    const query = within(form).getByLabelText("Search query") as HTMLInputElement;
    expect(query.value).toBe(fixture.context.suggested_query);
    expect(screen.getByTestId("suggestion").textContent).toContain(fixture.context.suggested_query);
    expect(analysis.some((c) => c.fn === "literature_context")).toBe(true);
    expect(network).toEqual([]);

    await fireEvent.click(within(form).getByRole("button", { name: "Search literature" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(network).toEqual([]);
    await fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(network).toEqual([]);

    await search(form);
    await screen.findByRole("list", { name: "Ranked articles" });
    expect(network.filter((c) => c.fn === "literature_search")).toHaveLength(1);
    expect(network[0].args).toEqual({
      query: fixture.context.suggested_query, sources: DEFAULT_SOURCES, max_results: 30, date_from: null, date_to: null,
      open_access_only: false, sort: "relevance", context: fixture.context, consent: true,
    });
  });

  it("keeps a query the user typed when the record changes, and offers no search without a query or a source", async () => {
    const { network, analysis } = attach();
    const form = await open();
    const query = within(form).getByLabelText("Search query") as HTMLInputElement;
    const button = within(form).getByRole("button", { name: "Search literature" }) as HTMLButtonElement;
    await fireEvent.input(query, { target: { value: "" } });
    expect(button.disabled).toBe(true);
    await fireEvent.input(query, { target: { value: "BRCA1 DNA repair" } });
    expect(button.disabled).toBe(false);
    // Another record is selected: the suggestion is asked again but the typed query stays.
    const before = analysis.filter((c) => c.fn === "literature_context").length;
    session.selected = { ...PUC, index: 1, identifier: "OTHER", sha256: "sha-other" };
    await waitFor(() => expect(analysis.filter((c) => c.fn === "literature_context").length).toBe(before + 1));
    await Promise.resolve();
    expect(query.value).toBe("BRCA1 DNA repair");
    for (const name of ["PubMed", "Europe PMC", "OpenAlex"]) await fireEvent.click(within(form).getByLabelText(name));
    expect(button.disabled).toBe(true);
    await fireEvent.click(within(form).getByLabelText("PubMed"));
    await fireEvent.click(button);
    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(network).toEqual([]);
  });
});

describe("the consent dialog", () => {
  it("is modal, takes the focus, traps Tab and gives the focus back on Cancel and Escape, and searches on the confirming button", async () => {
    const { network } = attach();
    const form = await open();
    const opener = within(form).getByRole("button", { name: "Search literature" });
    for (const close of ["Cancel", "Escape", "Search"]) {
      opener.focus();
      await fireEvent.click(opener);
      const dialog = await screen.findByRole("alertdialog");
      expect(dialog.getAttribute("aria-modal")).toBe("true");
      await waitFor(() => expect(document.activeElement).toBe(dialog));
      const policy = within(dialog).getByRole("link", { name: "Privacy policy (opens in a new tab)" });
      expect([policy.getAttribute("href"), policy.getAttribute("target"), policy.getAttribute("rel")]).toEqual(["/privacy/", "_blank", "noopener"]);
      const buttons = [...within(dialog).getAllByRole("button"), policy];
      buttons[buttons.length - 1].focus();
      await fireEvent.keyDown(buttons[buttons.length - 1], { key: "Tab" });
      expect(document.activeElement).toBe(buttons[0]);
      await fireEvent.keyDown(buttons[0], { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(buttons[buttons.length - 1]);
      if (close === "Escape") await fireEvent.keyDown(dialog, { key: "Escape" });
      else await fireEvent.click(within(dialog).getByRole("button", { name: close }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      // After "Search" the form is busy (its button disabled) and the results take over: the focus is not asserted.
      if (close === "Search") await screen.findByRole("list", { name: "Ranked articles" });
      else expect(document.activeElement).toBe(opener);
    }
    expect(network.filter((c) => c.fn === "literature_search")).toHaveLength(1);
  });

  it("does not search when the last provider is unticked while the dialog is open", async () => {
    const { network } = attach();
    const form = await open();
    await fireEvent.click(within(form).getByRole("button", { name: "Search literature" }));
    const dialog = await screen.findByRole("alertdialog");
    const { literature } = await import("../../src/app/state/literature.svelte");
    for (const id of Object.keys(literature.sources)) (literature.sources as Record<string, boolean>)[id] = false;
    await fireEvent.click(within(dialog).getByRole("button", { name: "Search" }));
    expect(network).toEqual([]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(literature.error).toBe("Enter a query and choose at least one source.");
  });
});

describe("frame and results", () => {
  it("shows an ERROR notice when the engine's source texts cannot be read", async () => {
    attach();
    session.attach({
      async call(fn: string) {
        if (fn === "literature_sources_info") throw new EngineError("internal", "boom");
        if (fn === "literature_context") return structuredClone(fixture.context);
        return {};
      },
      cancel: async () => undefined,
      setRestoreState: () => undefined,
    });
    render(LiteratureView);
    await screen.findByRole("form", { name: "Literature search settings" });
    await fireEvent.click(screen.getByRole("tab", { name: "Data Sources & Scientific Limitations" }));
    expect((await screen.findByText(/could not be read from the engine/)).textContent).toContain("ERROR");
  });

  it("has the terminal's menu entries as tabs and shows the engine's sources and limitations", async () => {
    attach();
    await open();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(LITERATURE_TABS.map((t) => t.label));
    expect(LITERATURE_TABS.map((t) => t.label)).toEqual(["New Literature Search", "Literature search results", "Data Sources & Scientific Limitations"]);
    await fireEvent.click(screen.getByRole("tab", { name: "Data Sources & Scientific Limitations" }));
    const info = await screen.findByTestId("sources-info");
    expect(info.textContent).toContain(fixture.sources.sources);
    for (const note of fixture.sources.notes) expect(info.textContent).toContain(note);
  });

  it("lists the engine's articles in its order with its scores, the caution and the status of each source", async () => {
    attach();
    const form = await open();
    await search(form);
    await screen.findByRole("list", { name: "Ranked articles" });
    const articles = articlesOf("search");
    expect(titles()).toEqual(articles.map((a) => a.title));
    expect(screen.getByTestId("ranking-caution").textContent).toBe("Rankings are a starting point for reading, not a judgement of quality.");
    expect(RANKING_CAUTION).toBe("Rankings are a starting point for reading, not a judgement of quality.");
    const first = screen.getAllByRole("listitem").filter((li) => li.classList.contains("article"))[0];
    expect(first.textContent).toContain(`Relevance: ${pyFloat(articles[0].relevance_score)} / 100 (${fixture.sources.labels.relevance})`);
    expect(first.textContent).toContain(`Metadata completeness: ${completenessText(articles[0].metadata.metadata_completeness)} (${fixture.sources.labels.completeness})`);
    // The engine's limitations of the result are shown beside the results.
    for (const limitation of fixture.search.limitations) expect(screen.getByText(limitation)).toBeTruthy();
    const run = (fixture.search.data as any).run;
    const status = screen.getByRole("table", { name: "Source status" });
    for (const [source, text] of Object.entries(run.source_status)) expect(within(status).getByRole("row", { name: `${source} ${text}` })).toBeTruthy();
    expect(screen.getByTestId("literature-kpis").textContent).toContain(String(run.total_results_after_deduplication));
    expect(screen.getByTestId("article-count").textContent).toBe(`${articles.length} of ${articles.length} shown`);
  });

  it("shows a failing provider's status and the engine's error line while the other sources' articles stay", async () => {
    attach({ literature_search: () => view("literature-2", "failed") });
    const form = await open();
    await search(form);
    const status = await screen.findByRole("table", { name: "Source status" });
    expect(within(status).getByRole("row", { name: "pubmed FAILED" })).toBeTruthy();
    const error = (fixture.failed.data as any).run.errors[0] as string;
    expect(screen.getByText(error)).toBeTruthy();
    expect(titles()).toEqual(articlesOf("failed").map((a) => a.title));
  });

  it("formats the engine's numbers as Python prints them", () => {
    expect(pyFloat(100)).toBe("100.0");
    expect(pyFloat(73.33)).toBe("73.33");
    expect(completenessText(0.857)).toBe("86%");
    expect(completenessText(1)).toBe("100%");
    expect(completenessText(0.125)).toBe("12%"); // 12.5 rounds half to even, as Python's f"{0.125:.0%}"
  });

  it("opens the detail of an article from the bridge by its 0-based index and goes back", async () => {
    const { network } = attach({ literature_article: () => structuredClone(fixture.article) });
    const form = await open();
    await search(form);
    await fireEvent.click(await screen.findByRole("button", { name: "Article detail 1" }));
    const facts = await screen.findByTestId("article-facts");
    expect(network.find((c) => c.fn === "literature_article")!.args).toEqual({ result_id: "literature-1", index: 0 });
    expect(facts.textContent).toContain(fixture.article.title);
    expect(facts.textContent).toContain(fixture.article.authors.join(", "));
    expect(screen.getByTestId("article-components").textContent).toContain(fixture.article.relevance_components.ranking_method);
    await fireEvent.click(screen.getByRole("button", { name: "Back to results" }));
    expect(await screen.findByRole("list", { name: "Ranked articles" })).toBeTruthy();
  });

  it("reads the rest of a list longer than the worker's first window with page", async () => {
    const long = view("literature-1");
    const run = (long.data as any).run;
    const extra = structuredClone(run.articles.first.slice(0, 2));
    run.articles.total += 2;
    const { network } = attach({ literature_search: () => long, page: () => ({ items: extra, total: run.articles.total }) });
    const form = await open();
    await search(form);
    await screen.findByRole("list", { name: "Ranked articles" });
    await fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }));
    await waitFor(() => expect(screen.getByTestId("article-count").textContent).toBe(`${run.articles.total} of ${run.articles.total} shown`));
    expect(network.find((c) => c.fn === "page")!.args).toEqual({ result_id: "literature-1", field: "run.articles", offset: run.articles.first.length, limit: 100 });
  });
});

describe("export", () => {
  it("reads the whole text through the network worker's windows and saves it under the engine's file name", async () => {
    const full = fixture.export.text;
    const firstCut = fixture.export.first;
    const { network } = attach({
      literature_export: () => ({ filename: "synapse_literature_20261207_120000.ris", text_result_id: "literature_export-1", text: { total: [...full].length, first: firstCut } }),
      text_window: (_n, args) => ({ start: args.start, text: [...full].slice(args.start, args.start + args.length).join(""), total_length: [...full].length }),
    });
    const form = await open();
    await search(form);
    await fireEvent.click(await screen.findByRole("button", { name: "RIS" }));
    await waitFor(() => expect(downloadText).toHaveBeenCalledTimes(1));
    const [name, parts, mime] = vi.mocked(downloadText).mock.calls[0];
    expect(name).toBe("synapse_literature_20261207_120000.ris");
    expect((parts as string[]).join("")).toBe(full);
    expect(mime).toBe("application/x-research-info-systems");
    expect(network.find((c) => c.fn === "literature_export")!.args).toEqual({ result_id: "literature-1", fmt: "ris" });
    const windows = network.filter((c) => c.fn === "text_window");
    expect(windows[0].args).toEqual({ result_id: "literature_export-1", field: "text", start: [...firstCut].length, length: 20000 });
  });

  it("offers JSON, CSV, text, RIS and BibTeX", async () => {
    attach();
    const form = await open();
    await search(form);
    const group = await screen.findByRole("group", { name: "Export the search" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent!.trim())).toEqual(["JSON", "CSV", "Text", "RIS", "BibTeX"]);
  });
});

describe("running and cancelling", () => {
  it("shows the running search with Cancel; Cancel restarts only the network worker and keeps the session's results", async () => {
    let reject: (e: unknown) => void = () => undefined;
    const { cancel, analysis } = attach({ literature_search: () => new Promise((_, r) => (reject = r)) });
    session.results = { overview: view("overview-1") };
    const form = await open();
    await search(form);
    const job = await screen.findByTestId("literature-job");
    await fireEvent.click(within(job).getByRole("button", { name: "Cancel" }));
    expect(cancel).toHaveBeenCalledTimes(1);
    reject(new EngineError("cancelled", "The run was cancelled."));
    expect(await screen.findByText("Cancelled. Run the analysis again when you are ready.")).toBeTruthy();
    expect(screen.queryByTestId("literature-job")).toBeNull();
    expect(session.results.overview).toBeTruthy();
    expect(analysis.some((c) => c.fn === "cancel")).toBe(false);
    // The form is usable again.
    expect((within(form).getByRole("button", { name: "Search literature" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows the engine's refusal of an invalid setting as an ERROR and keeps the form", async () => {
    attach({ literature_search: () => { throw new EngineError("input", "max_results must be between 1 and 200."); } });
    const form = await open();
    await fireEvent.input(within(form).getByLabelText("Maximum results per source"), { target: { value: "0" } });
    await search(form);
    expect(await screen.findByText("max_results must be between 1 and 200.")).toBeTruthy();
    expect((within(form).getByLabelText("Maximum results per source") as HTMLInputElement).value).toBe("0");
  });
});
