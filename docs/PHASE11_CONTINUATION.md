# Phase 11 continuation: state after web plan 2 of 5 (analysis modules)

**Date:** 2026-12-01. **Branch:** `web/02-modules`, from `main` at `16761ac`
(plan 1 is on GitHub). The branch is **not merged and not pushed**; that is
the owner's decision. `git log main..web/02-modules` shows the commits. Resume
from here.

## What has and has not happened

- **Plan 1 (foundation, overview, ORF) is on GitHub.** GitHub Actions run
  46077216933 on commit `a54dbca` completed with conclusion "success" (all
  jobs, including job `web` with the identity step) on 2026-11-27 (see "Plan
  1 record" at the end).
- **Plan 2 is done on the branch:** the Sequence tab (virtualized viewer,
  ruler, IUPAC motif search), RNA, Protein, Restriction & cloning and Primer
  design modules in the browser, five thin `core.api` wrappers, six values
  moved out of `ui/` into UI-free functions, a test that the browser's
  results equal the native results (16 cases), and a genome-scale test.
- **Every browser test was run in Microsoft Edge** (`PW_CHANNEL=msedge`). No test has
  run in Firefox or Safari. The new genome-scale spec has **not** run on
  GitHub.
- **The restriction overview analysis with the 22 Type II enzymes did not
  finish within 10 minutes in the browser** when plan 2 was built (finding 6).
  **Resolved 2026-12-01** on branch `perf/restriction-overview`: it finishes in
  37 s on the 4.6-Mb genome and 9 s on the generated 1-Mb sequence in Edge
  (see "Genome-scale measurements").
- **Not built:** mutation and variants, reports and export, help, BLAST and
  literature from the browser, the public website, deployment. CRISPR and
  the AI Experiment Planner stay excluded (owner decision). ViennaRNA is not
  shipped; the structure tab says so. Version 0.3.0 is not tagged.

## Finished tasks of plan 2 (commits `ea638df..3615b3b`, plus Task 13)

| Task | Content | Last commit | Fix rounds |
|---|---|---|---|
| 1 | Generic paging (`page`), result trimming, module frame | `ea638df` | 0 |
| 2 | `core.api.find_motif` (IUPAC motif search) | `0c14140` | 0 |
| 3 | Sequence tab: viewer, motif search, selection | `04325e4` | 1 |
| 4 | RNA: inventory and bridge | `6880370` | 2 |
| 5 | RNA: six views | `101d633` | 2 |
| 6 | Protein module | `40a690c` | 1 |
| 7 | Restriction and cloning: inventory, wrappers, bridge | `4b55495` | 1 |
| 8 | Restriction views | `3951b73` | 1 |
| 9 | Cloning planner view | `0099cb7` | 1 |
| 10 | Primer: wrapper, inventory, bridge | `d5e53d8` | 0 |
| 11 | Primer views | `5fad9a1` | 0 |
| 12 | Browser results equal native results | `3615b3b` | 0 |
| 13 | Genome-scale spec, documentation, this file | the commit after `3615b3b` | 0 |

Each task was reviewed by a separate reviewer; findings were fixed in rounds
before a task was accepted. Task 7 was first stopped by an API safety stop
(nothing written) and dispatched again with the owner's go-ahead.

## Test results (final runs of 2026-12-01, on the code of the Task 13 commit)

| Command | Result |
|---|---|
| `python -m unittest discover -s tests -t .` | Ran 777 tests, OK (skipped=5) |
| `python -m unittest discover -s web/engine/tests -t web/engine` | Ran 174 tests, OK |
| `npm run check` (in `web/`) | 78 files, 0 errors, 0 warnings, 4 hints |
| `npm run test:unit` | 28 test files passed, 333 tests passed |
| `npx playwright test` (Edge) | 62 passed (12.8 min, of which the genome-scale spec 12.4 min) |
| `npm run test:identity` | 636 scenarios, 632 identical, 4 listed differences, 0 unexpected |

The 4 listed differences are the same BLAST environment checks as in plan 1.

## Genome-scale measurements

Spec: `web/tests/e2e/genome-scale.spec.ts`. Only a ceiling of 10 minutes per
step is asserted; the times are printed in the test output. The spec says
which input it used: locally the cached genome
`.cache/benchmarks/NC_000913.3.fasta` (4,641,652 bp) when present, else a
seeded generated 1-Mb sequence (CI; `GENOME_SCALE_INPUT=generated` forces it).
Since 2026-12-01 the restriction overview analysis must finish within the
ceiling with either input (the spec fails otherwise) and its time is printed;
before, it was cancelled at 600 s (cached genome) or after 20 s (generated).

**Machine:** Windows 11, Intel Core Ultra 7 255HX, 16 GB RAM, Microsoft Edge
158.0.4370.45 (Playwright channel `msedge`), Node 26.13.0.

Wall-clock seconds, one run each (the two genome runs are the dedicated run
and the run inside the full suite; one run of the 1-Mb input):

| Step | 4.6-Mb genome, dedicated run | 4.6-Mb genome, in the full suite | Generated 1 Mb |
|---|---|---|---|
| Load and sequence overview | 31.0 | 41.4 | 7.1 |
| Viewer: scroll to the end and back | 0.2 | 0.2 | 0.6 |
| Motif search GAATTC, both strands (1,292 hits; 480 at 1 Mb) | 0.4 | 0.9 | 0.2 |
| RNA run, cancelled 2 s after its start; engine ready again (includes the 2-s wait) | 3.9 | 4.0 | 4.0 |
| RNA run ("Run again") and the first two hairpin pages (3,684,544 candidates; 725,141 at 1 Mb) | 82.1 | 78.1 | 18.0 |
| Digest with the 22 Type II enzymes | 7.1 | 7.1 | 2.3 |
| Restriction overview analysis, 22 enzymes (before 2026-12-01) | **did not finish within 600 s** | **did not finish within 600 s** | **did not finish within 600 s** |
| Restriction overview analysis, 22 enzymes (after 2026-12-01) | **36.9** (single run, spec as modified) | not run | **9.2** |
| After the steps: the app shows the viewer again | 0.1 | 0.2 | 0.1 |

The restriction overview analysis was started by its own button (ruling R17),
waited for 600 s, then cancelled; the NOTE "Cancelled. Run the analysis again
when you are ready." appeared, the engine status returned to "ready" and the
viewer worked afterwards. How long it would take to finish is not known; the
native run of the same call took longer than 600 s on the 4.6-Mb genome too.
The cancel during the RNA run left the app usable and the next RNA run
finished. The generated 1-Mb column is from one run with the first version
of the spec, which waited the full 600 s for the restriction analysis; the
spec's CI mode (short path) was run once afterwards and passed in 1.3 min.

**Re-measured 2026-12-01** (branch `perf/restriction-overview`, same machine
and Edge, one run each): with the spec as modified, the restriction overview
analysis finished in 36.9 s on the 4.6-Mb genome and in 9.2 s on the generated
1-Mb sequence. The genome run took place while other work was running on the
machine (its other steps were slower than in the table above: load 118 s, RNA
run 252 s, digest 18 s), so 36.9 s is an upper estimate; the native run takes
25 s.

## Rulings of plan 2 that changed behavior or interfaces

R0, R3, R4, R6, R7 and R8 are internal design rules; the others changed what
the user sees or an interface. The code is right where it differs from the
plan text `docs/superpowers/plans/2026-11-30-web-02-analysis-modules.md`.

- **R0, branch.** Work on `web/02-modules`, one merge at the end.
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

## Open points after plan 2

None of these is fixed. Grouped by their effect on the user; the items that
were fixed after being found are under "Resolved later".

**Resolved later (not open):** plan 1's `$state.raw` for engine payloads and
the selected-ORF bar's wording "feeds RNA and Protein" (the modules exist)
were closed in plan 2; the page payload projection of `page` is done (the
`session_state` part below remains open).

**Needs an owner decision**
- Two browser tabs share the IndexedDB key `current`: the last tab to save
  wins and the other tab's session is lost on reload (plan 1's "high
  priority in plan 2"; not done).
- The restriction overview analysis at genome scale has no progress display
  (it finishes in under a minute since 2026-12-01; finding 6).

**Behavior the user can meet (plan 2)**
- Viewer: no guard for a sequence taller than the browser's maximum element
  height (about 23–44 Mb); no selection across the origin of a circular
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
  of cuts and of the restriction map only (beyond it the table says "not
  reported"); map label widths are estimated at 7.2 px per character; the
  Digest tab shows less end detail than the Overview (not stated in the UI);
  no test for the ends of a single-cut circle; `run_cloning` with `[]` means
  all enzymes while `run_digest` with `[]` raises (the views handle both).
- Cloning: a stale result stays visible beside the "Settings changed" note
  (as in restriction); the strategy list is keyed by index; after a restore a
  form index can point to another record (the result itself is protected by
  its hash check).
- Primer: `BindingSitesTests` in the bridge tests sit after the `__main__`
  guard; `primerTarget` is consumed while a protein record is selected; the
  GC percentage uses the Tm text helper; `Math.min` on an empty feature list;
  "N of M" comment; the `analyze_primer` wrapper also accepts a
  `ProfessionalPrimerConfig`; NaN or infinite settings pass to the engine's
  own validation.
- Engine wrappers: `find_motif` counts all hits for the exact total (slow for
  an unspecific pattern); `wraps_origin_searched` is true when the pattern is
  longer than the circle; the wrapper normalizes twice; it imports the private
  `_recognition_pattern`; whitespace is stripped before an error position is
  counted, so the position is off.

**Doc accuracy**
- `analyses/_sequence/motif.py`'s module docstring lists 11 IUPAC symbols
  where the correct set has 12 (B is missing).
- `analyses/sequence.py` is CRLF on `main`; plan 2 added one LF line, so the
  file now has mixed line endings (make that line CRLF).
- The RNA inventory omits the two screens before the terminal's RNA menu
  (their values are covered).

**Bridge and store internals**
- `session.py` has a long mangled condition near line 119; `fields` of `page`
  is not type-checked (a string iterates characters, `[]` gives empty dicts);
  `_resolve_field` accepts Unicode digits; a theoretical `TypeError` in the
  unpacking in `rna_structure`; duplicated source-line and strand mapping code
  (protein and RNA; `coords.strandLabel`); duplicated view-list constants in a
  bridge test.
- `ModuleFrame`: `aria-labelledby` and `aria-controls` can dangle with no tabs
  or inactive panels; `current` is both `$bindable` and reported through
  `onTab`; its error branch only points to the app notice.
- `session_state` still re-ships every file text after each change; the
  protein bridge uses `store_result`, not `store_protein_analysis` and
  `protein_source`, which report export (plan 3) may need.

**Tests and process**
- The RNA fixture JSON is regenerated by hand (no drift guard); several tests
  were not written red-first; the native structure result "unavailable" is not
  asserted explicitly in the identity spec; timeouts there are generous.
- Task 3's commit trailer names a different model than the others (cannot be
  amended; rule: no history rewrite).
- A restriction cancel has a unit test and the genome-scale e2e step, but no
  small-input e2e test of its own.

**Plan 1 points still open** (the numbered list of plan 1's final review,
unchanged except for the two closed ones above)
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
  module (the terminal goes to the protein menu); the Protein module exists
  now, so this can be revisited.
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
- The summary table of `docs/FEATURE_STATUS.md` still says 659 automated
  tests; the suite has 777 (pre-existing line, not rewritten).

## Findings for the owner

Pre-existing issues found during plan 2. None is fixed; each is the owner's
decision.

1. **The user guide's step-6 example yields no primer pairs.** Step 6 of
   `docs/USER_GUIDE.md` (target 396–447 on pUC19) gives 0 primer pairs in the
   terminal and in the engine. The engine's target is the region both primers
   must lie inside; 52 bp is shorter than the 80-bp minimum amplicon. The web
   shows the engine's answer with its reason (ruling R20). A target such as
   380–480 or 300–700 gives pairs (10 each, read from the engine). The guide
   was not changed.
2. **The terminal's "Complete RNA Report" prints an empty DNA preview.**
   `ui/rna_menu.py` (about line 1039) reads a key the engine never sets. The
   web shows the preview (ruling R9).
3. **The terminal's protein views crash with a `TypeError` on proteins that
   contain X** (undetermined molecular weight). The web shows "Undetermined
   (known residues: N Da)".
4. **The terminal digests RNA records in the DNA alphabet, while `core.api`
   refuses RNA for restriction.** The web follows `core.api` (ruling R15).
5. **The terminal prints primer amplicon starts 0-based**
   (`analyses/_primer/ranking.py:437`, `analyses/_primer/design.py:485`)
   while its digest listing prints them 1-based. The web shows them 1-based.
6. **The restriction overview analysis with 22 enzymes on the 4.6-Mb genome
   took longer than 600 s natively** (reported during Task 7, not re-run
   here), and in the browser it did not finish
   within 600 s either (4.6-Mb genome in two runs, and the generated 1-Mb
   sequence once; "Genome-scale measurements"). **Resolved 2026-12-01.** The
   cause was quadratic: every site re-validated the whole sequence. The
   sequence is now validated once per analysis, with bit-identical results
   (`docs/BENCHMARKS.md`, `docs/CHANGES.md`). Natively the genome takes 25 s;
   in Edge the analysis finishes in 36.9 s on the genome and 9.2 s on the
   generated 1-Mb sequence (the long-sequence NOTE was removed).

## Next: plan 3 of 5

Plan 3: mutation and variants, reports and export, help (CRISPR stays
excluded by owner decision). Plan 4: network worker, literature, the BLAST
relay and the BLAST module. Plan 5: public website, documentation pages,
legal pages, film, deployment and release readiness. Each plan is written
when the previous one is done. Before plan 3: the owner's decision on the
points under "Needs an owner decision" and on merging and pushing this
branch.

## How to resume

```bash
git switch web/02-modules
python -m unittest discover -s tests -t .
python -m unittest discover -s web/engine/tests -t web/engine
cd web && npm ci && npm run check && npm run test:unit
PW_CHANNEL=msedge PYTHON="<absolute path to the Python with the engine>" npx playwright test
npm run test:identity
```

`build:engine` needs Python on the PATH, or `PYTHON` set to an interpreter.
The genome-scale spec alone: `npx playwright test genome-scale` (about 12
minutes; `GENOME_SCALE_INPUT=generated` uses the generated 1-Mb input).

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
