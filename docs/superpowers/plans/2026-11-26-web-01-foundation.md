# Web plan 1: foundation, app shell, loading, persistence, overview and ORF — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working browser app at `/app` that runs the unchanged Synapse engine in a Web Worker, loads sequences, saves the session, and offers the sequence overview and the ORF module (the approved screen), with identity proven in CI.

**Architecture:** Astro site with a Svelte 5 island at `/app`. The engine is the Synapse wheel inside Pyodide in a module Web Worker; a small Python package `synapse_bridge` (shipped beside the wheel, not part of `core/`) receives messages, calls `core.api` and `core.pipeline`, and returns JSON. The page never runs Python.

**Tech Stack:** Node 22+ (local 26), Astro 7, Svelte 5 (runes), TypeScript, Vite 8, Vitest 5 + jsdom + @testing-library/svelte, Playwright 1.65, Pyodide 314.0.8 (npm, self-hosted), fake-indexeddb (tests), Python ≥ 3.10 (bridge tests with `unittest`).

**Spec:** `docs/superpowers/specs/2026-11-26-web-app-design.md` and `docs/superpowers/specs/2026-11-26-spike-findings.md`.

**Series:** plan 1 of 5. Plan 2: Sequence tab (virtualized 4.6-Mb viewer, ruler, IUPAC motif search), RNA, protein, restriction & cloning, primer. Plan 3: mutation & variants, CRISPR (Limited), reports & export, help. Plan 4: network worker, literature, BLAST relay and BLAST module. Plan 5: public website, documentation pages, legal pages, film, deployment, release readiness. Each is written when the previous one is done.

## Global Constraints

- Licence AGPL-3.0-or-later for all new code; every new source file starts with `SPDX-License-Identifier: AGPL-3.0-or-later`.
- `analyses/` and `core/` are not changed in this plan; they never import UI or web code. Golden master and characterization snapshots stay unchanged.
- CRISPR code (`analyses/crispr.py`, `ui/crispr_menu.py`, CRISPR tests) is not touched.
- All product text, code, comments and docs in English, American spelling.
- No third-party requests from the app at load time: Pyodide, the wheel, fonts and examples are self-hosted under `/app/engine/` and `/app/examples/`. No analytics, no cookies.
- Coordinates: engine data stay 0-based; every number shown on screen is 1-based inclusive.
- Notices: ERROR red, WARNING yellow, NOTE blue, always with the word, never color alone.
- The engine never loads on `/`; only `/app` starts the worker.
- Colors (dark only, CSS variables): `--bg #060b14`, `--panel #0b1422`, `--panel2 #0f1b2d`, `--line #1c2b42`, `--text #e6edf6`, `--muted #a9b8cc`, `--cyan #22d3ee`, `--red #f87171`, `--yellow #fbbf24`, `--blue #60a5fa`, `--green #34d399` (from the approved draft `docs/superpowers/specs/assets/2026-11-26-orf-screen-draft.html`). Text contrast ≥ 4.5:1 against `--bg`/`--panel`.
- Python patch or generator scripts write bytes (no CRLF); check `git diff --stat` before each commit.
- One commit per task with the evidence (test counts) in the message, ending with the Co-Authored-By line used in this repository.
- Existing suite stays green: `python -m unittest discover -s tests -t .` (722 tests).

## Review Focus

1. **Pasted text without a FASTA header, in lower case, with spaces, digits or line numbers** → loaded as one record named `pasted-sequence` exactly as the engine's loader reads it; letters the engine refuses produce a red ERROR with the engine's message, never a crash or a silent cleanup. (Task 7, test `test_load_text_without_header`, e2e `paste-invalid.spec.ts`.)
2. **A multi-record file mixing DNA and protein** → the record switcher shows each record's type; running ORFs on the protein record shows the engine's type error as a red notice and leaves the session usable. (Task 7 and Task 10.)
3. **Closing the tab during or after work and reopening** → records, the chosen record, the selected ORF and module parameters come back; results are recomputed, with the same input SHA-256. (Task 8, e2e `autosave.spec.ts`.)
4. **An ORF across the origin of a circular record** (pUC19: 2,641 → 35) → drawn at both ends of the linear map and as one arc on the circular map; the table shows `2,641–35` and marks it as crossing the origin. (Task 10, unit `coords.test.ts`.)
5. **Cancel during a long analysis** → the worker is terminated and restarted, the session is restored from the last saved state, the module shows "Cancelled", and the next run works. (Task 5 and Task 9, e2e `cancel.spec.ts`.)

