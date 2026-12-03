# Web plan 4: network worker, literature search, BLAST relay and BLAST module — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The browser app searches the literature (PubMed, Europe PMC, OpenAlex, Crossref) and runs NCBI BLAST searches through a small relay, with the engine's unchanged scientific code, the terminal's consent rules, and results proven identical to the native engine for recorded responses.

**Architecture:** Python's sockets do not exist in Pyodide, so a web-only transport (`net_transport.py`) replaces `urlopen` with a synchronous `XMLHttpRequest` (allowed in workers) at the HTTP layer; the scientific code stays unchanged (design §6.4, spike §4). Literature runs in a **second Pyodide worker** (the network worker), because one search can take minutes and a synchronous request blocks its worker. BLAST's Python calls are short (submit, one status request, collect) and run in the analysis worker, so the result lands in the session's pipeline like the terminal's `store_blast_run`; **all waiting happens in JavaScript** (one status request per minute per RID), never in Python's busy-waiting `time.sleep`. Every BLAST request goes to a relay (Cloudflare Worker in `web/relay/`), which forwards only to `Blast.cgi`, adds Synapse's tool name and project e-mail, and enforces NCBI's limits for all users together.

**Tech Stack:** as plan 3 (Astro 7, Svelte 5 runes, TypeScript, Vitest, Playwright in Edge, Pyodide 314.0.8, Python ≥ 3.10 `unittest`); the relay is TypeScript on standard Web APIs (`Request`/`Response`/`fetch`), runnable in Node 24 for development and tests and on Cloudflare Workers in production. No new runtime dependency; `wrangler` is used only by the owner's deploy step, through `npx`.

**Spec:** `docs/superpowers/specs/2026-11-26-web-app-design.md` (§2 anti-goals, §6.3 BLAST and literature rows, §6.4, §6.6, §7.4 BLAST and literature, §8.5, §9, §10, §11) and `docs/superpowers/specs/2026-11-26-spike-findings.md` §4 and §6. State after plan 3: `docs/PHASE11_CONTINUATION.md`. Reference behavior: `ui/blast_menu.py` (`blast_menu`, menu at ~572), `ui/literature_menu.py` (`_interactive_menu`), `synapse_gen/app.py` (`store_blast_run`, choices 9 and 10), `analyses/_blast/ncbi.py` (`NCBIBlastClient`), `analyses/_literature/http.py`, `core/api.py` (`blast_search`, `blast_resume`, `literature_search`), `docs/USER_GUIDE.md` §6 (9), (10).

