// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the Literature views: the terminal's labels and number formats (ui/literature_menu.py,
// `print_results` and `print_article_detail`). Nothing here computes a scientific value; the ranking, the scores and
// the texts of sources and limitations are the engine's.
import { pyFixed } from "../../format/numbers";

/** The providers of the terminal's source prompt, in its order (1 to 4), with the names the page shows. */
export const PROVIDERS = [
  { id: "pubmed", label: "PubMed" },
  { id: "europe_pmc", label: "Europe PMC" },
  { id: "openalex", label: "OpenAlex" },
  { id: "crossref", label: "Crossref" },
] as const;
export type ProviderId = (typeof PROVIDERS)[number]["id"];

/** The terminal's default selection ("Enter = 1,2,3"). */
export const DEFAULT_SOURCES: ProviderId[] = ["pubmed", "europe_pmc", "openalex"];

/** The terminal's default for "Maximum results per source [30]". */
export const DEFAULT_MAX_RESULTS = "30";

export const SORTS = [
  { id: "relevance", label: "Relevance" },
  { id: "date", label: "Newest first" },
  { id: "citations", label: "Most cited first" },
] as const;
export type SortId = (typeof SORTS)[number]["id"];

export type LiteratureTab = "search" | "results" | "sources";

/** The entries of the terminal's literature menu: "New Literature Search", its results, "Data Sources & Scientific Limitations". */
export const LITERATURE_TABS: { id: LiteratureTab; label: string }[] = [
  { id: "search", label: "New Literature Search" },
  { id: "results", label: "Literature search results" },
  { id: "sources", label: "Data Sources & Scientific Limitations" },
];

/** The caution that stands with every ranked list. */
export const RANKING_CAUTION = "Rankings are a starting point for reading, not a judgement of quality.";

/** The export formats of the terminal's export prompt (.json .csv .txt .ris .bib). */
export const EXPORTS = [
  { fmt: "json", label: "JSON", mime: "application/json" },
  { fmt: "csv", label: "CSV", mime: "text/csv" },
  { fmt: "txt", label: "Text", mime: "text/plain" },
  { fmt: "ris", label: "RIS", mime: "application/x-research-info-systems" },
  { fmt: "bib", label: "BibTeX", mime: "application/x-bibtex" },
] as const;
export type ExportFormat = (typeof EXPORTS)[number]["fmt"];

/** The selected provider ids in the terminal's order. */
export function selectedProviders(selection: Record<string, boolean>): ProviderId[] {
  return PROVIDERS.filter((p) => selection[p.id]).map((p) => p.id);
}

/** "PubMed", "PubMed and Europe PMC", "PubMed, Europe PMC and OpenAlex", ... */
export function providerNames(ids: string[]): string {
  const names = ids.map((id) => PROVIDERS.find((p) => p.id === id)?.label ?? id);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The sentence of the consent dialog; nothing leaves the page before the user confirms it. */
export function consentText(ids: string[]): string {
  return `The query will be sent to ${providerNames(ids)}.`;
}

/** The second sentence of the consent dialog: the metadata lookups that follow every search (analyses/_literature/enrichment.py). */
export const LOOKUP_NOTICE =
  "Synapse then looks up missing details of up to 12 of the found articles by PMID or DOI at Europe PMC, PubMed and Crossref, even if you did not select them.";

/** A float as Python prints it (`str(100.0)` is "100.0"; JSON.parse keeps no trace of the ".0"). */
export function pyFloat(x: number): string {
  return Number.isInteger(x) ? `${x}.0` : String(x);
}

/** Python's `f"{x:.0%}"` of a fraction (0 to 1): the exact rounding of `pyFixed`, no JavaScript rounding. */
export function completenessText(fraction: number): string {
  return `${pyFixed(fraction * 100, 0)}%`;
}

/** The terminal's cut of an abstract: the first 450 code points and an ellipsis when it is longer. */
export function abstractExcerpt(abstract: string | null | undefined, limit = 450): string {
  if (!abstract) return "Not available";
  const points = Array.from(abstract);
  return points.length > limit ? `${points.slice(0, limit).join("")}…` : abstract;
}

/** The terminal's authors line of the list: five names, then how many there are. */
export function authorsLine(authors: string[]): string {
  if (authors.length === 0) return "Not available";
  const shown = authors.slice(0, 5).join(", ");
  return authors.length > 5 ? `${shown} … (showing 5 of ${authors.length}; open article detail for the complete list)` : shown;
}

/** One value of the engine's relevance components, as the terminal prints it (lists joined, floats with ".0"). */
export function componentText(value: unknown): string {
  if (Array.isArray(value)) return value.length > 0 ? value.join(", ") : "none";
  if (typeof value === "number") return pyFloat(value);
  return String(value);
}

/** The terminal's article, as `to_jsonable(LiteratureArticle)` sends it. */
export interface Article {
  title: string;
  article_id: string;
  doi: string | null;
  pmid: string | null;
  pmcid: string | null;
  authors: string[];
  journal: string | null;
  publication_date: string | null;
  abstract: string | null;
  keywords: string[];
  publication_types: string[];
  source_ids: Record<string, string>;
  source_urls: string[];
  is_open_access: boolean | null;
  citation_count: number | null;
  relevance_score: number | null;
  relevance_components: Record<string, unknown>;
  metadata: Record<string, any>;
}

/** The engine's flag for a publication date in the future (the terminal prints "[REVIEW: FUTURE ...]"). */
export function futureDate(article: Article): boolean {
  return article.metadata?.date_validation === "FUTURE_DATE_REVIEW";
}

/** "Yes", "No" or "Unknown", as the terminal's detail prints the open-access flag. */
export function openAccessText(value: boolean | null): string {
  return value === true ? "Yes" : value === false ? "No" : "Unknown";
}

/** The run of a literature view (`data.run`). */
export interface LiteratureRun {
  query: { query: string; sources: string[] };
  articles: { total: number; first: Article[] };
  source_status: Record<string, string>;
  warnings: string[];
  errors: string[];
  total_results_before_deduplication: number;
  total_results_after_deduplication: number;
}

/** What `literature_context` answers: only the keys the record offers. */
export interface LiteratureContext {
  sequence_header?: string;
  suggested_query?: string;
  orf?: string;
}
