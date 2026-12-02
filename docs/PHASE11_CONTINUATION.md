# Phase 11 continuation: state after web plan 3 of 5 (mutation and variants, CRISPR (Limited), reports and export, help)

**Date:** 2026-12-02. **Branch:** `web/03-mutation-reports`, from `main` at
`268d740` (plans 1 and 2 are on GitHub; plan 2 was merged into `main`). The
branch is **not merged and not pushed**; that is the owner's decision.
`git log main..web/03-mutation-reports` shows the commits. Resume from here.

## What has and has not happened

- **Plans 1 and 2 are on GitHub** (foundation, overview, ORF; Sequence tab, RNA,
  Protein, Restriction & cloning, Primer design). Plan 1's CI run
  46077216933 on `a54dbca` concluded "success" on 2026-11-27 (see "Plan 1
  record" at the end). The state of plan 2 and its measurements are condensed
  under "Plan 2 record".
- **Plan 3 is done on the branch:** Mutation & variants (mutation comparison,
  statistics, coding consequences, report and self-test; variant load, add,
  normalize, filter, statistics, analyze, compare, cohort, export, report and
  self-test), CRISPR shown as Limited (target discovery with SpCas9,
  SpCas9-NG, SaCas9 and Cas12a; user interface only, the CRISPR code is
  untouched), Reports & export (session status, JSON and Markdown report,
  per-result JSON), Help (the user guide inside the app), a binding-site
  check of primer pairs, site primers and CRISPR guides against the loaded
  variants, four thin `core.api` wrappers, a test that the browser's results
  equal the native results (8 more cases) and three more genome-scale steps.
  No scientific result and no default changed; golden-master and
  characterization snapshots are unchanged.
- **Every browser test was run in Microsoft Edge** (`PW_CHANNEL=msedge`). No test has
  run in Firefox or Safari. Nothing of plan 3 has run on GitHub (nothing is
  pushed; CI has not seen the branch). Plan 3 is not merged.
- **The genome-scale spec found two things the owner must see** (see
  "Genome-scale measurements" and "Findings for the owner"): CRISPR target
  discovery on the 4.6-Mb genome did not finish within 10 minutes in the
  browser (alone, not within 25 minutes; natively 116 s), and the complete
  JSON session report on the generated 1-Mb input ended with an engine
  restart. The final fix wave found the cause of the second (the reply was
  serialized outside the bridge's handler) and fixed it: that report is now
  798 MB and downloads in 69 s. No size limit was added.
- **Not built:** BLAST and literature from the browser (plan 4), the public
  website, deployment (plan 5). The AI Experiment Planner is "Coming soon".
  ViennaRNA is not shipped; the structure tab says so. Version 0.3.0 is not
  tagged. CRISPR is shown as Limited (UI only; CRISPR code untouched): it has
  no CFD score and no genome-wide off-target search, and the page says so
  above its tables.

## Finished tasks of plan 3 (commits `7f55e0b..` the Task 10 commit)

The plan was committed as `7f55e0b`. Each task was reviewed by a separate
reviewer; findings were fixed in rounds before a task was accepted.

| Task | Content | Last commit | Fix rounds |
|---|---|---|---|
| 1 | Mutation: `coding_consequences` wrapper, inventory, bridge | `3a2ac54` | 0 |
| 2 | Mutation views (comparison, statistics, coding consequences, report, self-test) | `4c8a996` | 2 |
| 3 | Variants: wrappers, inventory, bridge workspace with replay log | `3ae248d` | 1 |
| 4 | Variant views (load, normalize, filter, statistics, compare, cohort, export) | `c8f33d8` | 2 (the second only stored two new files with LF) |
| 5 | CRISPR (Limited): bridge and views | `96d5524` | 0 |
| 6 | Binding-site check of primer pairs, site primers and CRISPR guides | `643d3e5` | 1 |
| 7 | Reports and export | `c49c6a1` | 0 |
| 8 | Help | `5526e53` | 0 |
| 9 | Browser results of the new modules equal native results | `b881f7a` | 0 |
| 10 | Genome-scale steps, documentation, this file | the commit after `b881f7a` | 0 |

Commit `c49c6a1` names Sonnet 5.5 in its trailer where the others name Opus
5.5 (no history rewrite).

## Test results (final runs of 2026-12-02, on the code of the final fix wave)

| Command | Result |
|---|---|
| `python -m unittest discover -s tests -t .` | Ran 791 tests, OK (skipped=5) |
| `python -m unittest discover -s web/engine/tests -t web/engine` | Ran 307 tests, OK |
| `ruff check .` and `scripts/ci/pyright_gate.py` | all checks passed; pyright: 11 errors, all in the allow-listed `analyses/crispr.py` |
| `npm run check` (in `web/`) | 0 errors, 0 warnings, 4 hints |
| `npm run test:unit` | 34 test files passed, 411 tests passed |
| `npx playwright test --grep-invert genome` (Edge) | 77 passed (1.9 min; the genome-scale spec is run on its own, below) |
| `GENOME_SCALE_INPUT=generated npx playwright test genome-scale` | 1 passed (2.97 min) |
| `npm run test:identity` | 636 scenarios, 632 identical, 4 listed differences, 0 unexpected |

The 4 listed differences are the same BLAST environment checks as in plan 1.

## Genome-scale measurements

Spec: `web/tests/e2e/genome-scale.spec.ts`. Only a ceiling of 10 minutes per
step is asserted; the times are printed in the test output. The input is the
cached genome `.cache/benchmarks/NC_000913.3.fasta` (4,641,652 bp) when
present, else a seeded generated 1-Mb sequence (CI; `GENOME_SCALE_INPUT=generated`
forces it). Plan 3 added three steps on the same input: CRISPR SpCas9 target
discovery; a generated seeded VCF of 100,000 records (4.3 MB; SNVs and
two-base deletions at ascending positions inside the sequence) loaded and then
its statistics; the complete session report (JSON) after all other steps. A
step that does not finish within 600 s is cancelled and recorded (printed as
"REPORT TO THE OWNER" and attached to the test as an annotation) and does not
fail the test. A step that ends with the engine's "stopped and was restarted"
ERROR fails the test (the restart loses every result), and so does any other
ERROR; the session report must finish or show the engine's own "too large for
this browser's memory" ERROR. No size limit was added.

**Machine:** Windows 11, Intel Core Ultra 7 255HX, 16 GB RAM, Microsoft Edge
(Playwright channel `msedge`), Node 26.13.0. The machine was not otherwise
idle; the same step differed by up to a factor of three between runs, so read
the figures as orders of magnitude.

Wall-clock seconds. The genome column is the dedicated run of Task 10 (the
implementer's report `task-10-report.md` in the plan-3 working folder); the
generated column is the run of the final fix wave (2026-12-02, whole spec
2.97 minutes, one run, after the report fix below):

| Step | 4.6-Mb genome (Task 10 run) | Generated 1 Mb (final fix wave) |
|---|---|---|
| Load and sequence overview | 107.4 | 7.6 |
| Viewer: scroll to the end and back | 0.6 | 0.2 |
| Motif search GAATTC (480 hits at 1 Mb) | 1.8 | 0.2 |
| RNA run cancelled; engine ready again (includes the 2-s wait) | 9.1 | 3.9 |
| RNA run and the first two hairpin pages (725,141 candidates at 1 Mb) | 166.4 | 18.8 |
| Digest with the 22 Type II enzymes | 10.5 | 2.0 |
| Restriction overview analysis, 22 enzymes | 20.5 | 4.1 |
| CRISPR SpCas9 target discovery | **did not finish within 600 s** (cancelled at 604.6) | 22.4 (125,085 candidates) |
| VCF of 100,000 records: load | 5.0 | 3.6 |
| VCF of 100,000 records: statistics (17 fields in the page) | 1.1 | 1.1 |
| Session report (JSON) | 12.5 (85.12 MB) | 69.2 (797.93 MB) |
| After the steps: the app shows the viewer again | 0.1 | 0.2 |

The 4.6-Mb figures were not measured again in the final fix wave; Task 10
also ran the full suite on the genome, with the same outcome (CRISPR cancelled
at 605.2 s, the JSON report 12.8 s). Task 10 ran the generated input three
times (the first two with a faulty CRISPR locator that waited the full 600 s);
all three ended the session report with an engine `MemoryError` after 76 s,
83 s and 208.2 s.

**Session report, cause and fix (final fix wave).** The three failures were
not memory exhaustion while building the report. The reply carrying the full
text was serialized to JSON outside the bridge's handler (in the worker's
`_call`), so a `MemoryError` there could not become an input error and
restarted the engine instead, dropping every result. On the genome the
CRISPR step had been cancelled, so that report held no CRISPR result; the
1-Mb report held 125,085 CRISPR candidates and 725,141 hairpin candidates
and is far larger (798 MB in the final run). Now the text stays in the
worker, the reply holds `{filename, text_result_id, text: {total, first}}`,
the page reads the rest in windows of 20,000 characters (`text_window`) and
builds the download from the windows (a single JavaScript string of 798 MB
fails with "Invalid string length" in Edge, so the page never joins it), and
`dispatch.handle_text` serializes every reply inside the bridge so a
`MemoryError` becomes the input error "The report is too large for this
browser's memory; the terminal version can write it." (tested with a stub).
Whether a larger session still exhausts the memory is not known.

**CRISPR diagnosis (a temporary spec, deleted, not committed).** CRISPR alone
in a fresh session with nothing else loaded: 100,000 bp 6.2 s, 1,000,000 bp
58.7 s, and the 4.6-Mb genome **not finished after 1,524.7 s** (the wait
was stopped there; the run was not cancelled in the UI). Natively, the bridge
function `run_crispr` takes 1.3 s (100 kb), 20.6 s (1 Mb) and 115.7 s
(4.6 Mb, 542,072 candidates). At 1 Mb the browser took 58.7 s here, 61.3 s in
the Task 10 spec run and 22.4 s (29.5 s in an earlier, failed attempt of the
same wave) in the final fix wave, against 20.6 s natively: the same step on
the same machine and input varied by almost a factor of three, and the logs do
not say why (the machine was not otherwise idle; load is plausible but was not
measured). So at 1 Mb the browser is between about 1 and 3 times slower than
native, and at 4.6 Mb more than 13 times (not finished after 1,524.7 s against
115.7 s); the cause (memory pressure in the 32-bit Pyodide heap,
or the conversion of the candidates for the page) was not investigated.
Cancelling the step during the 600-s wait worked: the engine returned to
"ready" and the later steps ran.

**Plan 2 measurements** (4.6-Mb genome, same machine, 2026-12-01) were in the
same order: load 31 s, RNA run 78 to 82 s, digest 7 s; the restriction overview
analysis with 22 enzymes took 36.9 s after the 2026-12-01 speed-up (it had not
finished within 600 s before).

## Rulings of plan 3 that changed behavior or interfaces

The code is right where it differs from the plan text
`docs/superpowers/plans/2026-12-02-web-03-mutation-crispr-reports-help.md`.
Positions of the new modules and the per-field bases are in
`docs/superpowers/plans/2026-12-02-web-03-inventory.md`.

- **R0, branch.** Work on `web/03-mutation-reports` in the main checkout (no
  worktree), as plans 1 and 2 did.
- **R1, models.** Implementers and task reviewers on Sonnet, the final review
  on Opus (Sonnet if stopped); costs: somewhat shallower per-task review.
- **R2, self-test view.** `SelfTest.svelte` is generic (`{tests, passed,
  total}`) and is reused by the variant self-test.
- **R3, test target.** The binding-site test designs primers on pUC19 with
  target 380 to 480 (plan 2 R20: 396 to 447 gives 0 pairs).
- **R4, HGVS texts.** The c. and p. strings come from the bridge
  (`mutation_hgvs_c`, `mutation_hgvs_p`, `hgvs_c_allele` as `reporting.py`
  computes them), not parsed from report text in TypeScript.
- **R5, test expectations.** Typed expected numbers in e2e tests (Ti/Tv,
  identity) were replaced by engine-derived ones; errors of `mutation_report`
  are shown.
- **R6, replay log.** Only operations that change the variant set (load, add,
  normalize, filter) are logged and replayed; read-only calls are not (they
  would bloat the autosave with compared VCF texts). A normalize step is logged
  with its record index and replayed against that record's sequence; the
  mapping is used only while that record is selected. Final fix wave: the log
  is compacted on append (a load drops every earlier step, a filter replaces
  the earlier filters, a step that changes the set drops the filter before
  it), every step carries the record-selection epoch it ran in, and the replay
  maps variants and stores the analysis only for steps of the current epoch.
  A load now also clears the pipeline's mapped variants, which belonged to the
  set it replaces (the terminal keeps them; without this, a replay from the
  compacted log would differ from the live session). A failed replay keeps the
  failed step and the untried ones in the log.
- **R7, validation warnings.** `analyze_variants` appends `validation_warnings`
  to the result in place (engine behavior; finding 7). The web re-runs the
  analysis only after set-changing operations; "Analyze Variants" shows the
  last analysis, not a fresh run with duplicated warnings.
- **R8, fixed decimals.** One shared `pyFixed` (exact, half-even, like
  Python) in `format/numbers.ts` for the mutation, variant and CRISPR views,
  tested against Python-generated strings; the shared `formatFixed` (Intl) of
  the older modules is unchanged (finding 8).
- **R9, ORF-restricted CRISPR.** ORF-restricted CRISPR results get no
  binding-site check (`None`), as the terminal passes the ORF sequence there
  and finds no mapping.

Accepted deviations that changed behavior or interfaces:

- An IUPAC-R pasted record is refused by the engine until its type is declared
  DNA; the Mutation view shows the existing Declare control next to that error.
  The hint asks the user to select the record first, because the Declare
  control appears only for the selected record (Task 2; accepted).
- Coding Run again re-runs the comparison; the self-tests run on a button.
- The Variant workspace has a new bridge call `variants_state` (restores the
  filter view without logging a duplicate step); `MethodLimits` handles an
  `input_sha256` of null; any `.gz` VCF is refused; `db.ts` `loadSession`
  keeps the variant log so the autosave does not lose it; the project-file
  schema has the variant set.
- The web CRISPR runs the engine's default design configuration (the terminal
  asks for GC limits); the entries "mutation targets" and "local reference
  sequences" are terminal only.
- The e2e identity test strips the per-entry `python_version` too (Pyodide
  3.14.2 against native 3.14.6); `native.ts` `maxBuffer` is 256 MiB; the
  session report's `rna_source` stays empty as in the terminal.
- Help renders the user guide at build time without syntax highlighting (the
  highlighter's colors failed the axe contrast check); Help is reachable
  without a record; its table of contents omits the guide's own "Contents"
  heading; `guideLinks.ts` maps the guide's links to modules.
- Positions in the binding-site check are shown grouped ("1,234"); the
  terminal prints "1234" (web convention).

## Rulings of plan 2 that changed behavior or interfaces

R0, R3, R4, R6, R7 and R8 are internal design rules; the others changed what
the user sees or an interface. They still apply.

- **R0, branch.** Work on `web/02-modules`, one merge at the end (done).
- **R1, primer target.** The viewer's "Use as primer target" stores
  `session.primerTarget` (0-based start, inclusive end); the Primer module
  consumes it once and shows it 1-based.
- **R2, native expectations in e2e tests.** `web/tests/e2e/native.ts` runs
  `core.api` natively from a test (interpreter from `PYTHON`, else `python`
  or `python3`), so expected values come from the engine.
- **R3, bridge storage.** Every run function stores its result through one
  helper (`_store`) that also trims the shared pipeline slot.
- **R4, paging.** `page` resolves the field on the raw payload and converts
  only the requested window, so a genome-scale list is not converted per call.
- **R5, GAATTC.** The plan said one hit; the site is palindromic, so the engine
  reports two (one per strand). Tests cover both settings.
- **R6, cancel and restore.** After a cancel or a restore every engine-held
  result that the restore did not recreate is dropped; views recompute
  through `ensure` or show "Run again". `page` checks that the result is
  current.
- **R7, ORF-dependent results.** RNA, RNA structure and Protein results are
  current only for the selected ORF and genetic code they ran with.
- **R8, RNA structure.** `rna_structure` uses
  `core.api.rna_secondary_structure(..., include_hairpin_screen=False)`; the
  structure tab pages the current RNA result's hairpins (as the terminal
  reuses them), so there is no second copy of 3.7 million candidates.
- **R9, RNA report.** The web's Complete RNA Report shows the DNA preview the
  terminal intends (finding 2). The label is the engine's "Selected DNA";
  the terminal prints "Full DNA Sequence".
- **R10, RNA structure tab.** Named "Secondary Structure (ViennaRNA)"; reachable
  without a current RNA result; shows the ViennaRNA sentence and the engine's
  reason; the user guide's text is quoted with the lead-in "From the user
  guide (terminal version):"; an invalid form never starts a silent run.
- **R11, protein from an ORF.** The input label shows the selected ORF's
  frame; the engine's own `reading_frame` of the CDS stays engine data.
- **R12, quoted terminal text.** Menu names inside quoted terminal text are
  replaced by the web sidebar's names; the rest stays verbatim.
- **R13, new `core.api` wrappers** (the plan named only digest and planner):
  `restriction_analysis`, `design_cloning`, `evaluate_cloning`; `find_motif`
  and `analyze_primer` came with their tasks. Each is thin, documented and
  tested against the terminal's own call.
- **R14, slow analysis.** The restriction overview analysis is its own
  cancelable run, separate from the (fast) digest; it is not silently limited
  at genome scale.
- **R15, RNA and restriction.** RNA records are refused by the digest and the
  analysis ("restriction enzymes cut DNA"), as `core.api` does (finding 4).
  The insert for cloning may come from any loaded file.
- **R16, currency.** For restriction and cloning a result is shown only for
  the exact settings and the hash of every record the run read.
- **R17, explicit run.** The restriction analysis and the digest start on a
  click, not when the tab opens.
- **R18, fragment ends.** The fragment table joins each cut to the engine's
  overhang data ("not reported" if missing); end compatibility is the
  Cloning Analysis tab's output.
- **R19, cloning list.** The web caps "top strategies" at 100 (the terminal has
  no limit).
- **R20, primer target in tests.** The e2e test uses a target for which the
  engine designs pairs (380–480); the guide's 396–447 is shown as the engine
  answers it (finding 1).
- **R21, single primer.** The view shows all three Tm values the engine
  computes; the terminal prints the one of the chosen model.
- **Positions.** Engine fields are 0-based or 1-based per field; the page
  shows every number 1-based inclusive. The per-field base is recorded in the
  inventory `docs/superpowers/plans/2026-11-30-web-02-inventory.md`.

## Open points after plan 3

None of these is fixed. Grouped by their effect on the user. The plan-2 and
plan-1 points that plan 3 did not close follow under "Open points of plans
1 and 2".

**Needs an owner decision**
- CRISPR target discovery on a genome-scale record does not finish in the
  browser within 10 minutes (finding 9). The complete JSON session report no
  longer restarts the engine (finding 10, fixed); a report too large for the
  browser's memory gives the engine's red ERROR. Neither has a size limit.
- Two browser tabs share the IndexedDB key `current` (plan 1, still open).
- Branch `web/03-mutation-reports`: merge and push.

**Behavior the user can meet (plan 3)**
- Mutation: the IUPAC-R record needs a declared type first (engine); Coding
  Run again re-runs the comparison; `ratioText` with NaN is untested; the
  self-test's cancel and error paths are untested.
- Variants: "Analyze Variants" shows the last analysis, not a fresh one (R7); a
  reference-only load
  leaves extras; `db.ts` does not validate `variant_set` (replay tolerates
  it); the replay drops the exception cause; the record argument is compared with `==`
  (bool or float equal to an index); a re-registered result keeps the old
  record's name; `variants_state` creates a `variant_filter` result per call;
  `loadReport` shows no progress; no e2e test of a real cancel or of a
  normalized record switch; 8 of 12 tabs have an axe scan.
- CRISPR: "Supported Systems" is marked shown although only the selected
  system's details show; `crispr_systems` is not retried after a failure; the
  e2e test compares the first 5 candidates only; the test of the terminal-only
  list does not check that the list is complete (Task 5, parked); no GC limits, mutation
  targets or local reference sequences (terminal only); an ORF-restricted
  design gets no binding-site check (R9).
- Binding-site check: no component test that CrisprView and SitePrimers render
  the section with a mapping.
- Reports: a stale status can sit beside a refresh error; `result_json` looks the result up before
  `_require_record`.
- Help: guide-body anchors use native hash navigation; the table-of-contents
  jump does not move focus; a `./x.md` link case is untested.

**Doc accuracy and process**
- The mutation module imports the private `_first` and `_reshape` of
  `modules_rna`; a local import copy; `use_selected_orf` non-bool is silently
  false; `coding_consequences` does not check the module.
- Tests: the mutation IUPAC test branches on try/except; the ORF coding test
  compares proteins only; the JSON text test of the report is near-tautological
  (compare with the bytes of `export_analysis_report`); the overtake unit test
  uses `reset`; no 64-hex or uniqueness vacuity guard in the digest test;
  `native_digests.py` import placement; per-module CSS duplication (`.btn`);
  `fixedText` is imported from `variantFormat` (should live in
  `format/numbers.ts`); cosmetic: indentation in `VariantAnalyze.svelte`
  line 7, import order in `VcfSource.svelte`, a placeholder line in
  `gen_variants_fixture.py`.
- Commit `c49c6a1` names Sonnet 5.5 in its trailer.

## Open points of plans 1 and 2

The plan-2 list is kept as it was where plan 3 did not touch the item.
Closed by plan 3: "the summary table of `docs/FEATURE_STATUS.md` says 659
tests" (now updated), and the plan-2 note that report export may need
`store_protein_analysis` (the report works from the stored results).

**Behavior the user can meet (plan 2)**
- Viewer: no guard for a sequence taller than the browser's maximum element
  height (about 23-44 Mb); no selection across the origin of a circular
  record; a jump survives a record switch; a failed window is never retried;
  the edge auto-scroll while dragging runs only on pointer movement; a "+"
  then "both" strand change can race its fetch; the copy label can show an
  old range after awaits; no h1 on the Sequence tab.
- Motif: a cancel of another run clears a finished motif result to idle
  without a "Run again" prompt; `motifHits` is typed `any[]`.
- RNA: the MFE block has no RNA line above the dot-bracket (unreachable in
  the browser, where ViennaRNA is not shipped).
- Protein: the message for AMBIGUOUS or INVALID records in the Protein module
  is web-only and not yet in the inventory; the unpaired-cysteine count is the
  literal "1"; the mass of a known-residue protein includes one water mass
  (engine behavior).
- Restriction: the enzyme text field is shared by the Digest and Analysis tabs
  (terminal parity, surprising); fragment ends are looked up in the first page
  of cuts and of the restriction map only; map label widths are estimated at
  7.2 px per character; the Digest tab shows less end detail than the
  Overview; no test for the ends of a single-cut circle; `run_cloning` with
  `[]` means all enzymes while `run_digest` with `[]` raises.
- Cloning: a stale result stays visible beside the "Settings changed" note;
  the strategy list is keyed by index; after a restore a form index can point
  to another record (the result is protected by its hash check).
- Primer: `BindingSitesTests` in the bridge tests sit after the `__main__`
  guard; `primerTarget` is consumed while a protein record is selected; the
  GC percentage uses the Tm text helper; `Math.min` on an empty feature list;
  the `analyze_primer` wrapper also accepts a `ProfessionalPrimerConfig`;
  NaN or infinite settings pass to the engine's own validation.
- Engine wrappers: `find_motif` counts all hits for the exact total (slow for
  an unspecific pattern); `wraps_origin_searched` is true when the pattern is
  longer than the circle; the wrapper normalizes twice and imports the private
  `_recognition_pattern`; whitespace is stripped before an error position is
  counted, so the position is off.
- The restriction overview analysis at genome scale has no progress display.

**Doc accuracy (plan 2)**
- `analyses/_sequence/motif.py`'s module docstring lists 11 IUPAC symbols
  where the correct set has 12 (B is missing).
- `analyses/sequence.py` is CRLF on `main`; plan 2 added one LF line, so the
  file has mixed line endings (make that line CRLF).
- The RNA inventory omits the two screens before the terminal's RNA menu.

**Bridge and store internals**
- `session.py` has a long mangled condition near line 119; `fields` of `page`
  is not type-checked; `_resolve_field` accepts Unicode digits; a theoretical
  `TypeError` in `rna_structure`; duplicated source-line and strand mapping
  code; duplicated view-list constants in a bridge test.
- `ModuleFrame`: `aria-labelledby` and `aria-controls` can dangle with no tabs
  or inactive panels; `current` is both `$bindable` and reported through
  `onTab`; its error branch only points to the app notice.
- `session_state` still re-ships every file text after each change.

**Tests and process (plan 2)**
- The RNA fixture JSON is regenerated by hand (no drift guard); several tests
  were not written red-first; the native structure result "unavailable" is not
  asserted in the identity spec; timeouts there are generous.
- Plan 2's Task 3 commit trailer names a different model than the others.
- A restriction cancel has a unit test and the genome-scale step but no
  small-input e2e test.

**Plan 1 points still open**
- `session.params` keys from untrusted or older project files go straight to
  `find_orfs` as keyword arguments; validate them against its signature.
- Display decimation of the profiles picks every n-th window, which can hide a
  narrow spike; use a min/max envelope.
- The linear ORF map has one tab stop per ORF; use a roving tabindex.
- CSP groundwork: Astro's inline hydration scripts, inline `style` widths, and
  Pyodide needs `'wasm-unsafe-eval'`.
- A drop outside the drop zone navigates away and loses the session; the drop
  zone flickers on dragleave; the drop handler is untested.
- A clear can race an in-flight save; a late Open can replace a newer session;
  the open-project dialog does not take focus.
- A project file without `sha256` is accepted; project files have no size cap;
  an unversioned stored session is refused but not deleted; `schema_version`
  is checked as a minimum while the schema says a constant.
- A file dropped before the saved-session check finishes is queued ahead of the
  restore and silently discarded by its reset; side effects (recent files,
  notices) run after a failed restore.
- The version NOTE disappears if the manifest fetch fails; a boot failure shows
  no ERROR notice; the device gate is evaluated once at mount.
- A failed re-sync after a load reports an error after a successful load; the
  record selector is one-way when a selection fails; `selectRecord` and
  `declareType` are not serialized with loads; the type notice is not shown
  again after a re-sync following a cancel; a small cancel window exists
  between `load_text` and the first `session_state`.
- Declaring PROTEIN for a first-loaded AMBIGUOUS record keeps the Overview
  module (the terminal goes to the protein menu).
- Overview: a stale run error is still reported as a notice after a record
  switch; the complexity profile total assumes both profiles were thinned the
  same way; created-at parsing handles only `+00:00`.
- ORF: the form is filled once; Next page under a narrow filter may not
  advance; a failed reselect leaves a stale bar; a cancel of another run
  recomputes a finished ORF result; a re-run that fails or is cancelled hides
  its NOTE while the old result stays.
- Client: cancel during boot or restart does nothing and a second concurrent
  cancel resolves early; the worker is not terminated on unmount; the manifest
  fetch does not check `res.ok`; the landing-page request check stops at load;
  the `status` field is publicly mutable.
- Error reporting: an ERROR sentence breaks when the engine message lacks a
  final period; the unspecified error branch text of the overview is not
  specified; an empty `str(exc)` has no fallback; `ValueError` is reported as
  `input` and may mask an engine bug (plan mandated); unknown keyword
  arguments to `run_orfs` and `page` are reported as `internal`.
- Engine and bridge: `select_orf` adds `search_parameters` to the stored raw
  ORF (the terminal does the same); restore is not atomic; result ids restart
  after a restore; the ORF key `--3:1625-2485` has a double minus (plan
  mandated); `_has_header` is loose (it accepts `LOCUS`); `restore` re-calls
  `int(index)` in its warning path; `result: Any` typing in the dispatcher.
- Build and identity: `build-engine` failures are opaque; an empty examples
  folder passes silently; `synapseVersion` is parsed from the wheel name; the
  build runs twice under Playwright; a no-op `.replace` in `run.mjs`; a
  scenario listed but missing prints a misleading "now identical" note; the
  self-check does not assert that a leaf changed; `after.hash` is unused;
  `test:identity` has no build step and prints a raw stack trace when
  `manifest.json` is missing.
- Accessibility and markup: the "skipped by Tab" test checks markup only; the
  Planner entry has `aria-disabled` without a role; the engine-status text is
  not `aria-hidden`; `role=status` wraps the Cancel button; the dot marker has
  no accessible name; the full-width plus sign is part of a button name;
  unwired buttons are enabled.
- Tests and style: trivially true "no pyodide on /" check; the stale-reply
  test would pass without the worker guard; the dot test lacks `cx`/`cy`
  assertions; a `.first()` in the load spec; the phone e2e uses
  `waitForTimeout(1500)`; weak e2e filename check; the corrupt-session e2e
  test may race the 500 ms autosave; no ORF cancel e2e test; the `App.cancel`
  wrapper is untested; one test relies on `calls.at(-2)`; `cancelWithNotice`
  is dead code; inline hex colors instead of tokens; unused
  `@testing-library/jest-dom` and undeclared `@sveltejs/vite-plugin-svelte`;
  "(windows a-b)" should read "window" for one; arguments are JSON-encoded
  three times.

## Findings for the owner

Pre-existing issues and measurements found during plans 2 and 3. None is
fixed; each is the owner's decision. Findings 1 to 6 are from plan 2 and are
still open except where marked.

1. **The user guide's step-6 example yields no primer pairs.** Step 6 of
   `docs/USER_GUIDE.md` (target 396-447 on pUC19) gives 0 primer pairs in the
   terminal and in the engine. The engine's target is the region both primers
   must lie inside; 52 bp is shorter than the 80-bp minimum amplicon. The web
   shows the engine's answer with its reason (plan 2 R20). A target such as
   380-480 or 300-700 gives pairs. The guide was not changed.
2. **The terminal's "Complete RNA Report" prints an empty DNA preview.**
   `ui/rna_menu.py` (about line 1039) reads a key the engine never sets. The
   web shows the preview (plan 2 R9).
3. **The terminal's protein views crash with a `TypeError` on proteins that
   contain X** (undetermined molecular weight). The web shows "Undetermined
   (known residues: N Da)".
4. **The terminal digests RNA records in the DNA alphabet, while `core.api`
   refuses RNA for restriction.** The web follows `core.api` (plan 2 R15).
5. **The terminal prints primer amplicon starts 0-based**
   (`analyses/_primer/ranking.py:437`, `analyses/_primer/design.py:485`)
   while its digest listing prints them 1-based. The web shows them 1-based.
6. **Restriction overview with 22 enzymes on the 4.6-Mb genome** took longer
   than 600 s natively and in the browser in plan 2. **Resolved 2026-12-01**
   (the sequence is validated once per analysis; bit-identical results). It
   finishes in 12 to 37 s in Edge on the genome in the runs of plans 2 and 3.
7. **`analyze_variants` appends `validation_warnings` to its result in
   place**, so running the analysis twice on the same set duplicates the
   warnings; the terminal's choices 6 and 11 do this (the report shows the
   duplicates). The web re-runs the analysis only after set-changing
   operations (R7).
