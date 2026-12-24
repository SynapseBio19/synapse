# Synapse architecture

This describes the code as it is now (last updated 2026-11-20, Phase 10).
It was written in Phase 7.1 as `docs/PHASE71_ARCHITECTURE.md` and is kept
up to date here.
- Findings that led to the changes: `docs/PHASE71_ARCHITECTURE_AUDIT.md`.
- Change records: `docs/CHANGES.md`, sections "Phase 7.1" to "Phase 10".
- Performance on genome-length input: `docs/BENCHMARKS.md`.

## 1. Layers

```
main.py                 launcher from the source folder (python main.py)
synapse_gen/            the terminal session (app.py) and the `synapse` command
ui/                     dialogs and reports (draw through ui/style.py)
core/                   data model, pipeline and provenance, public API, alphabets,
                        storage locations (paths.py), prefix counts for window
                        scans (windows.py)
analyses/               the scientific modules (one public module per analysis)
  _blast/, _primer/     internal implementation packages (Phase 7.1)
fileio/                 FASTA and GenBank reading
data/                   genetic codes, enzymes, amino-acid data
```

- **Import rules.** Enforced by `tests/test_terminal_ui.py`, LayeringTests.
  - `analyses` and `core` never import `ui`, except inside
    `if __name__ == "__main__":`.
  - `ui` uses `analyses`, `core` and `data`. `core/api.py` and
    `core/pipeline.py` import the analyses lazily inside functions.
  - At module level there is no import cycle.
- **Since Phase 7.1.**
  - The scan behind these rules (and the spelling, vocabulary, notation and
    feature-inventory checks) covers `analyses/**`, so the internal
    packages are held to the same rules.
  - No internal module imports a public one; `test_module_namespaces`
    checks this.

## 2. Public modules and internal packages

`analyses/blast.py`, `analyses/primer.py`, `analyses/mutation.py` and
`analyses/cloning.py` remain the only modules that callers import:
- the menus in `ui/`, `core/api.py` and `core/pipeline.py`;
- the tests;
- `python -m analyses.<module>`.

Each public module:

- keeps its original docstring, which describes the scientific scope and
  limits;
- re-exports every name it defined before its split, private helpers
  included (`ui/blast_menu.py` uses two of them). Exceptions, each recorded
  in `docs/CHANGES.md`:
  - the removed global `_V5_ACTIVE_CONFIG`;
  - the renamed `_vN_` primer helpers (Phase 8, package B);
- keeps its `if __name__ == "__main__":` block or blocks, and `__all__`
  (`mutation`).

The implementation lives in `analyses/_blast/`, `analyses/_primer/`,
`analyses/_mutation/` and `analyses/_cloning/`.
The leading underscore marks them as internal: their module layout may
change without notice, the public module's names may not.

- **Why two directories.** A package `analyses/blast/` cannot coexist with
  `analyses/blast.py`. Replacing the module would have changed every
  import.
- **Patching in tests.** To patch something a component calls (for
  example `urlopen`, `time.sleep`, `subprocess.run`), patch it in the
  module that calls it:
  - `analyses._blast.ncbi`, `analyses._blast.local_engine`;
  - `analyses._mutation.alignment` (`BANDED_ALIGNMENT_MIN_CELLS`);
  - `analyses._cloning.sites` (`_analyze_enzyme`, `_cached`).

  Patching the public module has no effect on the implementation. Worse,
  a test that does so usually still passes: three tests would have done
  exactly that and were changed (Phase 8).
- **Module state.** Live module state is read where it lives. The cloning
  search cache is `analyses._cloning.cache._STRATEGY_SEARCH_CACHE`; the
  attribute of the same name on `analyses.cloning` is only its value at
  import time.

## 3. BLAST (`analyses/_blast/`)