---

## File structure

```
web/
  package.json, astro.config.mjs, tsconfig.json, vitest.config.ts, playwright.config.ts
  scripts/build-engine.mjs        builds the wheel, copies Pyodide, bridge and examples into public/
  public/                         (generated engine/ and examples/ are git-ignored)
  src/pages/index.astro           placeholder home (replaced in plan 5)
  src/pages/app.astro             mounts App.svelte with client:only
  src/styles/tokens.css           the color variables and base typography
  src/app/App.svelte              device gate → shell
  src/app/device/gate.ts          isComputer()
  src/app/engine/protocol.ts      message and payload types
  src/app/engine/engine.worker.ts Pyodide boot + bridge calls
  src/app/engine/client.ts        EngineClient (promises, cancel/restart, status)
  src/app/state/session.svelte.ts session store (runes)
  src/app/persistence/db.ts       IndexedDB autosave
  src/app/persistence/projectFile.ts  .synapse.json save/open + schema check
  src/app/format/coords.ts        1-based display, wrap handling
  src/app/format/numbers.ts       formatBp, formatPercent
  src/app/components/             Shell, TopBar, Sidebar, SelectedOrfBar, Notice, MethodLimits,
                                  KpiCard, StartPage, RecordSwitcher, JobStatus
  src/app/modules/overview/       OverviewView.svelte, GcProfile.svelte, Composition.svelte
  src/app/modules/orf/            OrfView.svelte, OrfMapLinear.svelte, OrfMapCircular.svelte,
                                  OrfTable.svelte, orfTable.ts (sort/filter/CSV)
  tests/unit/*.test.ts            Vitest
  tests/e2e/*.spec.ts             Playwright
  engine/synapse_bridge/__init__.py, dispatch.py, session.py, views.py, transport.py
  engine/tests/test_*.py          unittest, native CPython
  engine/identity/run.mjs         characterization scenarios inside Pyodide (Node)
  engine/identity/expected_differences.json
docs/superpowers/specs/project-file.schema.json
```

---

### Task 1: Web toolchain and CI job

**Files:**
- Create: `web/package.json`, `web/astro.config.mjs`, `web/tsconfig.json`, `web/vitest.config.ts`, `web/playwright.config.ts`, `web/scripts/build-engine.mjs`, `web/src/pages/index.astro`, `web/src/pages/app.astro`, `web/src/styles/tokens.css`, `web/src/app/App.svelte`, `web/tests/unit/smoke.test.ts`, `web/tests/e2e/smoke.spec.ts`
- Modify: `.gitignore` (add `web/node_modules/`, `web/dist/`, `web/public/engine/`, `web/public/examples/`, `web/test-results/`, `web/playwright-report/`, `web/.astro/`), `.github/workflows/ci.yml` (new job `web`)

**Interfaces:**
- Produces: npm scripts `build:engine`, `dev`, `build`, `test:unit`, `test:e2e`, `check`; `public/engine/manifest.json` = `{"synapseWheel": "<file>", "synapseVersion": "0.2.0.dev0", "pyodideVersion": "314.0.8", "bridgeFiles": ["synapse_bridge/__init__.py", …]}`; examples at `/app/examples/pUC19.fasta` and `/app/examples/dna.fasta`.

- [ ] **Step 1: Write the failing tests**
  - `smoke.test.ts`: the raw text of `src/styles/tokens.css` (`import css from "../../src/styles/tokens.css?raw"`) contains `--cyan: #22d3ee` and `--bg: #060b14`.
  - `smoke.spec.ts`: `page.goto("/")` has a heading "SYNAPSE"; `page.goto("/app")` renders the element `[data-testid="app-root"]`; on `/` no request URL contains `pyodide` (collect `page.on("request")`).