8. **The shared `formatFixed` (Intl) rounds some half-way values differently
   from the terminal.** It rounds the shortest decimal string (0.154215 gives
   0.15422); Python and the terminal round the binary value (0.15421). The
   mutation, variant and CRISPR views use the Python-exact `pyFixed`; the older
   modules (overview, ORF, RNA, protein, restriction, primer) still use
   `formatFixed` and can differ from the terminal in the last digit.
9. **CRISPR target discovery at genome scale does not finish in the
    browser in time.** 4.6-Mb genome: not within 600 s in the full spec and not
    within 1,524.7 s alone (natively 115.7 s for the bridge call, 542,072
    candidates); 1 Mb: 22.4 to 61.3 s in four recorded runs (natively 20.6 s; the runs differ, see the CRISPR diagnosis). The step is
    cancelable and the app stays usable. No size limit was added (design 6.7);
    the owner decides between a limit, a warning, progress display, or an
    investigation of the cause.
10. **The complete JSON session report restarted the engine (fixed in the
    final fix wave).** On the generated 1-Mb input it ended three times out of
    three with "The engine stopped and was restarted" after 76 to 208 s. The
    cause was the serialization of the reply outside the bridge's handler (see
    "Session report, cause and fix"); the 798-MB report now downloads in 69 s.
    On the 4.6-Mb genome the report (85.12 MB) finished in 11 to 13 s before
    the fix. No limit was added.
