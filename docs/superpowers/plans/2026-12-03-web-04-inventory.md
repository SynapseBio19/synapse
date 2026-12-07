# Web plan 4: inventory of values shown by the terminal (design §6.3a)

For each terminal view: every value it prints, where it comes from, and what the web app does about it.
Fixed wording (headers, method lines, interpretation sentences) is not listed. One section per task that names it.

## Literature

Terminal entry: choice 10 of the main menu (`synapse_gen/app.py`) calls `ui/literature_menu.py` `main(context)` with
`build_sequence_literature_context(pipeline.context.header, selected ORF dict or None)`; `_interactive_menu` asks for the
search, `print_results` and `print_article_detail` draw it, `export_results` writes the file. The bridge
(`web/engine/synapse_bridge/modules_literature.py`) calls `core.api.literature_search`, the new
`core.api.export_literature` and `build_sequence_literature_context`; `analyses/_literature/*` and `ui/literature_menu.py`
are not changed. `literature_context` runs in the analysis worker (it reads the pipeline); `literature_search`,
`literature_article` and `literature_export` run in the network worker, whose own session holds the run.

### Differences from the terminal (intended)

| Terminal | Web | Why |
|---|---|---|
| The query is sent when the user answers the prompts. | The search runs only with `consent=True`; without it `api.literature_search` raises its own refusal ("A literature search sends the query to external providers. Pass send_to_providers=True to confirm."), the input error. The page asks first (Task 6). | Nothing is sent without the user's confirmation. |
| Sources are numbers (1 to 4, Enter = 1,2,3). | Names (`pubmed`, `europe_pmc`, `openalex`, `crossref`); default PubMed, Europe PMC, OpenAlex; 30 per source; "Select at least one valid source." is the engine's "Select at least one literature source." | The page has checkboxes. |
| Invalid options are caught as "Invalid configuration: <message>". | The engine's message is the input error (`LiteratureQuery.validate`: empty query, `max_results` 1 to 200, unknown source, date formats and order, sort). | One validation, the engine's. |
| `sort` date or citations sorts `run.articles` in the menu after the search. | `analyses._literature.ranking.sort_articles(articles, sort)` (public as `analyses.literature.sort_articles`) is the one sort: the menu and the bridge both call it (newest first, `publication_date or ""`; most cited first, `citation_count or 0`; ties keep the ranking), before the run is kept, so list, detail index and export agree. Proof: `tests/test_literature_sort.py` (against the previous lambdas) and `tests/test_literature_menu_output.py` (menu output equal to the capture taken before the move). | One sort, no copy in `ui/` or the bridge. **Open point for the owner:** `core.api.literature_search` accepts `sort_by` but, for date and citations, it has no effect on the order (the engine ranks by relevance only); the sort happens after the search, in the menu and in the bridge. Not changed here. |
| `biological_context` = the `sequence_header` of the context. | Same: only `sequence_header` of the `context` argument reaches the ranking. | As the terminal. |
| The terminal prints the first 10 articles (`print_results(run, limit=10)`). | The view holds every article: `data.run.articles` is `{"total", "first": [<= 500]}` and the page reads the rest with `page(result_id, "run.articles", offset, limit)`. | A page can show more than a terminal screen; the maximum is 200 per source. |
| Detail by result number (1-based) in the prompt. | `literature_article(result_id, index)` takes the 0-based index into the article list (the order of `page`); outside the list: "Article number is outside the result range." (the terminal's text). | Offsets of `page` are 0-based; the page shows the 1-based number. |
| Export asks for a path with .json/.csv/.txt/.ris/.bib and writes it. | `literature_export(result_id, fmt)` (fmt exactly one of json, csv, txt, ris, bib; "CSV" or "bibtex" get the engine's message for an unknown suffix) returns `{filename, text_result_id, text: {total, first}}`; the file name is `synapse_literature_<YYYYMMDD_HHMMSS>.<fmt>` and the page saves the text as a download (read through `text_window`, field `text`). The text is `api.export_literature(run, fmt)`: the file `export_results` writes, read back as UTF-8 (csv with its byte order mark and `\r\n`; other formats with `\n`). An unknown format gives the engine's message "Supported export formats: .json, .csv, .txt, .ris, .bib". | A browser writes no path. |
| Provider failures print under "SOURCE ERRORS". | `data.run.errors` and `data.run.source_status` carry them (a provider that answers 503 three times: `source_status[source] == "FAILED"`, error "<source>: HTTP 503 from <host> after 3 attempt(s); ..."); the other sources' articles stay. | The engine's partial-result rule. |
| Self-test (choice 3) and the configuration note (choice 2). | Not in the web app. Choice 3 needs no network but is a developer check; choice 2 only explains the prompts and e-mail environment variables (the relay holds the contact address, not the page). | The page's form is the configuration. |
| Search timing: waits between requests with `time.sleep`. | Same code in the network worker (Pyodide); the transport (Task 1) answers each request synchronously. | The engine runs unchanged. |

### Values shown: results list (`print_results`)

| Value shown | Source | Unit / format | Action |
|---|---|---|---|
| Query, Sources | `run.query.query`, `run.query.sources` | text | none |
| Retrieved before deduplication | `run.total_results_before_deduplication` | count | none |
| Unique articles | `len(run.articles)` = `run.total_results_after_deduplication` | count | none |
| Title and "[REVIEW: FUTURE PUBLICATION DATE]" | `article.title`; flag when `article.metadata["date_validation"] == "FUTURE_DATE_REVIEW"` | text | none (the page tests the engine's flag) |
| Relevance | `article.relevance_score` ("N/A" when None), "/ 100 (text match; not study quality)" | score 0 to 100 | none |
| Metadata completeness | `article.metadata["metadata_completeness"]` (0 to 1) shown as `f"{x:.0%}"` | percent | `pyFixed`: Python-exact rounding of the fraction times 100 (no JavaScript rounding) |
| Missing metadata | `article.metadata["missing_core_metadata"]` | list of names | none |
| Authors | `article.authors[:5]`, and " ... (showing 5 of N; open article detail for the complete list)" when more | text | none |
| Journal, Date | `article.journal`, `article.publication_date` (+ " [REVIEW: FUTURE DATE]"), "Not available" when empty | text | none |
| DOI, PMID | `article.doi`, `article.pmid` | text | none |
| Abstract | first 450 characters of `article.abstract` and an ellipsis | text | the page cuts the engine's text at 450 code points, as the terminal |
| URL | `article.source_urls[0]` | URL | none |
| Publication type | `article.publication_types[:3]` | text | none |
| Sources | keys of `article.source_ids` | text | none |
| Warnings | `run.warnings` (metadata enrichment count, future-date records, "One or more sources failed ...", "No abstracts were available ...", "No results were retrieved ...") | text | none |
| Source errors | `run.errors` ("<source>: <message>") | text | none |
| Per-source status | `run.source_status` ("OK (N records)" or "FAILED"); the terminal prints no line for it, the web shows one row per source | text | none (shown beside the terminal's counts) |
| Message | `result.message`: "Retrieved N unique articles from M selected source(s)." | text | the page may show it as a note |

### Values shown: article detail (`print_article_detail`)

All from `literature_article`, the article as `to_jsonable(article)` (every `LiteratureArticle` field).

| Value shown | Source | Unit / format | Action |
|---|---|---|---|
| Title, Authors (all, joined), Journal | `title`, `authors`, `journal` | text | none |
| Publication date and date validation | `publication_date` (+ " [REVIEW: FUTURE DATE]"), `metadata["date_validation_note"]` as a WARNING | text | none |
| DOI, PMID, PMCID | `doi`, `pmid`, `pmcid` | text | none |
| Open access | `is_open_access`: True "Yes", False "No", None "Unknown" | text | none |
| Citation count | `citation_count` ("Not available" when None) | count | none |
| Relevance, Metadata completeness, Missing core metadata | `relevance_score`, `metadata["metadata_completeness"]` (`:.0%`), `metadata["missing_core_metadata"]` | as above | as above |
| Matched terms/components | `relevance_components` (key: value per line; `title_coverage`, `abstract_coverage`, `keyword_coverage`, `query_term_coverage`, `exact_phrase_bonus`, `biological_context_coverage`, `matched_query_terms`, `missing_query_terms`, `matched_context_terms`, `ranking_method`) | numbers and text | none (numbers shown as the engine sends them) |
| Publication type(s), Sources, Links | `publication_types`, keys of `source_ids`, `source_urls` | text | none |
| Abstract | `abstract` | text | none |
| Keywords / subject terms | `keywords`; the terminal passes them through `_normalize_keywords` again, which `run_literature_search` already applied to every article, so the list is final | text | none |

### Values shown: data sources and limitations (choice 4)

The texts are engine constants in `analyses/_literature/info.py` (`SOURCES_TEXT` "PubMed, Europe PMC, OpenAlex, Crossref";
`LIMITATION_NOTES`, three notes: relevance scores measure query-text matching only, source coverage and availability vary,
abstracts and full text may be unavailable), public as `analyses.literature.SOURCES_TEXT` / `LIMITATION_NOTES`. The terminal
prints from them (output proven unchanged by `tests/test_literature_menu_output.py`). The bridge function
`literature_sources_info()` (either worker) returns `{"sources": str, "notes": [str, ...]}`; the page displays it and
types none of the sentences.

### Values shown: export formats

`json` (module, version, the run with query, source status, warnings, errors, counts, articles, ranking method, scientific
note), `csv` (17 columns, nested fields as JSON text), `txt` (summary and one block per article), `ris`, `bib`. All are the
text of `export_results`; the web adds nothing and strips nothing (the run id and the timestamps in json and txt differ per run).

### Context for the search (choice 10)

`literature_context()` returns `build_sequence_literature_context(header, orf)`: `sequence_header` and `suggested_query`
(the first six words of the header, without `topology=`, `len=`, `length=` and numbers) when the header has words, and
`orf` = "rank R frame F" when an ORF is selected. Only the header text and the ORF label are used; no sequence leaves the
program, and the suggestion is never submitted without the user's confirmation.
