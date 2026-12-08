// SPDX-License-Identifier: AGPL-3.0-or-later
// The Literature module's state and actions. It lives outside the view so that a search survives leaving the module
// and coming back. The search itself runs in the network worker (`session.network`); nothing is sent to a provider
// before the user confirms the consent dialog, and the network worker is not even started before that.
import { downloadText } from "../modules/shared/download";
import {
  DEFAULT_MAX_RESULTS, DEFAULT_SOURCES, EXPORTS, PROVIDERS, selectedProviders,
  type Article, type ExportFormat, type LiteratureContext, type LiteratureRun, type LiteratureTab, type SortId,
} from "../modules/literature/literatureFormat";
import { readWindowedText, session, type LiteratureSources, type ResultView, type RunStatus, type WindowedText } from "./session.svelte";

/** The articles are shown a page at a time; the rest of a long list is read from the worker on demand. */
export const PAGE_SIZE = 25;
const FETCH_SIZE = 100;

function initialSources(): Record<string, boolean> {
  return Object.fromEntries(PROVIDERS.map((p) => [p.id, DEFAULT_SOURCES.includes(p.id)]));
}

const initial = () => ({
  tab: "search" as LiteratureTab,
  query: "",
  /** True once the user typed in the query box; the suggestion then no longer replaces it. */
  queryTouched: false,
  suggestion: null as LiteratureContext | null,
  /** The engine's texts (sources, limitations, fixed phrases of the result screens); null until loaded. */
  info: null as LiteratureSources | null,
  /** The engine's texts could not be read. */
  infoFailed: false,
  sources: initialSources(),
  maxResults: DEFAULT_MAX_RESULTS,
  dateFrom: "",
  dateTo: "",
  openAccess: false,
  sort: "relevance" as SortId,
  /** The consent dialog is open (the query has not been sent). */
  consentOpen: false,
  status: "idle" as RunStatus,
  /** The engine's message when a search could not run (input error or failure); the form stays as it was. */
  error: null as string | null,
  /** A finished search: the engine's view (its run holds the first articles) and the articles loaded so far. */
  view: null as ResultView | null,
  articles: [] as Article[],
  /** How many of the loaded articles the list shows. */
  shown: PAGE_SIZE,
  /** The article whose detail is open: its 0-based index in the list and the engine's record. */
  detail: null as { index: number; article: Article } | null,
  exporting: null as ExportFormat | null,
});

export const literature = $state(initial());

export function resetLiteratureState(): void {
  Object.assign(literature, initial());
}

export function runOf(view: ResultView | null): LiteratureRun | null {
  return view ? ((view.data as { run?: LiteratureRun }).run ?? null) : null;
}

/** The sources chosen on the form, in the terminal's order. */
export function chosenSources(): string[] {
  return selectedProviders(literature.sources);
}

/** The search can be offered: a query and at least one provider. */
export function canSearch(): boolean {
  return literature.query.trim() !== "" && chosenSources().length > 0;
}

/** Takes the engine's suggestion for the selected record and ORF; it fills the query box until the user types. */
let suggestionRun = 0;
export async function loadSuggestion(): Promise<void> {
  const mine = ++suggestionRun;
  const context = await session.literatureContext();
  // A later call (another record or ORF) owns the suggestion; an older answer arriving late is dropped.
  if (mine !== suggestionRun) return;
  literature.suggestion = context;
  if (!literature.queryTouched) literature.query = context?.suggested_query ?? "";
}

/** The engine's own texts of the sources, the limitations and the fixed phrases of the result screens. */
export async function loadInfo(): Promise<void> {
  if (literature.info) return;
  const info = await session.literatureSources();
  literature.info = info;
  literature.infoFailed = info === null;
}

/** The "Search literature" button: only opens the consent dialog; nothing is sent. */
export function requestSearch(): void {
  literature.error = null;
  if (canSearch()) literature.consentOpen = true;
}

export function dismissConsent(): void {
  literature.consentOpen = false;
}