11. **`web/tests/e2e/types.spec.ts` "102 bp" locator (fixed).** It matched the
    header chip and the KPI and flaked twice; it is now scoped to the KPI
    cards.

## Next: plan 4 of 5

Plan 4: network worker, literature, the BLAST relay and the BLAST module.
Plan 5: public website, documentation pages, legal pages, film, deployment
and release readiness. Each plan is written when the previous one is done.
Before plan 4: the owner's decision on the points under "Needs an owner
decision" (including findings 9 and 10) and on merging and pushing this
branch.

## How to resume

```bash
git switch web/03-mutation-reports
python -m unittest discover -s tests -t .
python -m unittest discover -s web/engine/tests -t web/engine
cd web && npm ci && npm run check && npm run test:unit
PW_CHANNEL=msedge PYTHON="<absolute path to the Python with the engine>" npx playwright test
npm run test:identity
```

`build:engine` needs Python on the PATH, or `PYTHON` set to an interpreter.
The genome-scale spec alone: `npx playwright test genome-scale`; with
`GENOME_SCALE_INPUT=generated` it took 2.97 minutes in the final fix wave.
With the cached genome the spec took 15.6 minutes inside the Task 10 full run.

## Plan 2 record (analysis modules, on `main`)

Plan 2 (commits `ea638df..3615b3b` plus its documentation commit) added the
Sequence tab (virtualized viewer, ruler, IUPAC motif search), RNA, Protein,
Restriction & cloning and Primer design, five thin `core.api` wrappers, six
values moved out of `ui/` into UI-free functions, a test that the browser's
results equal the native results (16 cases) and the genome-scale spec. Its
last test run was Python 777, bridge 174, Vitest 333, Playwright 62, identity
636 scenarios (632 identical, 4 listed, 0 unexpected). Its tasks were 13; the
fix rounds ranged from 0 to 2 per task.

