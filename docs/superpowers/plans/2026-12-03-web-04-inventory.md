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

## BLAST

Terminal entry: choice 9 (DNA record) or 2 (protein record) of the menus in `synapse_gen/app.py` calls
`ui/blast_menu.py` `blast_menu(sequence, sequence_name, selected_orf, sequence_type)`; `store_blast_run` stores the returned
run in the pipeline. The web app searches NCBI only (through the relay, Task 4); local BLAST+ needs executables and databases
on disk, which a browser does not have. The bridge is `web/engine/synapse_bridge/modules_blast.py` (analysis worker; it reads
the session's records, ORF and pipeline) and calls `NCBIBlastClient`, `core.api.export_blast` (new), the engine's tables and
the functions below. All waiting is the page's (`web/src/app/state/blast.svelte.ts`): the engine's clients are built with
`min_request_interval=0` and `max_wait=0`, so Python never sleeps, and the relay keeps NCBI's limits.

### The fourteen entries of `blast_menu`

| # | Terminal entry | Web | Source of each value |
|---|---|---|---|
| 1 | Run BLAST Search | Search form (Task 8) | Query: `blast_query(source)` = `build_query` / `build_orf_query` (name, type, length, SHA-256, compatible programs from `programs_for_query_type`). Engine: remote only. Programs, remote databases, defaults: `blast_options()` from `PROGRAMS`, `DATABASES` and `BlastParameters()`. Submission: `blast_submit` (`check_program_query_type`, `BlastParameters.normalized()`, `NCBIBlastClient.submit`). Waiting, status and collection: the job loop with `blast_status` and `blast_collect` (= `NCBIBlastClient.resume`). The terminal's Load FASTA File source is not offered: a FASTA file is loaded as records like every sequence. |
| 2 | Resume Search by Request ID (RID) | Resume form (Task 8) | `blast_resume_rid(rid, consent)` registers the job after the confirmation "Contact NCBI for request <RID>?" (`RESUME_QUESTION`); only the RID is sent, by the loop's status and collect calls. The notice above the question is `RESUME_NOTICE`. The query and parameters are read from NCBI's XML (`describe_run_from_xml`), as in the terminal. |
| 3 | Search Configuration | Search form defaults | `blast_options()`: `programs` (`PROGRAMS`: query and database type, description), `defaults` (`BlastParameters()`: E-value, maximum target sequences, word size), `status_retries` (`STATUS_RETRIES`), `poll_interval` (`NCBI_MIN_POLL_INTERVAL_SECONDS`). CPU threads, filtering and the local database root belong to the local engine and are not shown. |
| 4 | BLAST Database Manager | Terminal only | Downloads, verifies, creates and removes local databases on disk. |
| 5 | Result Summary | Result view (Task 8) | `blast_collect` view: query and metadata (`to_jsonable(run)`), `summary.hit_count` and `summary.significant_hit_count` (`run.hit_count`, `run.significant_hit_count`), ranked hits `ranked_hits` (`rank_hits`, each hit as `hit_to_dict`: best identity, coverage, E-value, bit score), read with `page(result_id, "ranked_hits", ...)`. The terminal prints the first 15; the page may show more. |
| 6 | Hit Detail & Alignment | Hit view | `blast_hit(result_id, rank)`: the hit (`hit_to_dict`), its evidence (`calculate_evidence_score`), `taxonomy_source`, and for every HSP `alignment_text(hit, hsp_number=...)`. The terminal offers the first 20 ranked hits and prints the best HSP's alignment; the page lists all hits and every HSP. |
| 7 | Evidence Profile | Evidence view | `evidence_profile` of the view = `build_evidence_profile(run)` (score, band and the engine's notes per hit), `page(result_id, "evidence_profile", ...)`. Moved: nothing (already engine code). |
| 8 | Taxonomic Overview | Taxonomy view | `blast_taxonomy(result_id)` = `analyses._blast.evidence.taxonomy_overview`: moved out of `ui/blast_menu.py` (hits analyzed, taxa identified, unknown, definition-inferred, hits per organism) together with `taxonomy_source`; the notes are `NO_TAXONOMY_NOTE`, `INFERRED_TAXONOMY_QUALIFIER`, `INFERRED_TAXONOMY_NOTE` in `analyses/_blast/info.py`. Proof: `tests/test_blast_menu_output.py` against `tests/fixtures/blast_menu/*.txt`, captured from commit 9a563dc before the move. **Open point for the owner:** the terminal's "Definition-inferred" count requires a hit with a scientific name and no taxonomy ID whose label would be inferred from its definition, but the inference applies only to hits without a name, so the count is always 0. Moved unchanged. |
| 9 | Compare BLAST Runs | Compare view | `blast_compare(result_id)` = `compare_blast_runs(previous run, current run)` (common accessions, unique to A and B, identity and coverage differences); the previous run is the one collected before the current one in this session. Without it the page shows `COMPARE_NEEDS_SECOND_RUN`. |
| 10 | Export Results | Export buttons | `blast_export(result_id, fmt)` for json, csv and txt = `core.api.export_blast(run, fmt)`: the text of the file `export_json`, `export_csv` and `export_text` write (csv with its byte order mark and CRLF; txt with the report's CRLF; json with LF), as a windowed download `synapse_blast_<YYYYMMDD_HHMMSS>.<fmt>`. |
| 11 | Full BLAST Report | Report view | The txt export is `build_text_report(run)`; the page shows it from `blast_export(result_id, "txt")`. |
| 12 | BLAST Self-Test | Self-test | `blast_self_test()`: `run_self_test_checks()` (new; `run_self_test` prints from it, output unchanged): name, result and detail of each check. None uses the network. |
| 13 | Supported Programs & Databases | Programs and databases | `blast_options()`: `programs`, `remote_databases` (`DATABASES`). The local catalog (`LOCAL_DATABASE_CATALOG`) is terminal only. |
| 14 | Database Status | Terminal only | The status of local databases on disk. |

### Differences from the terminal (intended)

| Terminal | Web | Why |
|---|---|---|
| `NCBIBlastClient.run` sleeps `max(rtoe, 60)` seconds, then polls every 60 seconds inside Python. | `blast_submit` makes the Put request; the page waits `max(rtoe, poll_interval)` seconds, asks `blast_status` once per `poll_interval` seconds (or the relay's `retry_after`) and calls `blast_collect` when READY. No maximum wait: NCBI queues can take an hour; "Stop waiting" keeps the request ID. | A browser tab cannot block, and the page can show progress and stop. |
| The privacy notice and "Send this query to NCBI?" are printed before a search. | The page shows `texts.privacy_notice` / `texts.confirm_question` (`REMOTE_PRIVACY_NOTICE`, `REMOTE_CONFIRM_QUESTION`); `blast_submit` refuses without `consent=True` ("Nothing was sent. The query must be confirmed first." and the notice), `blast_resume_rid` without consent. Nothing is sent before the user confirms. | The user's confirmation precedes every transmission. |
| NCBI is contacted directly. | Only through the relay. Without a configured relay the bridge refuses: "NCBI BLAST is not available in this web app yet: no relay is configured." (`blast_options().relay_configured` is false). | The browser cannot call NCBI (no CORS); the relay also keeps NCBI's limits and the contact e-mail (configuration, not stored here). |
| The remote client adds the warning "No contact email was configured ..." to a run without an e-mail. | Not added: the relay holds the contact address. | The page has none to configure. |
| A relay or NCBI answer 429 is an error. | A relay answer 429 with `Retry-After` is `{"retry_after": seconds}`; the page shows "NCBI searches are busy; trying again in N minutes" (N = the seconds rounded up to whole minutes; "1 minute" for one) and submits again. | The relay spaces submissions and status requests. |
| A status request that fails is retried inside `await_ready`. | `blast_status` answers `{"transient_error": message}` for a connection error, timeout or 429/5xx; the loop retries at the next poll up to `STATUS_RETRIES` times in a row, then ends the job with the engine's message. FAILED and UNKNOWN end it with `status_ended_message` (the sentence `await_ready` raises; moved into `analyses/_blast/ncbi.py` unchanged). | The engine's own rules, with the waiting in JavaScript. |
| The run is stored with `store_blast_run` (the metadata as parameters, the limitation sentence). | The same: `session.pipeline.store("blast", run, parameters=asdict(run.metadata), limitations=[BLAST_LIMITATION])`, only when the search was made for the selected record (or its selected ORF) or by request ID. `BLAST_LIMITATION` moved into `analyses/_blast/info.py`; `store_blast_run` uses it (test: same parameters and limitations). | One text. |
| A search in progress is lost when the program ends (the RID is printed in the result only). | Jobs `{rid, program, database, query_name, query_sha256, submitted_at, rtoe, state, next_check_at, message, parameters, source}` are in `session_state()["blast_jobs"]` (project file `session.blast_jobs`, optional; schema version unchanged), saved with the autosave and restored; the loop re-arms its waits at `next_check_at`. After a reload the query is rebuilt from `source` when its SHA-256 still matches, else the engine reads it from NCBI's XML. A finished result is not stored: the job stays DONE and the page can collect it again while NCBI keeps the RID. | A search can outlive the tab. |
| `blast_menu` keeps `last_run` and `comparison_run`. | The session keeps the newest BLAST result and the one before it (for the comparison). | As the terminal. |

### Fixed phrases (engine constants, `analyses/_blast/info.py`)

`REMOTE_PRIVACY_NOTICE`, `REMOTE_CONFIRM_QUESTION`, `RESUME_NOTICE`, `RESUME_QUESTION`, `BLAST_LIMITATION`, `NO_HITS_NOTE`,
`COMPARE_NEEDS_SECOND_RUN`, `NO_TAXONOMY_NOTE`, `INFERRED_TAXONOMY_QUALIFIER`, `INFERRED_TAXONOMY_NOTE` (public as
`analyses.blast.<NAME>`); `ui/blast_menu.py` prints from them (output proven unchanged) and `blast_options()["texts"]` returns
them, so the page types none of the sentences except the busy text of the job loop.