**Series:** plan 4 of 5. Plan 5: public website, documentation pages, legal pages, film, deployment (site and relay, after the owner's accounts), release 0.3.0.

## Global Constraints

- Everything in plan 3's Global Constraints still holds (licence header `SPDX-License-Identifier: AGPL-3.0-or-later` on every new source file; English, American spelling; engine data in its own per-field base, screen 1-based inclusive with en-US grouping; notices with the words ERROR / WARNING / NOTE; dark color tokens, contrast ≥ 4.5:1; LF line endings, checked with `git ls-files --eol` for new files; one commit per task with test counts and the `Co-Authored-By` line; the bridge never imports `ui/`; TypeScript never computes a scientific value; fixed numbers in new views through `pyFixed`).
- Plan 2 and 3 rulings stay in force (R6 cancel/restore, R16 currency, R17 run on click; plan 3 R0–R12).
- **Nothing leaves the computer without consent.** The query sequence goes to NCBI (through the relay) and the query text to the selected literature providers only after the user confirms, with the terminal's words: BLAST — "The query sequence will be sent to NCBI (blast.ncbi.nlm.nih.gov) and processed on NCBI servers. Do not submit confidential or unpublished sequences unless this is acceptable." and the button "Send this query to NCBI"; resume — "Contact NCBI for request <RID>?" (only the RID is sent); literature — "The query will be sent to <the selected providers, joined with commas and 'and'>." Without consent no request leaves the page (a test watches every request).
- **Never live services in tests or CI.** Literature and BLAST tests use recorded responses served by local stand-ins; the relay is tested against a local NCBI stand-in. Recording live responses once, by a script, with a neutral public query, is allowed (owner policy 2026-11-12); the recordings are committed with the date and query in a README beside them.
- **The relay forwards only to `https://blast.ncbi.nlm.nih.gov/Blast.cgi`**, accepts CORS only from `https://synapse-gen.com` and `http://localhost:<port>` / `http://127.0.0.1:<port>`, adds `TOOL` (`synapse`) and `EMAIL` (from its configuration; empty until the owner supplies the project address — never a private address), enforces one submission per 10 s overall, one status request per minute per RID, a payload limit, and a per-IP limit, and stores or logs no sequence and no request body.
- **Owner-only steps are not done by this plan:** creating the Cloudflare account, choosing the project e-mail, deploying the relay. The plan ships the relay code, its configuration file, a deploy guide, and an app setting that points to the relay; without a configured relay URL the BLAST module says so instead of sending anything.
- `analyses/`, `core/` change only by the thin `core.api` wrappers named here (`export_blast`, `export_literature`) and by moves the inventories require (design §6.3a); golden master and characterization snapshots stay byte-identical. CRISPR code untouched; AI Experiment Planner stays Coming soon. Local BLAST+ and the database manager are not offered in the browser (design §2 non-goals): their terminal entries are listed as "In the terminal version".
- Every implementer runs before committing: Python suite, bridge tests, `ruff check .`, `scripts/ci/pyright_gate.py`, `cd web && npm run check && npm run test:unit`, the relay tests (Task 4), Playwright in Edge (`PW_CHANNEL=msedge`, `PYTHON` = absolute venv path; genome spec may be excluded outside Task 10), `npm run test:identity`.

## Review Focus

1. **NCBI is slow or busy** (a search WAITING for 50+ minutes, the relay answering 429 with `Retry-After`, a status request failing transiently, an expired RID reporting UNKNOWN) → the app keeps waiting at one status request per minute, shows the RID, elapsed time and "NCBI searches are busy; trying again in N minutes", never resubmits by itself, and says plainly when NCBI ended or expired the search. (Tasks 4, 7, 8.)
2. **The page is reloaded or the analysis worker restarted while a BLAST search runs** → the RID survives in the session (autosave and project file), the wait resumes after reload, and the search can always be collected later by its RID. (Task 7.)
3. **A literature provider fails, times out or is slow** (Europe PMC took 32 s per page in the spike) → the other providers' results still arrive with a per-provider status line; the analyses stay usable meanwhile; Cancel stops only the search. (Tasks 2, 5, 6.)
4. **Consent** (dialog dismissed, provider list changed after confirming, a resumed RID) → nothing is sent without the matching confirmation; only the RID is sent on resume. (Tasks 6, 8.)
5. **The relay is misused** (another origin, another target URL, a huge payload, rapid submissions from one IP, a request body to be logged) → refused with a clear HTTP status; nothing forwarded; nothing logged. (Task 4.)

---

## File structure

```
web/engine/synapse_bridge/
  net_transport.py        install_transport(open_request, endpoints): urlopen replacement over XHR (Pyodide) or a fake (tests)
  modules_literature.py   literature_context (analysis worker); literature_search, literature views/export (network worker)
  modules_blast.py        blast_options, blast_submit, blast_status, blast_collect, views, export, self-test (analysis worker)
web/engine/tests/test_net_transport.py, test_literature_module.py, test_blast_module.py
web/src/app/engine/network.worker.ts, web/src/app/engine/networkClient.ts   (second worker; same protocol as client.ts)
web/src/app/state/literature.svelte.ts, web/src/app/state/blast.svelte.ts    (BLAST job loop lives here)
web/src/app/modules/literature/  LiteratureView.svelte + views
web/src/app/modules/blast/       BlastView.svelte + views, ConsentDialog.svelte
web/relay/  src/handler.ts (fetch handler), src/gate.ts (limits; Durable Object class + in-memory twin), src/worker.ts (Cloudflare entry),
            dev-server.mjs (Node), test/*.test.ts, test/ncbi-standin.mjs, wrangler.toml, README.md (owner deploy guide)
web/tests/fixtures/network/  recorded literature and BLAST responses + README (date, query, how recorded)
web/tests/e2e/literature.spec.ts, blast.spec.ts, net-standins.ts
docs/superpowers/plans/2026-12-03-web-04-inventory.md   (Tasks 5, 7)
```

---

### Task 1: Network transport for Pyodide

**Files:**
- Create: `web/engine/synapse_bridge/net_transport.py`, `web/engine/tests/test_net_transport.py`

**Interfaces:**
- Produces: `install_transport(open_request: Callable[[str, str, dict[str, str], bytes | None, float], tuple[int, dict[str, str], bytes]], endpoints: dict[str, str]) -> None` and `uninstall_transport() -> None`. While installed, `urllib.request.urlopen` and the name `urlopen` imported by `analyses._blast.ncbi` resolve to a replacement that: takes a `Request` or URL string plus `timeout`; rewrites the URL's scheme+host+path by `endpoints` (key = original origin+path such as `"https://blast.ncbi.nlm.nih.gov/Blast.cgi"`, value = replacement URL; unlisted URLs pass unchanged); drops the `User-Agent` header (browsers forbid it); calls `open_request(method, url, headers, body, timeout)`; returns a context-manager response with `read()`, `headers.get_content_charset()`, `headers.get(name)`, `status`; for status ≥ 400 raises `urllib.error.HTTPError(url, code, reason, headers, fp)` whose `headers` carry `Retry-After` and whose `read()` returns the body; a transport failure raises `urllib.error.URLError`, a timeout `TimeoutError`.
- `pyodide_open_request(method, url, headers, body, timeout)`: the default `open_request` in Pyodide, a synchronous `js.XMLHttpRequest` (`responseType` unset, text read as bytes via `overrideMimeType("text/plain; charset=x-user-defined")`), `timeout` in ms.
- [ ] **Step 1: Write the failing tests** (`test_net_transport.py`, natively, with a fake `open_request` that records calls): `analyses._literature.http._request_text` through the transport returns the fake body and sent no `User-Agent`; a 429 with `Retry-After: 2` is retried by the engine's own loop (count the calls; patch `time.sleep` to record waits = [2.0]); `NCBIBlastClient(min_request_interval=0).submit(...)` POSTs to the rewritten relay URL with the engine's form body unchanged (compare with `urlencode` of the engine's payload); an HTTP 503 on `status()` raises `BlastAnalysisError` whose `__cause__` is an `HTTPError` (so `_is_transient_ncbi_error` sees it); `uninstall_transport` restores the originals.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS; Python suite unchanged.
- [ ] **Step 5: Commit** "Network transport: urlopen over XMLHttpRequest at the HTTP layer".

### Task 2: The network worker and its client

**Files:**
- Create: `web/src/app/engine/network.worker.ts`, `web/src/app/engine/networkClient.ts`, `web/tests/unit/networkClient.test.ts`
- Modify: `web/src/app/engine/protocol.ts` (shared message types if needed), `web/src/app/state/session.svelte.ts` (lazy `network` client), `web/src/app/components/TopBar.svelte` only if a status line is added

**Interfaces:**
- Consumes: Task 1's `install_transport`; plan 1's worker boot (Pyodide + wheel from `/app/engine/`), `dispatch.handle_text`.
- Produces: `NetworkClient` with the same `call(fn, args)` / `cancel()` contract as `EngineClient` (cancel = terminate and start a fresh worker; the network worker holds no session to restore beyond its own results, which a cancel drops), started lazily on the first network call; the worker installs the transport with `pyodide_open_request` and the endpoints map from `networkEndpoints()` (below). The analysis worker installs the same transport (for BLAST) at boot.
- `networkEndpoints(): Record<string, string>` in `web/src/app/engine/endpoints.ts`: from build-time `PUBLIC_BLAST_RELAY_URL` (maps `https://blast.ncbi.nlm.nih.gov/Blast.cgi` to it; absent → no BLAST mapping and `blastAvailable() === false`) and, only in test builds, `PUBLIC_SYNAPSE_TEST_ENDPOINTS` (JSON map used by e2e stand-ins). A request to NCBI's own URL is never sent directly from the page: with no relay configured the BLAST bridge refuses (Task 7).
- [ ] **Step 1: Write the failing tests**: unit — lazy start (no worker until the first call), cancel restarts and rejects the pending call with the cancel kind, endpoints parsing (absent, relay only, test map); e2e smoke inside Task 6.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "A second worker for network work, with the same protocol".

### Task 3: Recorded responses and local stand-ins

**Files:**
- Create: `web/tests/fixtures/network/` (literature responses per provider for one neutral query; NCBI BLAST responses: submit with RID, SearchInfo WAITING, SearchInfo READY, XML), `web/tests/fixtures/network/README.md`, `web/tests/fixtures/network/record.py` (one-off recorder), `web/tests/e2e/net-standins.ts` (Node HTTP stand-ins serving the recordings; NCBI stand-in counts calls), `web/engine/tests/recorded_open_request.py` (native fake `open_request` serving the same files)

**Interfaces:**
- Produces: the recordings and `serve_recorded(name) -> open_request` (Python) / `startStandins(): Promise<{literatureBase, ncbiBase, close}>` (TypeScript), shared by Tasks 4–9. If `tests/` already holds recorded provider payloads, reuse them instead of recording; the README states the source. BLAST XML: a real recorded NCBI answer if one can be obtained within the recording run (NCBI queues can take an hour; spike §4), else the engine self-test's sample BLAST XML (as the spike did), stated in the README.
- [ ] **Step 1:** record (or collect) and write the README (date, query, providers, how to re-record).
- [ ] **Step 2:** a test that every recording parses with the engine (literature normalizers; `parse_blast_xml`).
- [ ] **Step 3: Commit** "Recorded literature and BLAST responses with local stand-ins".

### Task 4: The BLAST relay

**Files:**
- Create: `web/relay/src/handler.ts`, `web/relay/src/gate.ts`, `web/relay/src/worker.ts`, `web/relay/dev-server.mjs`, `web/relay/test/relay.test.ts`, `web/relay/wrangler.toml`, `web/relay/README.md`
- Modify: `web/package.json` (`test:relay`, `relay:dev`), `.github/workflows/ci.yml` (run `test:relay` in job `web`), `web/vitest.config.*` only if the relay tests need their own include

**Interfaces:**
- `handle(request: Request, env: {NCBI_URL: string; TOOL: string; EMAIL: string; ALLOWED_ORIGINS: string}, gate: Gate, now: () => number, fetchImpl: typeof fetch): Promise<Response>`.
- Rules (each a test): origin not allowed → 403 without forwarding; preflight `OPTIONS` answered with CORS headers for allowed origins; path other than `/Blast.cgi` or method other than GET/POST → 404/405; `CMD` other than `Put`/`Get` → 400; body > 100 kB → 413; `TOOL` set to `env.TOOL`, `EMAIL` set to `env.EMAIL` when non-empty (both override client values); `Put` → `gate.submission()`: 429 with `Retry-After: <seconds>` when the last submission overall was < 10 s ago; `Get` with `FORMAT_OBJECT=SearchInfo` → `gate.status(rid)`: a terminal status (READY, FAILED, UNKNOWN) seen for this RID within the last hour is answered from the cache without contacting NCBI, otherwise 429 when the last status request for this RID was < 60 s ago; per-IP: more than 30 requests per minute → 429; NCBI's response status and body are passed through; no request or response body is written to any log (assert the handler's logger received no body text).
- `Gate` interface with two implementations: `MemoryGate` (Node dev server, tests) and `NcbiGateObject` (Cloudflare Durable Object, one global instance, same logic, state in its storage). `worker.ts` wires `env` and the Durable Object; `wrangler.toml` declares the Durable Object binding and the variables (no secrets in the file; `EMAIL` set as a secret at deploy). `README.md`: the owner's deploy steps (create account, `npx wrangler login`, `npx wrangler secret put EMAIL`, `npx wrangler deploy`, put the URL into `PUBLIC_BLAST_RELAY_URL`), free-plan limits as documented by Cloudflare at deploy time, and what the relay stores (rate-limit timestamps and terminal statuses by RID only).
- `dev-server.mjs`: Node server on a port from argv, `MemoryGate`, `NCBI_URL` from argv (the stand-in in tests).
- [ ] **Step 1: Write the failing tests** (`relay.test.ts`, Vitest in Node, `fetchImpl` = recording fake, `now` = controllable clock): one test per rule above.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS; CI job `web` runs them.
- [ ] **Step 5: Commit** "BLAST relay: forward only to Blast.cgi, NCBI limits for all users, no logging".

### Task 5: Literature — inventory, export wrapper and bridge

**Files:**
- Create: inventory section "Literature" in `docs/superpowers/plans/2026-12-03-web-04-inventory.md`, `web/engine/synapse_bridge/modules_literature.py`, `web/engine/tests/test_literature_module.py`
- Modify: `core/api.py` (`export_literature`), `tests/test_api_network.py` (new); only per inventory: `analyses/_literature/*`, `ui/literature_menu.py`, rendered-menu tests

**Interfaces:**
- Inventory: every value `ui/literature_menu.py` shows (results list, article detail, data sources and limitations, per-source status, warnings and errors, export formats) with its source.
- `core.api.export_literature(run, fmt: "json" | "csv" | "txt" | "ris" | "bib") -> str`: the exact text `analyses._literature.export.export_results` writes for that suffix (thin: write to a temporary file with that suffix and read it back as UTF-8; unknown format → `ValueError` with the engine's message).
- Bridge, analysis worker: `literature_context() -> dict` = `build_sequence_literature_context(pipeline.context.header, selected ORF dict or None)` (as `synapse_gen/app.py` choice 10).
- Bridge, network worker: `literature_search(query: str, sources: list[str], max_results: int = 30, date_from: str | None = None, date_to: str | None = None, open_access_only: bool = False, sort: str = "relevance", context: dict | None = None, consent: bool = False) -> ResultView` → `api.literature_search(..., send_to_providers=consent)` with the terminal's defaults (sources PubMed, Europe PMC, OpenAlex; 30 per source); without `consent` → input error (the engine's own refusal text); articles paged; `literature_article(result_id, index) -> dict` (detail); `literature_export(result_id, fmt) -> {"filename": "synapse_literature_<YYYYMMDD_HHMMSS>.<ext>", "text_result_id", "text": {"total","first"}}` (windowed like plan 3's report).
- [ ] **Step 1: Write the failing tests**: with Task 3's recorded `open_request` installed natively, `literature_search` data equals `to_jsonable(api.literature_search(...).data)` run natively over the same recordings (volatile fields: run id and timestamps removed); one provider answering 503 three times → its status line says so and the others' articles are present; `export_literature` equals `export_results` file text for all five formats; consent missing → input error.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Literature: export wrapper, inventory and bridge in the network worker".

### Task 6: Literature views

**Files:**
- Create: `web/src/app/state/literature.svelte.ts`, `web/src/app/modules/literature/LiteratureView.svelte`, `LiteratureForm.svelte`, `ArticleList.svelte`, `ArticleDetail.svelte`, `SourcesInfo.svelte`, `web/tests/unit/literatureView.test.ts`, `web/tests/e2e/literature.spec.ts`
- Modify: `App.svelte` (route `"literature"`), `web/tests/e2e/privacy.spec.ts`

**Interfaces:**
- Tabs named as the terminal's entries (inventory); the form pre-filled with the suggestion from `literature_context()` (shown, never sent without confirmation); provider checkboxes with the terminal's defaults; the consent line with the selected providers ("The query will be sent to PubMed, Europe PMC and OpenAlex."), confirmed by a "Search" button inside the dialog; a running search shows per-provider progress where the engine reports it (else indeterminate) and Cancel (restarts only the network worker); results: merged ranked list (relevance score as the engine gives it, with the guide's caution "Rankings are a starting point for reading, not a judgement of quality."), per-source status, article detail, exports (JSON, CSV, text, RIS, BibTeX) via `downloadText` parts.
- [ ] **Step 1: Write the failing tests**: unit — consent text for 1, 2, 3, 4 providers; no `literature_search` call before the dialog's confirmation; e2e (stand-ins, test build) — search with recorded responses shows the engine's first three titles in order (expectations from the native run over the same recordings), a failing provider's status line, export RIS equals the native `export_literature` text; privacy — no request to any origin before confirmation; an analysis (overview) runs while a slow stand-in delays the search; axe.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Literature views: query, consent, ranked results, exports".

### Task 7: BLAST — inventory, wrappers, bridge and the job loop

**Files:**
- Create: inventory section "BLAST", `web/engine/synapse_bridge/modules_blast.py`, `web/engine/tests/test_blast_module.py`, `web/src/app/state/blast.svelte.ts`, `web/tests/unit/blastJob.test.ts`
- Modify: `core/api.py` (`export_blast`), `tests/test_api_network.py`, `web/engine/synapse_bridge/session.py` (`session_state` / `restore`: `blast_jobs`), `docs/superpowers/specs/project-file.schema.json` and `web/src/app/persistence/projectFile.ts` (optional `session.blast_jobs`); only per inventory: `analyses/_blast/*`, `ui/blast_menu.py`, rendered-menu tests

**Interfaces:**
- Inventory: the fourteen entries of `blast_menu` with each value's source; entries 4 (Database Manager), 14 (Database Status) and the local engine are "terminal only"; values computed in `ui/blast_menu.py` that the web needs (e.g. for Evidence Profile, Taxonomic Overview, Compare BLAST Runs) are moved behind engine functions per design §6.3a with rendered-menu proof.
- `core.api.export_blast(run, fmt: "json" | "csv" | "txt") -> str`: the exact text of `analyses.blast.export_json` / `export_csv` / `export_text` (temporary file, read back).
- Bridge (analysis worker): `blast_options() -> {"programs", "remote_databases", "defaults", "relay_configured": bool}` from the engine's tables (remote databases only; `relay_configured` is true when the installed transport maps NCBI's URL to a relay — `net_transport.endpoint_for(url) -> str | None`, added in this task); `blast_submit(source: {"record": int} | {"selected_orf": true}, program: str, database: str, parameters: dict, consent: bool) -> {"rid", "rtoe", "submitted_at", "query_name", "query_sha256"} | {"retry_after": int}` — validates with the engine (`check_program_query_type`, `BlastParameters.normalized()`), submits with `NCBIBlastClient(min_request_interval=0)` through the transport; relay 429 → `{"retry_after": N}`; no relay configured → input error "NCBI BLAST is not available in this web app yet: no relay is configured."; `blast_status(rid) -> {"status": "WAITING" | "READY" | "FAILED" | "UNKNOWN"} | {"retry_after": int}` (one request); `blast_collect(rid, job: dict | None) -> ResultView` = `NCBIBlastClient(min_request_interval=0).resume(rid, query=…, parameters=…, submitted_at=…)` (the relay answers its status request from its terminal-status cache), stored with the terminal's `store_blast_run` parameters and limitations; `blast_resume_rid(rid, consent)` for "Resume Search by Request ID" (only the RID is sent; consent required); views paged; `blast_export(result_id, fmt)` windowed; `blast_self_test()`.
- Job loop in `blast.svelte.ts` (TypeScript, timing only): `start(...)` → `blast_submit`; on `retry_after` wait and retry, showing "NCBI searches are busy; trying again in N minutes" (N rounded up); after a RID: wait `max(rtoe, 60)` s, then `blast_status` once per 60 s (or `retry_after`) until READY → `blast_collect`; FAILED/UNKNOWN → ERROR with the engine's sentence; no maximum wait (ruling: NCBI queues can take an hour; the user may Stop waiting, which keeps the RID); a transient status error is retried at the next minute up to the engine's `STATUS_RETRIES` in a row. Jobs `{rid, program, database, query_name, query_sha256, submitted_at, state}` are in `session_state()["blast_jobs"]`, autosaved, restored after reload, and their waits resume.
- [ ] **Step 1: Write the failing tests**: bridge (native, Task 3 recordings and transport) — submit → RID equals the recording; status WAITING then READY; collect equals `to_jsonable(NCBIBlastClient(...).resume(...))` over the same recordings; retry_after from a 429; no-relay refusal; consent missing → input error; `export_blast` equals the engine's export file text for three formats; restore keeps `blast_jobs`; unit (fake clock) — the loop's request times (submit at 0, first status at max(rtoe, 60), then every 60 s), busy text, stop keeps the RID, reload resumes.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "BLAST: wrappers, inventory, bridge and a job loop that waits in JavaScript".

### Task 8: BLAST views

**Files:**
- Create: `web/src/app/modules/blast/BlastView.svelte`, `BlastForm.svelte`, `ConsentDialog.svelte`, `JobStatus.svelte`, `HitTable.svelte`, `HitDetail.svelte`, `EvidenceProfile.svelte`, `TaxonomyOverview.svelte`, `CompareRuns.svelte`, `web/tests/unit/blastView.test.ts`, `web/tests/e2e/blast.spec.ts`
- Modify: `App.svelte` (route `"blast"`), `web/tests/e2e/privacy.spec.ts`

**Interfaces:**
- Tabs named as the terminal's entries that the web offers; "In the terminal version" lists Local BLAST+, BLAST Database Manager and Database Status. Form: query source (a loaded record or the selected ORF), program and remote database from `blast_options()`, the engine's defaults shown; the consent dialog with the exact sentence and button of the Global Constraints; job panel: RID (copyable), status, elapsed time, next status request time, "Stop waiting" (keeps the RID); "Resume Search by Request ID" with its own confirmation; results: hit table (identity, query coverage, E-value as the engine formats or `pyFixed`/scientific as the terminal prints, evidence label), hit detail with alignment text, evidence profile, taxonomic overview, compare runs (two stored runs), full report, exports (JSON, CSV, text), self-test, supported programs and databases; the guide's E-value sentence as help text. No relay configured → the module shows the NOTE "NCBI BLAST is not available in this web app yet: no relay is configured." and no Send button.
- [ ] **Step 1: Write the failing tests**: unit — no `blast_submit` without the dialog's confirmation; dialog text exact; no-relay NOTE; e2e (test build, local relay `dev-server.mjs` + NCBI stand-in) — pUC19 blastn submit → RID from the recording shown, status WAITING then READY (the stand-in answers WAITING once, then READY; the 60-s rule stays in the app and the e2e advances time with Playwright's clock API, `page.clock`, since the job loop runs in the page), an expired RID (stand-in answers UNKNOWN) shows the engine's ERROR sentence, the first hit equals the native resume result over the same recordings, CSV export equals `export_blast`, reload during WAITING resumes, relay 429 shows the busy text; privacy — nothing sent before confirmation, resume sends only the RID (inspect the stand-in's received form fields); axe.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "BLAST views: consent, job status, hits, evidence, exports".