- [ ] **Step 2: Run** `cd web && npm run test:unit` → FAIL (no config). 
- [ ] **Step 3: Implement** the configs. `astro.config.mjs`: `site: "https://synapse-gen.com"`, `integrations: [svelte()]`, `output: "static"`. `build-engine.mjs`: runs `python -m pip wheel .. --no-deps -w public/engine`, copies `pyodide.mjs, pyodide.asm.mjs, pyodide.asm.wasm, python_stdlib.zip, pyodide-lock.json` from `node_modules/pyodide` to `public/engine/pyodide/`, copies `engine/synapse_bridge/*.py` to `public/engine/synapse_bridge/`, copies `../data/examples/*.fasta` to `public/examples/`, writes `manifest.json`; `prebuild` and `pretest:e2e` run it. `playwright.config.ts`: `webServer: { command: "npm run build && npm run preview", url: "http://localhost:4321" }`, project `chromium`, `channel: process.env.PW_CHANNEL` (locally `msedge`, so no browser download is needed).
- [ ] **Step 4: Run** `npm ci && npm run test:unit && npm run test:e2e` → PASS.
- [ ] **Step 5: CI job `web`** (ubuntu-latest): setup-python 3.12, setup-node 22, `npm ci`, `npx playwright install --with-deps chromium`, `npm run check`, `npm run test:unit`, `npm run test:e2e`. Existing jobs unchanged.
- [ ] **Step 6: Commit** "Add the web toolchain (Astro, Svelte, Vitest, Playwright) and its CI job".

### Task 2: Bridge dispatch and serialization (Python, native tests)

**Files:**
- Create: `web/engine/synapse_bridge/__init__.py`, `web/engine/synapse_bridge/dispatch.py`, `web/engine/synapse_bridge/views.py`, `web/engine/tests/__init__.py`, `web/engine/tests/test_dispatch.py`
- Modify: `.github/workflows/ci.yml` (step in job `web`: `python -m unittest discover -s web/engine/tests -t web/engine`, after `pip install .`)

**Interfaces:**
- Produces:
  - `dispatch.handle(message: dict) -> dict`: input `{"id": int, "fn": str, "args": dict}`; output `{"id": int, "ok": <payload>}` or `{"id": int, "error": {"kind": "input" | "internal", "message": str}}`. `ValueError` (incl. `core.alphabets.SequenceTypeError`), `FileNotFoundError` → `"input"`; anything else → `"internal"` with the exception type and message.
  - `dispatch.register(name: str)` decorator; unknown `fn` → `{"kind": "input", "message": "Unknown bridge function: <fn>"}`.
  - `views.result_view(result: AnalysisResult, result_id: str, data: Any) -> dict` with keys `result_id, module, parameters, warnings, limitations, input_sha256, input_description, synapse_version, python_version, created_at, data`; every value passed through `core.report.to_jsonable`.

- [ ] **Step 1: Write the failing tests** (`test_dispatch.py`):
  - `test_unknown_function`: `handle({"id": 1, "fn": "nope", "args": {}})["error"]["kind"] == "input"`.
  - `test_value_error_is_input`: a registered test function raising `ValueError("bad")` → `{"id": 2, "error": {"kind": "input", "message": "bad"}}`.
  - `test_other_error_is_internal`: `RuntimeError("x")` → kind `"internal"`, message contains `"RuntimeError"`.
  - `test_result_view_is_json`: `json.dumps(result_view(api.sequence_overview("ACGT" * 30), "r1", None))` succeeds, and `view["input_sha256"] == sha256_text("ACGT" * 30)`.
- [ ] **Step 2: Run** `python -m unittest discover -s web/engine/tests -t web/engine -v` → FAIL (import error).
- [ ] **Step 3: Implement** `handle`, `register`, `result_view` as specified.
- [ ] **Step 4: Run** the same command → PASS; also `python -m unittest discover -s tests -t .` → 722 OK.
- [ ] **Step 5: Commit** "Add the engine bridge dispatcher and result views".

### Task 3: Bridge session, loading and the first two modules

**Files:**
- Create: `web/engine/synapse_bridge/session.py`, `web/engine/tests/test_session.py`
- Modify: `web/engine/synapse_bridge/__init__.py` (registers the functions below)