| Module | Lines | Responsibility | Depends on |
|---|---|---|---|
| `paths` | 34 | `ANALYSES_DIR` (the `analyses` directory), resolution of user-supplied paths | – |
| `config` | 244 | NCBI endpoint, rate limits and timeouts (from `SYNAPSE_NCBI_*` at import), programs, remote databases, the local database catalog, the default database root (from `SYNAPSE_BLAST_DB_ROOT` or the project's `data/blast_db`) | `paths` |
| `models` | 428 | dataclasses (`BlastQuery`, `BlastParameters`, `BlastHSP`, `BlastHit`, `BlastRun`, `BlastRunMetadata`, `HitEvidence`, `BlastComparison`, `LocalBlastDatabase`, `SelfTestResult`), `BlastAnalysisError`, `rank_hits` | `config` |
| `query` | 296 | sequence normalization and type inference, program/query compatibility, FASTA queries, the ORF adapter | `config`, `models`, `paths` |
| `parsing` | 323 | BLAST XML (outfmt 5) into the model; taxonomy fallback from the hit definition | `config`, `models` |
| `ncbi` | 361 | `NCBIBlastClient`: submit, poll within the NCBI limits, fetch, resume an RID; transient-error retries | `config`, `models`, `parsing`, `query` |
| `executables` | 145 | `BlastExecutableManager`: finding BLAST+ and `update_blastdb.pl` | `config`, `models`, `paths` |
| `runtime` | 232 | command references, temporary alias views for nested volumes, the `BLASTDB` environment | `models` |
| `databases` | 1,121 | `LocalBlastDatabaseManager`: discovery, verification, manifest, NCBI download, custom databases, removal | `config`, `executables`, `models`, `runtime` |
| `local_engine` | 302 | `LocalBlastEngine`: one local search, the short-query rescue | `config`, `executables`, `models`, `parsing`, `query`, `runtime` |
| `evidence` | 166 | evidence score and profile, taxonomy grouping, alignment text | `config`, `models` |
| `reporting` | 232 | dictionaries, JSON/CSV/text exports, the text report, run comparison | `evidence`, `models`, `paths` |
| `workflow` | 118 | `run_blast_analysis`: one search, remote or local, from a sequence or an ORF | `config`, `databases`, `local_engine`, `models`, `ncbi`, `query` |
| `selftest` | 841 | the built-in self-test and its sample XML | all of the above |

**Data flow of a search.**

1. `query.build_query` / `build_orf_query` -> `BlastQuery`.
2. Remote search: `ncbi.NCBIBlastClient.run`, or local search:
   `databases.LocalBlastDatabaseManager` + `local_engine.LocalBlastEngine.run`.
3. Both produce outfmt-5 XML, which `parsing.parse_blast_xml` turns into
   a `BlastRun`.
4. `evidence` scores and ranks the hits; `reporting` exports them.
5. `ui/blast_menu.py` draws every step. `workflow.run_blast_analysis` is
   the same chain without a dialog (`core/api.py`).

**Design decisions.**
- `rank_hits` sits in `models` because `BlastRun.ranked_hits` calls it.
- `LocalBlastDatabase` is in `models` because `runtime` and `databases`
  both need it.
- `LocalBlastDatabaseManager` stays one class of 985 lines. Its methods
  share the manifest and the volume layout, and splitting a class would
  have changed its interface.

## 4. Primer (`analyses/_primer/`)

| Module | Lines | Responsibility | Depends on |
|---|---|---|---|
| `sequence` | 116 | DNA normalization (cached), target validation, reverse complement, GC, clamp, repeats | – |
| `models` | 146 | legacy configuration and results (`PrimerDesignConfig`, `PrimerCandidate`, `PrimerPair`, `PrimerDesignReport`, ...) | `sequence` |
| `thermodynamics` | 1,581 | Wallace and salt-adjusted Tm; SantaLucia 1998/2004 and the legacy parameter set; salt and concentration terms; duplex thermodynamics (cached); `calculate_tm_nearest_neighbor` and its overloads; condition presets and summaries | `models`, `sequence` |
| `structure` | 194 | hairpin, self-dimer and heterodimer screens (sequence-level heuristics) | `models`, `sequence` |
| `specificity` | 91 | screen against caller-supplied references, binding sites of a pair | `models`, `sequence` |
| `design` | 589 | the legacy engine: candidate scoring and generation, pairs, `design_primers`, `analyze_primer` | `models`, `sequence`, `specificity`, `structure`, `thermodynamics` |
| `professional` | 685 | `ProfessionalPrimerConfig`, advanced candidates and pairs, thermodynamic scores, `analyze_primer_professional`, failure diagnosis | `models`, `sequence`, `structure`, `thermodynamics` |
| `screening` | 425 | the professional candidate pool: all windows measured without hard filters, the screening score, the Tm-tier screen with its upper bound | `design`, `models`, `professional`, `sequence`, `thermodynamics` |
| `ranking` | 447 | pair quality, diversity selection, ranking, pair summary | `design`, `professional` |
| `workflow` | 277 | `design_primers_professional`, restriction-site design | `professional`, `ranking`, `screening`, `sequence` |
| `selftest` | 745 | the four built-in self-tests, `PRIMER_V3_PUBLIC_API` | all of the above |

**Data flow of a professional design** (`ui/primer_menu.py` and
`core/api.py`):

1. `workflow.design_primers_professional`
2. -> `screening.generate_professional_primer_candidates`, per
   orientation. It measures each window with `design._make_candidate`
   (Tm from `thermodynamics`, structures from `structure`) and scores it
   with `_screening_quality(item, config)`.
3. -> `ranking.rank_professional_primer_pairs`: pairs from
   `design.build_primer_pair`, with the specificity screen when references
   are given.
4. -> a `ProfessionalPrimerDesignReport` with failure reasons and
   warnings.

**Design decisions.**
- The screening score takes the configuration as an argument (Phase 7.1,
  F3). There is no module-level state left apart from three `lru_cache`
  wrappers. Those are pure caches of normalization, nearest-neighbor sums
  and duplex thermodynamics.
- The historical `_v5`-`_v11` prefixes were replaced by descriptive names
  in Phase 8. The public functions `generate_professional_primer_candidates`
  and `rank_professional_primer_pairs` are defined directly. The "V5"-"V11"
  section comments remain as history.
- The legacy engine (`design`) and the professional engine coexist, as
  before. Both are public API.

## 5. Mutation (`analyses/_mutation/`, Phase 8)

| Module | Lines | Responsibility | Depends on |
|---|---|---|---|
| `models` | 308 | result dataclasses and errors | – |
| `sequence` | 318 | alphabets, IUPAC handling, normalization, translation | `models` |
| `alignment` | 504 | global alignment (banded when exact), identity, edit distance, blocks | `models`, `sequence` |
| `detection` | 396 | mutation calls from an alignment, classification, notation, left normalization | `alignment`, `models`, `sequence` |
| `coding` | 524 | codon and protein consequences, the coding-frame check, protein comparison | `models`, `sequence` |
| `hgvs` | 183 | HGVS c. and p. (3' rule, dup, delins, alleles) | `models` |
| `comparison` | 412 | `detect_mutations`, `compare_sequences`, variant sets, statistics | `alignment`, `coding`, `detection`, `models`, `sequence` |
| `context` | 497 | regions, sequence quality, context, spectrum, hotspots | `models`, `sequence` |
| `impact` | 194 | overlap with restriction sites, primers and guide positions | `models`, `sequence` |
| `reporting` | 523 | validation, text and JSON reports, advanced analysis, map | `context`, `hgvs`, `models` |
| `selftest` | 757 | the built-in self-test | the above |

**Data flow.** `comparison.compare_sequences` -> `detect_mutations`:
1. `alignment.global_align`;
2. `detection.detect_mutations_from_alignment`;
3. `coding.annotate_mutations_with_coding_consequences`;
4. statistics -> `MutationAnalysisResult`;
5. `reporting` and `hgvs` describe the result. `ui/mutation_menu.py`
   draws it.

## 6. Cloning (`analyses/_cloning/`, Phase 8)

| Module | Lines | Responsibility | Depends on |
|---|---|---|---|
| `cache` | 57 | the result cache of one strategy search (deep copies, active only inside `_strategy_search_cache()`) | – |
| `sites` | 446 | sequences, enzyme data, overhangs, recognition sites, restriction maps | `cache` |
| `ends` | 559 | cut ends, their compatibility, junctions | `sites` |
| `strategy` | 1,406 | evaluating and scoring one strategy (digests, internal sites, directionality) | `ends`, `sites` |
| `search` | 830 | searching enzyme combinations, diagnostics, the automatic planner | `cache`, `sites`, `strategy` |
| `summary` | 396 | entry points, summaries, ranking and comparison | `search` |
| `selftest` | 274 | the built-in self-test (checks the API of `analyses.cloning`) | `ends`, `search`, `sites` |

`analyses.cloning` also re-exports three names it imports:
`RESTRICTION_ENZYMES`, `bases_match` and `find_recognition_site_matches`.
The golden master and tests read them there.

## 7. The other analyses (Phase 9)

Same pattern as above: a public module with the original docstring and
entry block, and an internal package that holds the code. Plans:
`scripts/refactor/plans/`.

| Public module | Internal package | Modules, in dependency order |
|---|---|---|
| `analyses/protein.py` | `analyses/_protein/` | `constants`, `sequence`, `translation`, `composition`, `charge`, `profiles`, `report` |
| `analyses/variant_analysis.py` | `analyses/_variant/` | `models`, `vcf`, `normalization`, `annotation`, `statistics`, `export`, `workflow`, `selftest` (`__all__` stays in the public module) |
| `analyses/sequence.py` | `analyses/_sequence/` | `bases`, `composition`, `profiles`, `cpg`, `summary`, `selftest` |
| `analyses/orf.py` | `analyses/_orf/` | `codes`, `features`, `finder`, `summary`, `selection` |
| `analyses/restriction.py` | `analyses/_restriction/` | `sites`, `digest`, `compatibility`, `api`, `selftest` (also re-exports `RESTRICTION_ENZYMES`, `get_restriction_enzyme`, `get_type_iis_enzyme`) |
| `analyses/rna.py` | `analyses/_rna/` | `bases`, `composition`, `coding`, `structure`, `summary`, `pipeline` |
| `analyses/literature.py` (Phase 10) | `analyses/_literature/` | `models`, `normalize`, `http`, `providers`, `ranking`, `enrichment`, `search`, `export`, `context`, `selftest` |

**The literature split (Phase 10).** Phase 9 kept `analyses/literature.py`
whole, because its tests replaced helpers on the module itself. Phase 10
first recorded a characterization section that replaces the network at
`urllib.request.urlopen`, below every Synapse function, then split the
module and pointed every stand-in at the module that calls the helper
(`analyses._literature.providers`, `.search`, `.enrichment`). The
providers' throttle state `_LAST_REQUEST_AT` is a shared dictionary in
`analyses._literature.http`. A stand-in on the public module fails
loudly, because the suite blocks the network.

**Not split.**
- `analyses/crispr.py` is excluded by owner decision.
- Smaller single-file modules stay as they are: `rna_structure`,
  `core/*`, `fileio/*`.

## 8. Testing strategy for refactorings

| Layer | Test | Guards |
|---|---|---|
| Names | `tests/test_module_namespaces.py` | every name of `analyses.blast` (125), `analyses.primer`, `analyses.mutation` (97, and `__all__`) and `analyses.cloning` (61) stays reachable; renamed primer helpers are gone; each internal module of the four packages imports alone and complete; public names are the implementation objects |
| Results | `tests/test_characterization.py` + `tests/fixtures/characterization/` | eleven sections, each recorded before its module moved: `blast_primer.json` (78 scenarios, from `af7cd0a`), `mutation.json` (79), `cloning.json` (25), `protein.json` (103), `variant.json` (45), `sequence.json` (111), `orf.json` (27), `restriction.json` (46), `rna.json` (101), `literature.json` (21, from `51fbba4`). Compared exactly, except floats within a relative 1e-12, the last-digit difference of `math.log2` between CPython 3.10 and 3.14 |
| Science | golden master, primer3-py, ViennaRNA, bcftools, ORFfinder, Mutalyzer and ExPASy comparisons | unchanged reference agreement |
| Components | `tests/test_blast_components.py`, `tests/test_primer_components.py`, `tests/test_primer_screen_configuration.py` | rejected-input messages, executable discovery, local-execution failures and rescue, condition validation, specificity screen, workflow messages, the explicit screen configuration |
| Interface | rendered-menu, dialog and session tests | byte-identical terminal output |
| Packaging | CI import check outside the checkout | every internal package is installed |

**How the moves were made.**
- A script cut each module at statement boundaries and generated the
  imports.
- A second, independent check found every original statement verbatim in
  exactly one new place.
- Both scripts and the four split plans are in `scripts/refactor/`, for
  the next modules.

## 9. Remaining architectural limitations

- Large but cohesive:
  - `LocalBlastDatabaseManager` (985 lines);
  - `_primer/thermodynamics` (1,581);
  - `_cloning/strategy` (1,406), whose `evaluate_cloning_strategy` is a
    425-line function.
- Duplicated helpers across modules (`reverse_complement` seven times,
  `normalize_sequence` four, three FASTA readers) are not consolidated
  (audit F6).
- Long dialog functions in `ui/` (audit F7) are unchanged.
- BLAST configuration is still read from the environment at import time
  (audit F9).
- CRISPR code (`analyses/crispr.py`, `ui/crispr_menu.py`) is excluded from
  all of this by owner decision. It does not depend on the split modules.
  `analyses._mutation.impact.crispr_mutation_overlap` was moved unchanged.
- Determinism: all eleven characterization sections are bit-identical under
  different hash seeds (`tests/test_determinism.py` keeps the sequence
  analysis that way). Floats may differ in the last digit between Python
  versions (`math.log2`, compensated `sum()` since 3.12); the snapshot
  comparison allows 1e-12.

## 10. Web layer (`web/`, Phase 11, plans 1 to 5)

The browser version runs the unchanged Python package in the visitor's
browser. Plan 1 changed nothing under `analyses/`, `core/`, `ui/`, `fileio/`
or `data/`; the few changes of plans 2 to 4 are listed under "Plan 2",
"Plan 3" and "Plan 4" below. None
of these packages imports web code. Design:
`docs/superpowers/specs/2026-11-26-web-app-design.md`; measurements that
led to it: `docs/superpowers/specs/2026-11-26-spike-findings.md`.

```
web/
  src/pages/            Astro pages: the website (plan 5) and app.astro (the application)
  src/site/             website layout, components and content files (plan 5)
  src/app/              Svelte application (shell, modules, state, persistence)
    engine/             EngineClient (page side), engine.worker.ts, protocol.ts
    state/              session store (the one place that calls the engine)
    modules/            overview/, sequence/, orf/, rna/, protein/, restriction/, primer/, mutation/, crispr/, reports/, help/, shared/ (one folder per module)
    persistence/        autosave (IndexedDB), project file (.synapse.json)
  engine/synapse_bridge/  Python side of the bridge (runs inside Pyodide)
  engine/identity/      the identity job (run.mjs, expected_differences.json)
  engine/tests/         native unittest tests of the bridge
  scripts/build-engine.mjs  assembles web/public/app/engine/ and examples/
  scripts/deploy/       staging and release-ready check (plan 5)
  public/brand, public/screens  logo, icons, screenshots of the app (plan 5)
  relay/                BLAST relay (plan 4)
  tests/unit, tests/e2e     Vitest and Playwright
  tests/build           checks of the built site (plan 5)
```

- **Layers.** Page (Svelte) to `EngineClient` to a module Web Worker to
  Pyodide to `synapse_bridge` to the Synapse package. Arguments and
  results cross each boundary as JSON strings. The page never imports
  Pyodide; the worker is the only code that does.
- **Bridge.** `synapse_bridge/dispatch.py` holds a registry of named
  functions (`register`, duplicates are refused) and `handle`, which takes
  `{id, fn, args}` and never raises: it returns `{id, ok}` or
  `{id, error: {kind, message}}` with kind `input` (a user-correctable
  problem, from `ValueError` or `FileNotFoundError`) or `internal`.
  `session.py` is the one module-level session (records, selected record,
  the latest result per module, selected ORF; a record switch drops the
  results). It calls the same `core.pipeline` and
  `analyses` functions as the terminal and converts RNA `U` to `T` before
  the pipeline, like the terminal does. `views.py` turns engine results
  into the JSON the page draws. `run_orfs` returns at most the first 500
  ORFs and the registered function `page` the rest, 500 per message; the
  overview profiles are display-decimated to 2,000 points. Messages are
  not small in general: `load_text`, `session_state` and `restore` carry
  the full file texts, and the ORF table's "Last page" and CSV export pull
  every ORF of the run as full dicts, page by page. Registered functions: `load_text`, `select_record`,
  `list_records`, `declare_type`, `run_overview`, `run_orfs`,
  `genetic_codes`, `page`, `select_orf`, `session_state`, `restore`.
- **Worker and client.** `EngineClient` boots the worker, serializes
  calls and reports a status (`loading`, `ready`, `busy`, `restarting`,
  `failed`). Cancelling a running analysis terminates the worker, starts
  a new one and restores the session from the state the page keeps
  (`session_state`, `restore`); a failed restore is reported as an error
  and not hidden. A `fatal` reply to a call (Pyodide itself broke, for
  example out of memory; the bridge catches every Python exception) takes
  the same path: the call fails with "The engine stopped and was
  restarted: ...", the worker is restarted and restored, and a failed
  restart leaves the status `failed`.
- **Self-hosted engine.** `npm run build:engine` builds the Synapse wheel
  (`pip wheel`, so it needs Python; set `PYTHON` if `python` is not on
  PATH), copies the pinned Pyodide runtime from `node_modules`, the bridge
  sources and the example files into `web/public/app/engine/` and
  `web/public/app/examples/` (both git-ignored), and writes
  `manifest.json` (`synapseWheel`, `synapseVersion`, `pyodideVersion` and
  `bridgeFiles`, the list of bridge files). The browser
  loads nothing from a third-party host.
- **Persistence.** The session is autosaved to IndexedDB (key `current`,
  version 1) and can be exported and imported as a project file. Its
  structure and field types are checked before anything replaces the open
  session; record indices (which count records across all files, not
  files) are checked by the engine after loading, and an index out of
  range is shown as an ERROR. Autosave
  and project files send nothing anywhere.
- **Identity job.** `web/engine/identity/run.mjs` runs the characterization
  scenarios of `tests/` inside Pyodide (under Node), installed from the
  built wheel, and compares each result with the committed snapshots using
  the comparison function of the native test. Scenarios that legitimately
  differ in the browser (paths, `os.link`) are listed with a reason in
  `expected_differences.json`; anything else, and any missing scenario,
  fails the job. `--self-check` alters a copy of a snapshot and must fail.
  CI job `web` runs the bridge tests, `npm run check`, the unit tests, the
  end-to-end tests and the identity job.
- **Tests of the web layer.** Native: `web/engine/tests`. Vitest:
  `web/tests/unit`. Playwright: `web/tests/e2e` (includes an axe
  accessibility scan of the main views).
- **Limits of plan 1.** Two analysis views existed (sequence overview and
  ORFs); plan 2 added the modules below. The public website pages, BLAST
  and literature search from the browser followed in plans 3 and 4; the
  website follows in plan 5 (`docs/PHASE11_CONTINUATION.md`).

### Plan 2: analysis modules

Plan 2 (branch `web/02-modules`, not merged) adds the Sequence tab of the
overview module and the RNA, Protein, Restriction & cloning and Primer
design modules, each with its own bridge file and Svelte folder. Mutation
and variants, reports and export, and CRISPR are not in the browser.

- **Bridge modules and registered functions.**
  `modules_sequence.py`: `sequence_window`, `run_motif`.
  `modules_rna.py`: `run_rna`, `rna_structure`. `session.py` gained
  `text_window` (windows of a record's text).
  `modules_protein.py`: `run_protein`.
  `modules_restriction.py`: `enzymes`, `run_restriction_analysis`,
  `run_digest`, `run_cloning`, `run_cloning_design`,
  `run_cloning_evaluation`.
  `modules_primer.py`: `primer_config_defaults`, `primer_sites`,
  `run_primers`, `run_primers_site`, `analyze_primer`,
  `primer_binding_sites`. `digests.py`: `result_digest`, the digest of a
  whole result that the browser-equals-native test compares. The bridge still never
  imports `ui/`.
- **Paging.** The registered function `page(field, fields)` returns a
  window of a stored result's list field (500 rows per message by default).
  Every run function stores its result with the latest-result slot of its
  module and trims the pipeline slot it shares; a cancel or restore drops
  every engine-held result that the restore did not recreate, and the page
  recomputes it on demand (`ensure`) or offers "Run again".
- **Currency of a result.** The session store shows a result only for the
  input it ran with: the record hash, and for the ORF-dependent modules
  (RNA, structure, protein) the selected ORF and genetic code; for
  restriction and cloning the run parameters and the hash of every record
  read.
- **New `core.api` wrappers** (thin; each returns an `AnalysisResult` and is
  tested natively): `find_motif` (IUPAC motif search, over
  `analyses/_sequence/motif.py`), `restriction_analysis` (over
  `analyses.restriction.analyze_restriction` and `create_restriction_map`,
  the terminal's overview, map and report), `design_cloning` (over
  `analyze_cloning`, the terminal's single-enzyme analysis),
  `evaluate_cloning` (over `evaluate_cloning_strategy`, the two-enzyme
  strategy analysis), `analyze_primer` (over
  `analyze_primer_professional`, the single-primer analysis). The existing
  `restriction_digest`, `plan_cloning`, `binding_features` and
  `rna_secondary_structure` are used as they were.
- **Values moved out of `ui/` into UI-free functions** (design section
  6.3a; the terminal's output is unchanged and covered by terminal
  snapshot tests): six protein interpretation values to
  `analyses/_protein/interpretation.py`; `type_iis_cut_offsets` to
  `analyses/_restriction/sites.py`; `target_interval`,
  `resolve_enzyme_name` and `salt_model_description` to
  `analyses/_primer/`. No scientific result and no golden-master snapshot
  changed.
- **Coordinates.** The engine keeps 0-based positions in places and 1-based
  in others; the page shows every position 1-based inclusive. Which field
  is which base is recorded per module in
  `docs/superpowers/plans/2026-11-30-web-02-inventory.md`.
- **Tests.** Besides the module e2e tests, `identity-modules.spec.ts` runs
  16 cases in the browser and natively and compares digests of the results;
  `genome-scale.spec.ts` runs the modules on the 4.6-Mb genome when the
  cached file is present (otherwise on a generated 1-Mb sequence) and
  records run times (`docs/PHASE11_CONTINUATION.md`).

### Plan 3: mutation and variants, CRISPR (Limited), reports and export, help

Plan 3 (branch `web/03-mutation-reports`, from `main` at `268d740`, not merged)
adds Mutation & variants, CRISPR shown as Limited, Reports & export and Help.
The Planner, BLAST and literature were not in the browser after plan 3.

- **Bridge modules and registered functions.**
  `modules_mutation.py`: `run_mutation`, `run_coding`, `mutation_report`,
  `mutation_self_test`.
  `modules_variant.py`: `variants_load`, `variants_add`, `variants_normalize`,
  `variants_filter`, `variants_state`, `variants_analyze`,
  `variants_statistics`, `variants_cohort`, `variants_compare`,
  `variants_export`, `variants_report`, `variants_self_test`,
  `variants_in_binding_sites`.
  `modules_crispr.py`: `crispr_systems`, `run_crispr`.
  `modules_report.py`: `pipeline_status`, `session_report`, `result_json`.
  `digests.py` gained `report_digest` and the registered `report_text_digest`.
- **Variant working set and its replay log.** The set of loaded variants
  lives in the engine's session. Only operations that change the set (load,
  add, normalize, filter) are logged; the log is part of the autosave and of
  the project file (`docs/superpowers/specs/project-file.schema.json`), and
  `restore` replays it, so a reload or a cancel restores the set. Read-only
  calls are not logged. The log stays short: a load replaces the whole set
  and drops every earlier step (and the mapping of the old set), and a filter
  step is replaced by the next filter or dropped by the next step that changes
  the set. Each step carries the record-selection epoch it ran in (the session
  counts every record selection, because each builds a new pipeline). A
  normalize step is replayed against the record it was run with, and a replay
  maps the variants and stores the analysis in the pipeline only for steps of
  the epoch the session is in, so a replayed session equals the live one after
  a record switch. A step that fails stops the replay with a WARNING; it and
  the steps after it stay in the log, so a later autosave does not lose them.
  After a cancel or an engine restart the client keeps the restore's warnings
  and the session shows them.
- **New `core.api` wrappers** (thin, each tested natively against the
  terminal's own call): `coding_consequences`, `analyze_variants`,
  `compare_variant_sets`, `export_variants`. `filter_variants`,
  `compare_sequences`, `mutation_report` and `design_crispr_guides` were used
  as they were. Nothing else under `core/`, `analyses/` or `ui/` changed;
  `analyses/crispr.py` and `ui/crispr_menu.py` are untouched.
- **Binding-site check.** Primer pairs, site-primer designs and CRISPR guides
  can be checked against the loaded variants (`variants_in_binding_sites`,
  over `core.api.cross_check_variants`). The check is skipped for ORF-restricted CRISPR results, as the terminal passes the ORF
  sequence there and finds no mapping.
- **Texts from the engine.** HGVS c. and p. strings come from the bridge, not
  from the report text. The mutation, variant and CRISPR views format fixed
  decimals with `pyFixed` (`format/numbers.ts`: exact, half-even, as Python
  rounds); older modules still use the shared Intl-based `formatFixed`
  (`docs/PHASE11_CONTINUATION.md`, open points).
- **Reports and export.** `session_report` builds the terminal's report
  (JSON complete, Markdown summary) from the results stored in the session;
  the text stays in the worker and the reply carries `{filename,
  text_result_id, text: {total, first}}`; the page reads the rest through
  `text_window` (windows of 20,000 characters) and saves the assembled text
  as a download made in the page (`modules/shared/download.ts`).
  `result_json` (the JSON report of one result; every module's "Method &
  limits" can download it) and `variants_export` work the same way. The
  bridge serializes every reply inside `dispatch.handle_text`; a
  `MemoryError` there, or while a report is built, is the input error "The
  report is too large for this browser's memory; the terminal version can
  write it." and never an engine restart. The Markdown preview of the Export
  tab is built only when the user chooses "Show preview".
- **Help.** The user guide `docs/USER_GUIDE.md` is rendered at build time
  and shown in the app.
- **Tests.** Besides the module e2e tests, `identity-modules.spec.ts` has a
  second test with 8 cases (mutation, coding, variant analysis and comparison,
  VCF and TSV export, CRISPR SpCas9, session report) run in the browser and
  natively; `genome-scale.spec.ts` gained CRISPR SpCas9, a generated VCF of
  100,000 records and the session report (JSON) on the genome input.

### Plan 4: network worker, literature, BLAST relay and BLAST

Plan 4 (branch `web/04-literature-blast`, from `main` at `a33686a`, not merged,
not pushed) adds the Literature and BLAST modules. The AI Experiment Planner
is still "Coming soon".

- **Transport.** `net_transport.py` installs a hook so that the engine's own
  `urlopen` calls in `analyses/_literature` and `analyses/_blast` go through
  `open_request`; in the browser `pyodide_open_request` performs a synchronous
  XHR inside a worker and decodes the body in JavaScript. `endpoint_for(url)`
  maps NCBI's BLAST URL to the relay and answers `None` when none is
  configured. `web/src/app/engine/endpoints.ts` builds the map from
  `PUBLIC_BLAST_RELAY_URL`. A test build, recognized by an explicit flag
  (`PUBLIC_SYNAPSE_TEST_BUILD`), may map the providers and NCBI to local
  stand-ins; a production build drops that code (`npm run test:build` checks
  this).
- **Two workers.** The analysis worker (`engine.worker.ts`) is unchanged in
  role. A second worker, `network.worker.ts`, started through
  `networkClient.ts`, runs the literature search with its own Pyodide session,
  so a long search or a wait for a provider never blocks an analysis; it can
  be cancelled and restarted on its own. BLAST runs in the analysis worker:
  every request is short and the waiting between status requests is done in
  JavaScript (`web/src/app/state/blast.svelte.ts`), never by a sleeping Python
  call.
- **Bridge modules and registered functions.**
  `modules_literature.py`: `literature_context`, `literature_search`,
  `literature_article`, `literature_export`, `literature_sources_info`.
  `modules_blast.py`: `blast_options`, `blast_query`, `blast_submit`,
  `blast_status`, `blast_collect`, `blast_resume_rid`, `blast_jobs`,
  `blast_job_update`, `blast_job_remove`, `blast_hit`, `blast_taxonomy`,
  `blast_compare`, `blast_export`, `blast_self_test`. `blast_status` and
  `blast_collect` accept only request IDs the session knows. Nothing is sent
  without the user's confirmation; the consent texts come from the engine.
  `digests.py` gained `export_text_digest` and the stamp stripping that the
  literature and BLAST digests need.
- **New `core.api` wrappers** (thin, each tested natively against the
  engine's own call): `export_literature(run, fmt)` and
  `export_blast(run, fmt)`. Moves out of `ui/` into UI-free engine code, each
  with a test that the terminal's output is byte-identical to the output
  captured from the old code: the literature sort (`sort_articles`) and fixed
  texts (`analyses/_literature/info.py`), and the BLAST texts, the taxonomy
  overview and the self-test checks (`analyses/_blast/info.py`, `evidence.py`,
  `ncbi.py`, `selftest.py`; re-exported by `analyses/blast.py`).
  `core.api.literature_search` itself is unchanged.
- **BLAST jobs.** The jobs the user submitted or resumed are part of the
  session state (`session.blast_jobs`, optional in the project-file schema
  `docs/superpowers/specs/project-file.schema.json`; the schema version is
  unchanged), so a reload of the browser's own autosave re-arms the waits and only the request ID is sent.
  A project file the user opens restores waiting jobs as stopped and sends
  nothing; "Wait again" asks NCBI (ruling R8 in `docs/PHASE11_CONTINUATION.md`).
  A finished result is not stored; "Collect again" fetches it while NCBI
  still holds the request ID.
- **Relay.** `web/relay/` is a small Cloudflare Worker (a Durable Object keeps
  the shared limits) with a Node development server and an in-memory gate for
  tests. It forwards only to NCBI's `Blast.cgi`, adds the project's `TOOL` and
  `EMAIL` (a secret, never written to a file), answers other origins with 403,
  and keeps NCBI's limits for all users together: one submission per 10
  seconds, one status request per minute for each request ID, result fetches
  only after READY (at most 3 per request ID and hour), 30 requests per
  minute per client address. It stores only rate-limit timestamps and
  terminal statuses and never a sequence or a body. Details and the deploy
  steps: `web/relay/README.md`.
- **Recorded responses.** `web/tests/fixtures/network/` holds the recorded
  provider and NCBI responses and its README states what is real and what is
  derived; two stand-ins serve them (`recorded_open_request.py` and
  `net-standins.ts`, fixed ports 4391 and 4392). No test or CI run contacts a
  live service.
- **Tests.** `identity-modules.spec.ts` has a third test (`@network`, its own
  Playwright project `identity-network`) with 11 cases over the recordings
  (literature search, 5 literature exports, BLAST run, 3 BLAST exports,
  session report after a BLAST collect) run in the browser and natively. The
  Playwright projects are chained (`chromium`, then `literature`, then
  `blast`, then `identity-network`). `npm run test:relay` and
  `npm run test:build` are new; CI runs them.

### Plan 5: public website and deployment

Plan 5 (branch `web/05-website`, from `main` at `59c608f`, not merged, not
pushed) adds the public website around the app. The website is **not
published**: the deploy workflow has never run on GitHub.

- **Pages** (`web/src/pages/`): `/` (landing), `features`, `validation`,
  `docs` (the user guide rendered at build time), `download`, `about`,
  `impressum`, `privacy` and `404`, plus `sitemap.xml` and `robots.txt`.
  `app.astro` is the application. `SiteLayout.astro` gives every content page
  head data, header, footer and the version read from `pyproject.toml`.
- **Script.** The content pages are static. The one script of their own is
  the hero film module (`src/site/hero-film.ts`); no film exists yet
  (`content/heroFilm.ts` is `null`), so the start page shows the logo still.
  The phone menu works without a script.
- **Content files** (`src/site/content/`): `site.ts` (name, slogan, menu),
  `tools.ts` (the ten tool cards with their status), `validation.ts` (every
  number with the sentence of `docs/BENCHMARKS.md`, `docs/METHODS.md` or
  `docs/RELEASE_NOTES.md` it was taken from, and its limit), `install.ts`,
  `screens.ts`, `citation.ts` (reads `CITATION.cff`), `legal.ts` (Impressum
  and privacy policy) and `heroFilm.ts`. Tests find the quoted sentences in
  their sources and compare the privacy statements with the app and relay
  code, so a changed source or a new stored field fails a test.
- **Owner data.** What only the owner can supply is an `OWNER_INPUT` marker
  (three, in `legal.ts`: name, address, contact e-mail).
- **Phones.** The app's gate is width >= 700 px, height >= 480 px and a fine
  pointer (`app/device/gate.ts`); the site's CSS uses the same rule to hide
  "Open the app" and "Download".
- **Pictures.** `npm run icons` draws the favicon, touch icons and Open Graph
  image from the vector logo; `npm run screens` takes the screenshots from
  the production build of the app with pUC19 and writes their manifest.
- **Deployment.** `.github/workflows/deploy-site.yml` builds after a green
  "CI" run on `main` and replaces the files of `SynapseBio19/synapse-website`
  only when the variable `SITE_DEPLOY_ENABLED` is `true`.
  `scripts/deploy/check-release-ready.mjs` refuses a build with an owner
  marker, a stub page or a test-build marker; `scripts/deploy/stage-site.mjs`
  keeps `CNAME` and writes `.nojekyll`. Owner guide: `docs/DEPLOYMENT.md`;
  checks before and after going live: `docs/RELEASE_CHECKLIST_0.3.0.md`.
- **App change.** The app's menu and top bar stay visible while scrolling.
- **Engine.** The only change outside `web/` is that repeated literature
  metadata warnings are grouped (`analyses/_literature/enrichment.py`).
- **Tests.** `npm run test:build` (the built site: links and fragments, no
  other origin, copy rules, legal pages, staging), Playwright `site.spec.ts`
  and `hero.spec.ts`, and `npm run test:lighthouse`, which CI runs too.