## Plan 1 record (foundation, merged into `main` on 2026-11-27)

Plan 1 tasks 1 to 11 (toolchain, bridge, session, identity job, engine
worker and client, app shell, start page, autosave and project files,
overview, ORF module, documentation; commits `44b51a9..70fc72f`), a final
review of the whole branch and one fix wave were done; its last test run
was Python 722, bridge 35, unit 135, Playwright 35, identity 636 scenarios
(632 identical, 4 listed, 0 unexpected). Its first CI run on GitHub passed
except one browser test that timed out on the slower runner; the follow-up
commit fixed the app behavior behind it.

Plan 1 rulings that still apply (summary): R3 (the bridge registers
`genetic_codes`), R4 (`reset()` of the bridge session), R5 (engine under
`/app/engine/`, examples under `/app/examples/`), R6 (`handle` never raises;
duplicate `register` refused), R7 (identity run keeps the repository mount
writable, bytecode writing blocked), R8 (a failed restore after a cancel
rejects `cancel()` with an `internal` error), R9 (notices have a Dismiss
button and are not duplicated), R10 (the bridge mirrors the terminal's record
type rules: `type_reasons`, up to 20 `invalid_symbols`, `declare_type`; INVALID
is refused, AMBIGUOUS gives a NOTE with a Declare control, a protein goes to
the Protein module), R11 (protein lengths in "aa"), R12 (`session.declared` in
the project file), R13 (`records[].sha256`, mismatch gives a WARNING), R14
(profile windows come from the engine's `profile_resolution`; windows with no
value are gaps), R15 (the RNA overview is matched to the record through
`hasCurrent`), R16 (CI job `web` on Node 24, telemetry off, a same-origin
test), R17 (record indices in project files count across all files; only
types are checked at parse time), R18 (a `fatal` reply restarts and restores
the worker). The stored session carries `version: 1`.
