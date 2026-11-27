# Phase 11 continuation: web plan 1 of 5 (foundation)

**Date:** 2026-11-27. **Branch:** `web/01-foundation` (from `main` at
`44b51a9`). **Last updated:** in the final-review fix wave, on top of
`9e4b0be`; this text is part of the last commit of that wave (see "Final
review" below; `git log` shows the current tip). Resume from here.

## What has and has not happened

- **Nothing of the web work is pushed to GitHub.** The branch exists only on
  the owner's PC. `main` is untouched.
- **The CI job `web` has never run on GitHub.** Its commands were run only
  locally. Risks that only GitHub can settle: the action versions in the job
  (`setup-node@v7`) and `pip wheel` build isolation on the runner.
- **Playwright ran locally against Microsoft Edge** (`PW_CHANNEL=msedge`).
  Chromium is not installed on this PC; CI installs it
  (`npx playwright install --with-deps chromium`). No test has run in
  Chromium, Firefox or Safari.
- The identity job runs the engine under Node, not in a browser page. In a
  real browser the engine ran only in the Playwright tests and in the spike
  (`docs/superpowers/specs/2026-11-26-spike-findings.md`).
- Not built: the other analyses in the browser, the public website,
  documentation and legal pages, the film, BLAST and literature from the
  browser, deployment. Version 0.3.0 is not tagged (release rule of the
  design, section 1).

## Finished tasks (commits `44b51a9..70fc72f`)

| Task | Content | Last commit |
|---|---|---|
| 1 | Toolchain (Astro, Svelte, Vitest, Playwright) and CI job | `30d44b3` |
| 2 | Bridge dispatcher and result views | `ca38fa2` |
| 3 | Bridge session: load, overview, ORFs, selection, restore | `8ca16d5` |
| 4 | Identity job (636 scenarios in Pyodide) | `f2a9a1b` |
| 5 | Engine worker and client with cancel and restore | `6073e01` |
| 6 | App shell, sidebar, device gate, notices | `4918231` |
| 7 | Start page, loading, record switcher, record types | `64a3fec` |
| 8 | Autosave and project files | `067edfc` |
| 9 | Sequence overview module with "Method & limits" | `b3692d0` |
| 10 | ORF module (maps, table, selection, CSV) | `70fc72f` |
| 11 | Documentation (this file and the web sections of the docs) | `0a409d5` (follow-ups `0999f24`, `9e4b0be`) |

Each task was reviewed, and review findings were fixed in rounds before the
task was accepted. Fix rounds: T1–T2: 0; T3–T8: 1 each; T9: 2; T10: 1;
T11: 2; final review: 1 fix wave.

## Final review (whole branch, `44b51a9..9e4b0be`)

A final review of the whole branch found one critical and several important
items; one fix wave fixed them:

| Commit | Fix |
|---|---|
| `85f9aa7` | Project files with a later record of a multi-record file selected, or with a declared type, were refused as damaged: record indices were checked against the number of files. Only their types are checked now (R17). |
| `616b205` | A `fatal` reply to a call left a dead engine shown as "ready"; it now restarts and restores the worker (R18). The bridge keeps only the latest result per module and drops results on a record switch. |
| `deaf27f` | An empty ORF minimum length was sent as 0; it now blocks the search with a NOTE. The molecular-weight card says "(dsDNA)". The top bar's save label follows the autosave; a failed "Clear all data" restores the autosave and shows an ERROR. |
| `6616b52` | Found by the new project-file e2e test: `restore` returned the record infos from before it re-applied the declared types, so a restored declared record showed "type not determined". It now returns them after the declarations. |
| last commit of the wave | CI job `web` on Node 24 with `ASTRO_TELEMETRY_DISABLED=1`; an e2e test that every request from boot through an ORF run is same-origin; an autosave e2e test waits for the overview before re-opening the start page; documentation corrections (this file, `docs/ARCHITECTURE.md` section 10, `docs/FEATURE_STATUS.md` section 19, README). |

## Test results (run on 2026-11-27 in the final-review fix wave, on the code of its last commit)

| Command | Result |
|---|---|
| `python -m unittest discover -s tests -t .` | Ran 722 tests, OK (skipped=5) |
| `python -m unittest discover -s web/engine/tests -t web/engine` | Ran 35 tests, OK |
| `npm run check` (in `web/`) | 46 files, 0 errors, 0 warnings, 3 hints |
| `npm run test:unit` | 16 test files passed, 135 tests passed |
| `npx playwright test` (Edge) | 35 passed |
| `npm run test:identity` | 636 scenarios, 632 identical, 4 listed differences, 0 unexpected |

The 4 listed differences are BLAST environment checks (install path
reporting and `os.link`), each with its reason in
`web/engine/identity/expected_differences.json`.

## Rulings that changed behavior or interfaces

These deviate from the plan text
`docs/superpowers/plans/2026-11-26-web-01-foundation.md`; the code is right
where they differ.

- **R5, paths.** The assembled engine is served under `/app/engine/` and the
  examples under `/app/examples/` (build output in `web/public/app/engine/`
  and `web/public/app/examples/`, both git-ignored), not `/engine/`.
- **R3, genetic codes.** The bridge registers `genetic_codes()` (read-only,
  from `core.seqtools`); the ORF form uses it to list the NCBI tables.
- **R4, session reset.** The bridge session has `reset()`, used by tests and
  by `restore`.
- **R6, dispatcher.** `handle` never raises (the registry lookup is inside
  its `try`); `register` refuses a duplicate name.
- **R7, identity run.** The repository mount in Pyodide stays writable;
  `sys.dont_write_bytecode` blocks the only write path. Missing scenarios
  count as failures.
- **R8, cancel.** If restoring after a cancel fails, `cancel()` rejects with
  an `internal` error ("The session could not be restored after
  cancelling: ..."); a crash during that restore leaves the client
  `failed`. Callers must catch the rejection and show an ERROR.
- **R9, notices.** Notices have a Dismiss button and are not duplicated.
- **R10, record types.** The bridge mirrors the terminal rules: it reports
  `type_reasons`, up to 20 `invalid_symbols` with their count, and offers
  `declare_type(index, DNA|RNA|PROTEIN)`; an INVALID record is refused with
  "Not possible: ..."; declared types are part of `session_state` and
  `restore`. In the web, INVALID gives an ERROR at every selection,
  AMBIGUOUS gives a NOTE with a Declare control, a protein goes to the
  Protein module, and the overview runs automatically only for valid DNA
  or RNA.
- **R11, units.** Protein lengths are shown in "aa" (the plan said "bp").
- **R12, project file.** The `session` block carries `declared`.
- **R13, project file.** `records[].sha256` is the SHA-256 of the UTF-8 file
  text; a mismatch gives a WARNING that names the file.
- **R14, profile windows.** "of M windows" uses the engine
  `profile_resolution.windows_total`; when the engine thinned a profile, its
  own `profile_resolution.note` is shown as a NOTE. Windows without a value
  (ambiguous bases) are gaps, not zeros; a single resolved window is drawn
  as a marker.
- **R15, RNA overview.** The overview is matched to the record through the
  store function `hasCurrent`, because the engine hashes the DNA-alphabet
  sequence of an RNA record and that hash never equals the record hash.
- **R1, R2.** Ordering of tests only (autosave and cancel specs); no
  interface change.
- **Stored session.** The IndexedDB session carries `version: 1`; another
  version is refused with an ERROR. Opening a project file checks its
  structure and field types first (anything else is refused with an ERROR
  naming the field) and asks before it replaces the open session.
- **R16, CI and documentation honesty.** CI job `web` uses Node 24 (astro,
  `@astrojs/svelte` and `@astrojs/telemetry` declare `engines.node
  >=22.23.4`) and sets `ASTRO_TELEMETRY_DISABLED=1`; an e2e test checks
  that the app contacts no third-party host.
- **R17, record indices in project files.** `session.selected_record` and
  the `declared` keys count records across all files in load order, while
  `records` lists the files. The parser checks only their types (integer
  >= 0 or null; numeric-string keys; DNA, RNA or PROTEIN); the bridge
  rejects an index out of range after loading, shown as an ERROR ("The
  saved session could not be restored: No record with index 5. ...").
- **R18, fatal call reply.** A `fatal` reply to a call (Pyodide itself
  failed) rejects that call with an `internal` error "The engine stopped
  and was restarted: ..." and runs the cancel path (terminate, boot,
  restore from the last state). A failed restart, or a fatal reply to the
  restore, leaves the client `failed`. The error carries the restart; the
  session store shows the ERROR, re-syncs once the engine is back, and
  shows a failed restore as its own ERROR.

## Open points after the final review

These are the minor findings of the task reviews and the final review's
"can wait" items, grouped by their effect on the user: behavior first,
cosmetics and tests last. None of them is fixed yet.

**Resolved later (not open):** the notice `cancel()` stale-snapshot race and
the identical "Dismiss" names (fixed in Task 7; the button now has an
`aria-label` with the notice text); a restored session whose ORF run could
not be paged (Task 10: the ORF view recomputes after a restore).

**Fixed by the final review's fix wave (not open):** the molecular-weight
label, the empty minimum ORF length, the silent autosave stop after a failed
"Clear all data", the "Saved in this browser" label after a failed save,
the unpruned bridge results, the worker-protocol "fatal" comment (see
"Final review" above).

**High priority in plan 2**
- Two tabs share the IndexedDB key `current`: the last tab to save wins and
  the other tab's session is lost on reload.

**Final review, can wait**
- `session.params` keys from untrusted or older project files go straight
  to `find_orfs` as keyword arguments; validate them against its
  signature.
- Display decimation of the profiles picks every n-th window, which can
  hide a narrow spike; use a min/max envelope in plan 2.
- Engine payloads are held in deep `$state`; `$state.raw` would avoid the
  proxies.
- The linear ORF map has one tab stop per ORF; use a roving tabindex.
- Slimmer `page` payloads, and `session_state` should not re-ship every file
  text after each change.
- The selected-ORF bar says "feeds RNA and Protein" while those modules are
  placeholders.
- CSP groundwork: Astro's inline hydration scripts, inline `style` widths,
  and Pyodide needs `'wasm-unsafe-eval'`.

**Behavior the user can meet**
- A drop outside the drop zone navigates away and loses the session; the
  drop zone flickers on dragleave; the drop handler is untested.
- A clear can race an in-flight save.
- A load that finishes after the user re-opened the start page ("Load
  sequence" while the example's overview still runs) closes the start page
  again; the e2e test now waits for the overview first.
- A late Open can replace a newer session (`pendingProject` survives a
  later load); the open-project dialog does not take focus.
- A project file without `sha256` is accepted; project files have no size
  cap; an unversioned stored session is
  refused but not deleted; `schema_version` is checked as a minimum while the
  schema says a constant.
- A file dropped before the saved-session check finishes (drag-drop ignores
  `disabled` before `storageChecked`) is queued ahead of the restore and
  silently discarded by its reset.
- Side effects (recent files, notices) run after a failed restore.
- The version NOTE disappears if the manifest fetch fails; a boot failure
  shows no ERROR notice; the device gate is evaluated once at mount.
- A failed re-sync after a load reports an error after a successful load;
  the record selector is one-way when a selection fails; `selectRecord` and
  `declareType` are not serialized with loads; the type notice is not shown
  again after a re-sync following a cancel; there is a small cancel window
  between `load_text` and the first `session_state`.
- Declaring PROTEIN for a first-loaded AMBIGUOUS record keeps the Overview
  module (the terminal goes to the protein menu); revisit with the Protein
  module in plan 2.
- Overview: a stale run error is still reported as a notice after a record
  switch; the complexity profile total assumes both profiles were thinned
  the same way; created-at parsing handles only `+00:00`.
- ORF: the form is filled once (no refresh after Open project; no retry when
  `genetic_codes` fails); Next page under a narrow filter may not advance; a
  failed reselect leaves a stale bar; a cancel of another run recomputes a
  finished ORF result (possibly redundant); a re-run that fails or is
  cancelled hides its NOTE while the old result stays.
- Client: cancel during boot or restart does nothing and a second concurrent
  cancel resolves early; the worker is not terminated on unmount; the
  manifest fetch does not check `res.ok`; the landing-page request check
  stops at load; the `status` field is publicly mutable.
- Error reporting: an ERROR sentence breaks when the engine message lacks a
  final period; the text of the unspecified error branch in the overview is
  not specified; an empty `str(exc)` has no fallback message;
  `ValueError` is reported as `input` and may mask an engine bug (plan
  mandated); unknown keyword arguments to `run_orfs` and `page` are reported
  as `internal`.

**Engine and bridge internals**
- `select_orf` adds `search_parameters` to the stored raw ORF (the terminal
  does the same); restore is not atomic; result ids restart after a restore; the ORF key `--3:1625-2485`
  has a double minus (plan mandated) and a key collision is hypothetical;
  `_has_header` is loose (it accepts `LOCUS`); `restore` re-calls
  `int(index)` in its warning path.
- Bridge typing and tests: `result: Any` typing in the dispatcher; no tests
  for missing `args` or `id` at the Pyodide boundary.

**Build and identity job**
- `build-engine` failures are opaque (missing Python or Pyodide); an empty
  examples folder passes silently; `synapseVersion` is parsed from the wheel
  name; the build runs twice under Playwright (`pretest:e2e` and
  `webServer`).
- Identity job: a no-op `.replace` in `run.mjs`; a scenario listed but
  missing from the actual run prints a misleading "now identical" note (the
  exit code is right); the self-check does not assert that a leaf changed;
  `after.hash` is unused; `test:identity` has no build step before it and
  prints a raw stack trace when `manifest.json` is missing.

**Accessibility and markup**
- The "skipped by Tab" test checks markup only; the Planner entry has
  `aria-disabled` without a role; the engine-status text is not
  `aria-hidden`; `role=status` wraps the Cancel button; the dot marker has no
  accessible name and the legend does not mention it; the full-width plus
  sign is part of a button name; unwired buttons are enabled.

**Process and documentation**
- The RED run of the e2e tests (Task 5) and of the bridge dispatcher
  (Task 2) was not captured before the code was written.
- CI job `web` has not run on GitHub (`setup-node@v7`, `pip wheel` build
  isolation); see "What has and has not happened" above.
- The summary table of `docs/FEATURE_STATUS.md` still says 659 automated
  tests; the suite has 722 (pre-existing line, not rewritten in task 11).

**Tests and style**
- The smoke check "no pyodide on /" is trivially true today; the
  stale-reply test would pass without the worker guard; the dot test lacks
  `cx`/`cy` assertions; a `.first()` in the load spec weakens the top-bar
  check; the phone e2e uses `waitForTimeout(1500)`; the e2e filename check is
  weak; the corrupt-session e2e test may race the 500 ms autosave; there is
  no ORF cancel e2e test; the `App.cancel` wrapper is untested; one test
  relies on `calls.at(-2)`; `cancelWithNotice` is now dead code.
- Inline hex colors instead of tokens; unused `@testing-library/jest-dom`
  and undeclared `@sveltejs/vite-plugin-svelte`; "(windows a-b)" should read
  "window" for one; arguments are JSON-encoded three times.

## Next: plan 2 of 5

From the plan series: plan 2 is the Sequence tab (virtualized viewer for a
4.6-Mb sequence, ruler, IUPAC motif search), RNA, protein, restriction and
cloning, primer design. Plan 3: mutation and variants, reports and export,
help (CRISPR stays excluded by owner decision). Plan 4: network worker,
literature, the BLAST relay and the BLAST module. Plan 5: public website,
documentation pages, legal pages, film, deployment and release readiness.
Each plan is written when the previous one is done.

Before plan 2: the owner's decision when to push the branch so that CI job `web`
runs on GitHub for the first time.

## How to resume

```bash
git switch web/01-foundation
python -m unittest discover -s tests -t .
python -m unittest discover -s web/engine/tests -t web/engine
cd web && npm ci && npm run check && npm run test:unit
npm run test:e2e        # PW_CHANNEL=msedge locally if Chromium is not installed
npm run test:identity
```

`build:engine` needs Python on the PATH, or `PYTHON` set to an interpreter.