### Task 9: Same results in the browser for literature and BLAST

**Files:**
- Modify: `web/engine/identity/native_digests.py`, `web/tests/e2e/identity-modules.spec.ts`

**Interfaces:**
- Consumes: plan 3's digest mechanism (`digest_of`, `report_digest`), Task 3's recordings and stand-ins.
- New cases, browser vs native over the same recordings: the literature search result (run id and timestamps removed by a shared stripping function, defined once in `digests.py`), each literature export text, the collected BLAST run, each BLAST export text, and the session report JSON after a BLAST collect (the report now holds the `blast` result).
- [ ] **Step 1:** add the cases → FAIL where the browser side is missing.
- [ ] **Step 2–3:** complete → PASS; identity job still 636/632/4 listed/0 unexpected.
- [ ] **Step 4: Commit** "Browser results of literature and BLAST equal the native results".

### Task 10: Documentation, owner steps and the plan-4 report

**Files:**
- Modify: `docs/ARCHITECTURE.md` §10, `docs/FEATURE_STATUS.md`, `docs/CHANGES.md`, `docs/USER_GUIDE.md` ("*Web app:*" notes for modules 9 and 10, no new claims), `docs/PHASE11_CONTINUATION.md`, `web/src/app/modules/help/leadIn.ts` (drop "BLAST and literature search are not yet in the web app." and state that BLAST needs the relay, which the owner deploys), `web/tests/unit/help.test.ts`

**Interfaces:**
- PHASE11_CONTINUATION: state after plan 4 in the established structure; a section "Owner steps before BLAST works on the live site" (Cloudflare account, project e-mail for NCBI and the literature providers' polite-use parameters, relay deploy per `web/relay/README.md`, `PUBLIC_BLAST_RELAY_URL` in the site build); measured times only from runs (literature over the stand-ins is not a provider timing; say so); what has not happened (no live NCBI search through a deployed relay; no Firefox/Safari).
- [ ] **Step 1:** write the docs; run every suite (genome spec once with `GENOME_SCALE_INPUT=generated`) → all pass.
- [ ] **Step 2: Commit** "Document plan 4: network worker, literature, BLAST relay, owner steps".