**Interfaces:**
- Consumes: `dispatch.register`, `views.result_view`; `core.api.load_records`, `sequence_overview`, `find_orfs`; `core.pipeline.create_pipeline`, `SynapsePipeline.attach_record`, `store_result`, `set_selected_orf`.
- Produces (registered bridge functions; `args` are keyword arguments):
  - `load_text(filename: str, text: str) -> {"records": [RecordInfo]}`: writes `text` to `/tmp/synapse-uploads/<n>-<basename>` (native: `tempfile`), calls `api.load_records`, replaces each record's `source_path` with `filename`. Text without a `>` header line is wrapped as `>pasted-sequence\n` + text before loading. Appends to the session's records.
  - `RecordInfo = {"index": int, "identifier": str, "description": str, "length": int, "topology": "linear"|"circular", "alphabet": str, "type_evidence": str, "sha256": str, "source_name": str}`.
  - `select_record(index: int) -> RecordInfo`: creates a fresh pipeline for that record (`create_pipeline(seq, header, index, topology)` + `attach_record`), clears the selected ORF.
  - `run_overview(profile_window: int = 100, profile_step: int = 1) -> ResultView` with `data` = the engine data except `gc_profile` and `complexity_profile`, which are replaced by `{"points": [[start_1based, value], …], "total_windows": int, "shown": int}` with at most 2,000 evenly spaced points (display decimation; the engine's statistics and `*_profile_statistics` stay untouched).
  - `run_orfs(**find_orfs_kwargs) -> ResultView` with `data` = engine data, each ORF gaining `"key": f"{strand}{frame}:{start}-{stop}"`; `data["orfs"]` truncated to the first 500 with `"orf_total": int` (more via `page`).
  - `page(result_id: str, field: str, offset: int, limit: int) -> {"items": [...], "total": int}` for `field="orfs"` (limit ≤ 500).
  - `select_orf(key: str | None) -> SelectedOrf | None`, `SelectedOrf = {"key", "rank", "strand", "frame", "start", "stop", "length", "protein_length", "genetic_code", "status"}`; `None` clears.
  - `session_state() -> {"records": [{"filename", "text"}], "selected_record": int|None, "selected_orf_key": str|None, "params": dict}` and `restore(state) -> {"records": [RecordInfo], "selected_record", "selected_orf": SelectedOrf|None}`. `restore` reloads the texts, selects the record, re-runs `find_orfs` with the stored ORF parameters only if an ORF key is stored, and re-selects it; an ORF key not found again → `selected_orf: None` and a warning string in `"warnings"`.

- [ ] **Step 1: Write the failing tests** (`test_session.py`, pUC19 = `data/examples/pUC19.fasta`):
  - `test_load_puc19`: one record, `length == 2686`, `topology == "circular"`, `source_name == "pUC19.fasta"`.
  - `test_load_text_without_header`: `load_text("paste", "acgt acgt\n")` → identifier `pasted-sequence`, length equal to what `api.load_records` gives for the same text with that header (compare directly, no expectation invented).
  - `test_overview_matches_api`: `run_overview()["data"]["gc_content"] == api.sequence_overview(record).data["gc_content"]` and `len(points) <= 2000`.
  - `test_orfs_match_api`: with `genetic_code=11`, the first ORF is `strand "-"`, `start 1625`, `stop 2485`, `length 861`; whole `data` minus the added keys equals `to_jsonable(api.find_orfs(record, genetic_code=11).data)` for the first 500 ORFs.
  - `test_select_orf_feeds_pipeline`: after `select_orf(key)`, `session.pipeline.get_rna_source_dna()[1] == "Selected ORF"`.
  - `test_restore_round_trip`: `restore(session_state())` gives the same record SHA-256 and the same selected ORF key.
  - `test_orf_on_protein_record_is_input_error`: a protein record → `handle` returns kind `"input"`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `session.py` (one module-level `Session` object with `records`, `selected_index`, `pipeline`, `results: dict[str, AnalysisResult]`, `params: dict`).
- [ ] **Step 4: Run** bridge tests → PASS; main suite → 722 OK.
- [ ] **Step 5: Commit** "Bridge session: loading, overview, ORFs, selection and restore".

### Task 4: Identity of the engine in Pyodide (CI)

**Files:**
- Create: `web/engine/identity/run.mjs`, `web/engine/identity/expected_differences.json`
- Modify: `web/package.json` (script `test:identity`), `.github/workflows/ci.yml` (step in job `web`)

**Interfaces:**
- Consumes: `public/engine/` from `build:engine`; `tests/characterization.py` `SECTIONS`, `snapshot_for`; `tests/test_characterization.py` `_first_difference`.
- Produces: exit code 0 only if every scenario is identical except those listed in `expected_differences.json` = `{"blast": ["default_root", "executable_candidate_bins_in_project", "self_test", "user_path_relative"]}`, each with its reason (spike §1). A listed scenario that becomes identical is reported as a NOTE, not a failure.

- [ ] **Step 1:** Write `run.mjs` from the spike: load Pyodide from `node_modules/pyodide`, extract the wheel into site-packages, mount the repository read-only at `/repo` (NODEFS), append `/repo` to `sys.path` after site-packages, assert `"site-packages" in analyses.__file__`, run every section, print one line per section `section: N scenarios, N identical`, list differences, exit 1 on any unlisted difference.
- [ ] **Step 2: Run** `npm run test:identity` → expected output: 632 identical, the 4 listed, exit 0.
- [ ] **Step 3:** Temporarily change one value in a copy of a snapshot in the Pyodide file system (test switch `--self-check`) and confirm the run fails with that scenario named; remove nothing from the repository.
- [ ] **Step 4: Commit** "Run the 636 characterization scenarios inside Pyodide in CI".

### Task 5: Engine worker and client

**Files:**
- Create: `web/src/app/engine/protocol.ts`, `web/src/app/engine/engine.worker.ts`, `web/src/app/engine/client.ts`, `web/tests/unit/client.test.ts`, `web/tests/e2e/engine.spec.ts`, `web/tests/e2e/cancel.spec.ts`

**Interfaces:**
- Consumes: bridge functions of Task 3; `manifest.json` of Task 1.
- Produces:
  - `type EngineStatus = "loading" | "ready" | "busy" | "restarting" | "failed"`.
  - `class EngineClient { constructor(workerFactory: () => Worker); status: EngineStatus; onStatus(cb): () => void; boot(): Promise<{ready_s: number}>; call<T>(fn: string, args?: object): Promise<T>; cancel(): Promise<void>; }`
  - `call` rejects with `EngineError { kind: "input" | "internal" | "cancelled"; message: string }`.
  - `cancel()` terminates the worker, rejects the running call with kind `"cancelled"`, creates a new worker, boots it, calls `restore(lastState)` where `lastState` is set by the session store (Task 8) via `client.setRestoreState(state)`.
  - Calls are serialized (one at a time, FIFO); `status` is `"busy"` while one runs.
- Worker: loads `/app/engine/pyodide/pyodide.mjs` with `/* @vite-ignore */` dynamic import, `indexURL` `/app/engine/pyodide/`, writes the wheel's contents into site-packages and the bridge files into `/bridge/synapse_bridge/`, `sys.path.insert(0, "/bridge")`, then answers `{id, fn, args}` with `synapse_bridge.dispatch.handle` (arguments passed as JSON strings, results returned as JSON strings, parsed in the client).

- [ ] **Step 1: Write the failing tests**
  - `client.test.ts` (fake Worker class): calls are FIFO; a `{"error": {"kind": "input"}}` reply rejects with `EngineError` kind `input`; `cancel()` during a call rejects it with kind `cancelled`, constructs a second worker and sends `restore` with the stored state before any queued call.
  - `engine.spec.ts`: on `/app`, status reaches `ready` within 30 s; `window.__engine.call("load_text", {filename: "pUC19.fasta", text})` then `run_orfs({genetic_code: 11})` gives first ORF `length 861` (expose `window.__engine` only when `import.meta.env.DEV` or `?test=1`).
  - `cancel.spec.ts`: start `run_overview` on a 2-Mb random sequence (seeded generator in the test), cancel after 300 ms → rejected with `cancelled`, status returns to `ready`, the loaded records are back (`session_state().records.length` unchanged), a following `run_orfs` succeeds.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** as specified.
- [ ] **Step 4: Run** unit and e2e → PASS.
- [ ] **Step 5: Commit** "Engine worker and client with cancel and restore".

### Task 6: Device gate and app shell

**Files:**
- Create: `web/src/app/device/gate.ts`, `web/src/app/components/Shell.svelte`, `TopBar.svelte`, `Sidebar.svelte`, `JobStatus.svelte`, `Notice.svelte`, `web/tests/unit/gate.test.ts`, `web/tests/unit/sidebar.test.ts`, `web/tests/e2e/shell.spec.ts`
- Modify: `web/src/app/App.svelte`

**Interfaces:**
- Produces:
  - `isComputer(env: {width: number; height: number; anyFinePointer: boolean}): boolean` = `Math.min(width, height) >= 700 && anyFinePointer` (`anyFinePointer` from `matchMedia("(any-pointer: fine)")`).
  - The phone page text, exactly: heading "Synapse is designed for use on a computer", body "The analysis workbench needs a larger screen and a mouse or trackpad. You can read about Synapse, its methods and its validation on this device.", link "Back to synapse-gen.com" → `/`. The engine is not booted on this page.
  - Sidebar groups and entries, exactly: SEQUENCE ANALYSIS (Sequence overview, ORFs, RNA, Protein) · DESIGN & COMPARISON (Restriction & cloning, Primer design, Mutation & variants, CRISPR + badge "Limited") · SEARCH (BLAST (NCBI), Literature, AI Experiment Planner + badge "Coming soon", disabled, `aria-disabled="true"`, not focusable as a link) · SESSION (Reports & export, Help). Modules not built yet show a view "Available in a coming version of the web app" (removed by later plans).
  - `Notice.svelte` props `{level: "error" | "warning" | "note"; text: string}`, renders the word ERROR/WARNING/NOTE before the text, `role="alert"` for error.
  - Top bar: logo text, record switcher slot, "Load sequence", "Saved in this browser", `JobStatus` ("Engine loading…" with a progress bar / "Engine ready" / "Working…" + Cancel), "Save project".
- [ ] **Step 1: Write the failing tests**: `gate.test.ts` (375×812 touch → false; 1366×768 fine → true; 1024×768 fine → true; 800×600 no fine pointer → false); `sidebar.test.ts` (Planner entry has `aria-disabled="true"` and text "Coming soon"; CRISPR has "Limited"); `shell.spec.ts` (viewport 375×812 with `hasTouch` → phone text and no request to `pyodide`; desktop → sidebar visible, keyboard Tab reaches "Load sequence"; an `@axe-core/playwright` scan of `/app` reports no `serious` or `critical` violation — this dev dependency is added here and the scan is repeated in every later e2e module test).
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "App shell, sidebar and device gate".

### Task 7: Start page, loading and record switcher

**Files:**
- Create: `web/src/app/components/StartPage.svelte`, `RecordSwitcher.svelte`, `web/src/app/state/session.svelte.ts`, `web/tests/unit/session.test.ts`, `web/tests/e2e/load.spec.ts`, `web/tests/e2e/paste-invalid.spec.ts`

**Interfaces:**
- Consumes: `EngineClient`, bridge `load_text`, `select_record`.
- Produces: `session` store (Svelte runes) with `records: RecordInfo[]`, `selected: RecordInfo | null`, `selectedOrf: SelectedOrf | null`, `results: Record<string, ResultView>`, `notices: {level, text}[]`, methods `loadFiles(files: File[])`, `loadText(name: string, text: string)`, `selectRecord(index: number)`, `selectOrf(key: string | null)`, `run(module: "overview" | "orfs", params)`.
- Start page: drop zone (`.fasta .fa .fna .gb .gbk .txt`), file picker (multiple), paste box with "Load pasted sequence", buttons "pUC19 plasmid (example)" and "Test gene with variants (example)", list of recent projects (Task 8), privacy line exactly "Your sequences stay in this browser. Nothing is uploaded unless you start a BLAST or literature search."
- After the first load the app selects record 1 and opens Sequence overview (as the terminal does).
- Record switcher shows `identifier · length bp · topology · alphabet` for each record.
- [ ] **Step 1: Write the failing tests**: `session.test.ts` with a fake client (loading two files appends records; an `input` error becomes an error notice with the engine's message); `load.spec.ts` (click the pUC19 example → top bar shows `2,686 bp` and `circular`; drop `dna.fasta` via `setInputFiles` → 14 records in the switcher); `paste-invalid.spec.ts` (paste `ACGT123!` → red notice beginning "ERROR", text from the engine; session still usable).
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Start page, sequence loading and record switcher".

### Task 8: Autosave and project files

**Files:**
- Create: `web/src/app/persistence/db.ts`, `web/src/app/persistence/projectFile.ts`, `docs/superpowers/specs/project-file.schema.json`, `web/tests/unit/projectFile.test.ts`, `web/tests/unit/db.test.ts`, `web/tests/e2e/autosave.spec.ts`

**Interfaces:**
- Consumes: bridge `session_state`, `restore`; `EngineClient.setRestoreState`.
- Produces:
  - `db.saveSession(state: SessionState): Promise<void>`, `db.loadSession(): Promise<SessionState | null>`, `db.clearAll(): Promise<void>`; database `synapse`, store `session`, key `"current"`; `db.recentProjects()` returns the last 5 opened project names.
  - Autosave: after every successful load, selection, or run (debounced 500 ms); the state is also passed to `client.setRestoreState`.
  - Project file `buildProjectFile(state, meta): ProjectFile` and `parseProjectFile(text: string): {state: SessionState; notices: Notice[]}`. Format: `{"format": "synapse-project", "schema_version": 1, "synapse_version": string, "saved_at": ISO string, "records": [{"filename", "text", "sha256"}], "session": {"selected_record", "selected_orf_key", "params"}, "results": [{"module", "parameters", "input_sha256", "synapse_version"}]}`. Results carry metadata only; data are recomputed on open (builder's call recorded in the design's §9 sense: reproducible from inputs and parameters).
  - `parseProjectFile` refuses `format` ≠ `synapse-project` and `schema_version` > 1 with an ERROR "This project file was written by a newer version of Synapse (schema N). Update Synapse to open it."; a record whose recomputed SHA-256 differs from the stored one gives a WARNING naming the record; another `synapse_version` gives a NOTE.
  - File name on save: `<first record identifier>.synapse.json`. "Clear all data" asks for confirmation, then `db.clearAll()` and reloads.
- [ ] **Step 1: Write the failing tests**: round trip build→parse; newer schema refused with the exact message; tampered text → warning; `db.test.ts` with `fake-indexeddb`; `autosave.spec.ts` (load pUC19, select the 861-bp ORF, reload the page → same record and ORF bar shows `1,626–2,486`).
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS. Validate `project-file.schema.json` against the built file in `projectFile.test.ts` (a small structural check, no new dependency).
- [ ] **Step 5: Commit** "Autosave in the browser and project files".

### Task 9: Result frame and Sequence overview module

**Files:**
- Create: `web/src/app/components/MethodLimits.svelte`, `KpiCard.svelte`, `web/src/app/format/numbers.ts`, `web/src/app/modules/overview/OverviewView.svelte`, `GcProfile.svelte`, `Composition.svelte`, `web/tests/unit/numbers.test.ts`, `web/tests/e2e/overview.spec.ts`

**Interfaces:**
- Consumes: `session.run("overview")`, `ResultView`.
- Produces:
  - `formatBp(n: number): string` → `"2,686 bp"`; `formatPercent(x: number, digits = 2): string` → `"50.63 %"`; `formatInt(n)` → `"4,641,652"` (en-US grouping).
  - `MethodLimits` props `{view: ResultView}`: parameters as a table, warnings (yellow notices), limitations (list), input SHA-256 (first 16 hex + copy button), Synapse and Python versions, created time; open by default beside results.
  - Overview KPI cards: Length, GC content, Topology, Molecular weight, CpG islands (count); composition bars A/C/G/T with percentages; GC profile and complexity profile as SVG line charts from `points`, with a note "Profile shown at N of M windows" when decimated; homopolymers and ambiguous bases tables.
  - While a run is in progress the module shows `JobStatus` with Cancel; after cancel: NOTE "Cancelled. Run the analysis again when you are ready." and a "Run again" button.
- [ ] **Step 1: Write the failing tests**: numbers (2686 → "2,686 bp"; 50.63291139 → "50.63 %"); `overview.spec.ts` (pUC19 → cards show "2,686 bp", "50.63 %", "circular"; Method & limits lists `profile_window 100`; the SHA-256 prefix equals the one the bridge reports).
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Sequence overview module with Method & limits".

### Task 10: ORF module (approved screen)

**Files:**
- Create: `web/src/app/format/coords.ts`, `web/src/app/modules/orf/OrfView.svelte`, `OrfMapLinear.svelte`, `OrfMapCircular.svelte`, `OrfTable.svelte`, `orfTable.ts`, `web/src/app/components/SelectedOrfBar.svelte`, `web/tests/unit/coords.test.ts`, `web/tests/unit/orfTable.test.ts`, `web/tests/e2e/orf.spec.ts`

**Interfaces:**
- Consumes: `session.run("orfs", params)`, bridge `page`, `session.selectOrf`.
- Produces:
  - `displayRange(start0: number, stop0: number, length: number): {start: number; end: number; wraps: boolean}`: `start = start0 + 1`; if `stop0 >= length` then `end = stop0 - length + 1`, `wraps = true`; else `end = stop0 + 1`.
  - `sortOrfs(orfs, key: "rank" | "length" | "start" | "frame", dir: "asc" | "desc")`, `filterOrfs(orfs, {text?: string; strand?: "+" | "-"; frame?: number; minLength?: number; status?: "Complete" | "Partial"})` (status matches by prefix of the engine's `status` string), `orfsToCsv(orfs, sequenceLength): string` with header exactly `rank,strand,frame,start,end,crosses_origin,length_bp,length_aa,start_codon,stop_codon,genetic_code,status` and 1-based coordinates.
  - Search settings form (engine defaults shown): genetic code (1–33, the 27 NCBI tables by number and name from the engine), start-codon policy, minimum length (nt, stop included), nested, include partial, ranking.
  - KPI cards exactly as the approved draft: ORFs found, Longest ORF (bp), Genetic code, GC content (from the overview result if present, else computed by running the overview), Topology.
  - Linear map: six lanes `+1 +2 +3 −1 −2 −3`, ruler with 1-based ticks, ORFs crossing the origin drawn as two segments, selected ORF highlighted, click selects; keyboard: each ORF is a focusable element with an `aria-label` "ORF <rank>, <strand><frame>, <start>–<end>, <bp> bp".
  - Circular map (circular records only): one arc per ORF on strand rings, origin marked, ticks every 500 bp.
  - Table: as the draft, "Select" per row, sorting, filtering, CSV export, paging through bridge `page` beyond 500.
  - `SelectedOrfBar`: "Selected ORF: ORF <rank> · <strand> strand · <start>–<end> · <bp> bp · <aa> aa · genetic code <n>", "feeds RNA and Protein", Clear.
- [ ] **Step 1: Write the failing tests**: `coords.test.ts` (`displayRange(1625, 2485, 2686)` → `{start: 1626, end: 2486, wraps: false}`; `displayRange(2640, 2720, 2686)` → `{start: 2641, end: 35, wraps: true}`); `orfTable.test.ts` (CSV header exact; filter `status: "Partial"` keeps `"Partial - Missing Stop"`); `orf.spec.ts` = the guide's tutorial step 2: load pUC19, open ORFs, set genetic code 11, run → "ORFs found 17", "Longest ORF 861 bp", first row `−3 1,626 2,486 861 286 ATG/TAA Complete`; the row `2,641–35` is marked as crossing the origin; Select row 1 → the bar shows `1,626–2,486 · 861 bp · 286 aa · genetic code 11`; export CSV → downloaded file's second line starts `1,-,-3,1626,2486,false,861,286,ATG,TAA,11,`.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "ORF module: six-frame and circular maps, table, selection, CSV".

### Task 11: Documentation and plan-1 report

**Files:**
- Modify: `docs/ARCHITECTURE.md` (new section "Web layer": layers, bridge, worker, identity job), `docs/FEATURE_STATUS.md` (web app rows for overview and ORF: implemented, tested), `docs/CHANGES.md` (Phase 11, plan 1), `README.md` (one paragraph "Web version (in development)" with `cd web && npm ci && npm run dev`)
- Create: `docs/PHASE11_CONTINUATION.md` (HEAD, finished tasks, test results, next plan)

- [ ] **Step 1:** Write the sections; numbers only from this plan's test runs.
- [ ] **Step 2: Run** `python -m unittest discover -s tests -t .` (documentation tests included) → OK; `cd web && npm run check && npm run test:unit && npm run test:e2e && npm run test:identity` → all pass.
- [ ] **Step 3: Commit** "Document the web layer and the state after web plan 1".