function arguments_(): Record<string, unknown> {
  const maxResults = literature.maxResults.trim();
  return {
    query: literature.query,
    sources: chosenSources(),
    // A value that is no number is passed on as the user typed it; the engine's own validation answers.
    max_results: maxResults === "" ? Number(DEFAULT_MAX_RESULTS) : /^-?\d+$/.test(maxResults) ? Number(maxResults) : maxResults,
    date_from: literature.dateFrom.trim() || null,
    date_to: literature.dateTo.trim() || null,
    open_access_only: literature.openAccess,
    sort: literature.sort,
    context: literature.suggestion ?? undefined,
    consent: true,
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const cancelled = (error: unknown) => (error as { kind?: string } | undefined)?.kind === "cancelled";

/** The dialog's "Search": sends the query to the chosen providers through the network worker. */
export async function confirmSearch(): Promise<void> {
  literature.consentOpen = false;
  // The form could have changed since the dialog opened: nothing is sent without a query and a provider.
  if (!canSearch()) {
    literature.error = "Enter a query and choose at least one source.";
    return;
  }
  const network = session.network;
  if (!network) {
    literature.error = "The network worker is not available.";
    return;
  }
  literature.error = null;
  literature.status = "running";
  try {
    const view = await network.call<ResultView>("literature_search", arguments_());
    const run = runOf(view);
    literature.view = view;
    literature.articles = run ? [...run.articles.first] : [];
    literature.shown = PAGE_SIZE;
    literature.detail = null;
    literature.status = "done";
    literature.tab = "results";
  } catch (error) {
    if (cancelled(error)) {
      // The worker was restarted: the run it held is gone.
      literature.status = "cancelled";
      literature.view = null;
      literature.articles = [];
      literature.detail = null;
    } else {
      // The previous result, if any, is still in the worker.
      literature.status = literature.view ? "done" : "error";
      literature.error = messageOf(error);
    }
  }
}

/** Cancel: only the network worker restarts; the analysis session and its results stay. */
export async function cancelSearch(): Promise<void> {
  try {
    await session.network?.cancel();
  } catch (error) {
    literature.error = messageOf(error);
  }
}

/** Shows the next page of the list; a list longer than the worker's first window is read on demand. */
export async function showMore(): Promise<void> {
  const view = literature.view;
  const run = runOf(view);
  if (!view || !run) return;
  const target = literature.shown + PAGE_SIZE;
  if (target > literature.articles.length && literature.articles.length < run.articles.total && session.network) {
    try {
      const next = await session.network.call<{ items: Article[]; total: number }>("page", {
        result_id: view.result_id, field: "run.articles", offset: literature.articles.length, limit: FETCH_SIZE,
      });
      if (literature.view === view) literature.articles = [...literature.articles, ...next.items];
    } catch (error) {
      if (!cancelled(error)) literature.error = messageOf(error);
      return;
    }
  }
  literature.shown = target;
}

/** The complete record of one article (bridge `literature_article`, 0-based index). */
export async function openArticle(index: number): Promise<void> {
  const view = literature.view;
  if (!view || !session.network) return;
  try {
    const article = await session.network.call<Article>("literature_article", { result_id: view.result_id, index });
    literature.detail = { index, article };
  } catch (error) {
    if (!cancelled(error)) literature.error = messageOf(error);
  }
}

export function closeArticle(): void {
  literature.detail = null;
}

/** Saves the search as a file: the text stays in the network worker and is read here window by window. */
export async function exportSearch(fmt: ExportFormat): Promise<void> {
  const view = literature.view;
  const network = session.network;
  if (!view || !network || literature.exporting) return;
  literature.exporting = fmt;
  try {
    const reply = await network.call<WindowedText & { filename: string }>("literature_export", { result_id: view.result_id, fmt });
    const parts = await readWindowedText(reply, (resultId, start, length) =>
      network.call<{ text: string }>("text_window", { result_id: resultId, field: "text", start, length }));
    if (parts === null) {
      literature.error = "The export could not be read completely.";
    } else {
      downloadText(reply.filename, parts, EXPORTS.find((e) => e.fmt === fmt)?.mime ?? "text/plain");
    }
  } catch (error) {
    if (!cancelled(error)) literature.error = messageOf(error);
  } finally {
    literature.exporting = null;
  }
}
