# Phase 11 continuation: state after web plan 5 of 5 (website, legal pages, deployment)

**Date:** 2026-12-24. **Branch:** `web/05-website`, from `main` at `59c608f`
(plans 1 to 4 are on `main` and pushed). The branch is **not merged and not
pushed**; that is the owner's decision. `git log main..web/05-website` shows
the commits. Resume from here.

## What has and has not happened

- **Plans 1 to 4 are on `main`.** Their state and measurements are condensed
  under "Plan 4 record", "Plan 3 record", "Plan 2 record" and "Plan 1
  record".
- **Plan 5 is built and tested on the branch:** the public website (landing
  page, features, validation, documentation, download, about, Impressum,
  privacy policy, 404), the vector logo and icons, screenshots of the real
  app, a slot for a hero film, the deploy workflow with its checks, a
  Lighthouse gate, and two changes of the app (the device gate is width 700 px
  and height 480 px; menu and top bar stay visible while scrolling). The only
  engine-side change groups repeated literature warnings
  (`analyses/_literature/enrichment.py`). CRISPR code is untouched.
- **The website is not live.** Nothing was pushed, no secret or variable was
  created on GitHub, and `deploy-site.yml` has never run on GitHub. The BLAST
  relay is not deployed.
- **The version is still 0.2.0.dev0.** 0.3.0 is not set and not tagged.
- **What has not happened:**
  - The final whole-branch review has happened; its fix wave is recorded under
    "Final fix wave of plan 5". The controller has not yet renewed the
    screenshots after it.
  - CI has not seen the branch.
  - **Every browser test ran locally in Microsoft Edge** (`PW_CHANNEL=msedge`);
    CI is set up for Chromium. Nothing has run in Firefox or Safari.
  - Lighthouse has never been green on the owner's computer: the installed ad
    blocker injects a request, so Best Practices is 77.
  - The hero film does not exist; the landing page shows the logo still.
  - Impressum and privacy policy have three owner markers and have not been
    read by a legal advisor.
- **Not built:** the AI Experiment Planner ("Coming soon"). ViennaRNA is not
  shipped in the browser. Local BLAST+ is not offered in the browser. CRISPR is
  shown as Limited.

## Owner steps before and after going live

The list with expected results is `docs/RELEASE_CHECKLIST_0.3.0.md`. In order:

1. Allow merge and push of `web/05-website`; watch CI (it now includes
   Lighthouse).
2. Supply name, address and contact e-mail for the legal pages; give the
   advisor's questions to a legal advisor.
3. Create the deploy token and set `SITE_DEPLOY_ENABLED`
   (`docs/DEPLOYMENT.md`); check the live site, `CNAME`, cookies and headers.
4. Deploy the relay and set `BLAST_RELAY_URL`; run one real search (below).
5. Supply the hero film when it exists (WebM and MP4, at most 8 MB each, and a
   poster).
6. Set version 0.3.0, tag `v0.3.0`, publish the release
   (`docs/RELEASE_NOTES.md`).

## Finished tasks of plan 5 (commits `744f409..` this documentation commit)

The plan was committed as `744f409`
(`docs/superpowers/plans/2026-12-08-web-05-website-release.md`). Tasks had a
separate reviewer unless marked.

| Task | Content | Last commit | Fix rounds |
|---|---|---|---|
| 0 | Grouped literature warnings; reason for a missing input checksum; modules open without a sequence | `0613cf7` | no separate reviewer |
| 1 | Site shell, navigation, whole-site build check, device gate | `9305a7e` | 1 |
| 2 | Logo mark, icons, Open Graph image (approved by the owner) | `4266eec` (mark enlarged in `c529100`) | 0 |
| 3 | Content files with a source for every claim; copy rules | `cb81ed0` | 1 |
| — | "Load sequence" can be left | `6bd6bd5` | no separate reviewer |
| 4 | Documentation page from the user guide; consent dialogs name what else is sent | `6de8283` | 2 |
| 5 | Screenshots of the app; Method & limits wraps; circular ORF note | `056a157` | 1 |
| 7 | Features, validation, download, about (before Task 6) | `9bdf3e7` | 2 |
| 6 | Landing page (approved by the owner 2026-12-20) | `04ea12c` | 2 |
| 8 | Hero film slot | `8bbe372` | 1 |
| 9 | Impressum and privacy policy | `c64ee2d` | 2 |
| 10 | Lighthouse gate, deploy workflow, release check | `5b8705c` | 1 |
| Sticky menu | Menu and top bar stay visible; new screenshots | `946cba0`, `a42d694` | 1 |
| 11 | Documentation, release checklist, this file | this commit | — |

The commit trailers name different models (Sonnet and Opus, 5.5 and 5.6; no
history rewrite).

## Test results (plan 5, 2026-12-24, on the code of `a42d694` with the documents of this commit)

One run of each suite on the owner's Windows PC (Edge; no time limit was
reached). The documentation files were being written while the slow suites
ran. Unit and build tests were run again after the last change to a document.

| Command | Result | Time |
|---|---|---|
| `python -m unittest discover -s tests -t .` | Ran 811 tests, OK (skipped=5) | 140 s |
| `python -m unittest discover -s web/engine/tests -t web/engine` | Ran 407 tests, OK | 143 s |
| `ruff check .` | all checks passed | under 1 s |
| `scripts/ci/pyright_gate.py` | OK; 11 errors, all in the allow-listed `analyses/crispr.py` | 26 s |
| `npm run check` (in `web/`) | 0 errors, 0 warnings, 4 hints | 22 s |
| `npm run test:unit` | 48 test files, 707 tests passed | 14 s |
| `npm run test:relay` | 31 tests passed | 3 s |
| `npm run test:build` | 4 test files, 99 tests passed | 51 s |
| `npm run test:e2e` (all projects, `GENOME_SCALE_INPUT=generated`) | 216 passed | 8.3 min |
| `npm run test:identity` | 636 scenarios, 632 identical, 4 listed differences, 0 unexpected | 24 s |
| `npm run test:lighthouse` | **failed** on Best Practices: 77 on all 8 pages (needed 95), because the installed ad blocker requested `http://self.adblockultimate.net`; performance, accessibility and SEO 100 on all 8 | 200 s |

The genome-scale spec (generated 1-Mb input, run beside other browser tests,
so not comparable with the dedicated runs below): load and overview 18.9 s,
RNA run with hairpin pages 43.3 s, digest 3.2 s, restriction overview 6.5 s,
CRISPR 56.3 s, VCF load 8.3 s, session report (798 MB) 116.6 s.
## Final fix wave of plan 5 (2026-12-26, after the final whole-branch review)

One fixer, one commit per group of findings.

- **A** (`75346c6`): filling in the owner's details no longer breaks the tests.
- **B** (`d02290e`): the privacy texts say what is really sent and logged,
  including the follow-up requests of a BLAST search.
- **C** (`cf58045`): third-party notices in
  `web/public/THIRD_PARTY_NOTICES.txt`; links from the app to the website, the
  privacy policy and the Impressum.
- **D** (the commit with this text): the guide's step 6 target (350-500), the
  release checklist, how to go back, the BLAST relay note of the release check,
  "Use as primer target" starts at the top, and a project file still being read
  when the start page is left asks nothing later.
- **E** (the commit after D, from the re-review): MiniLZ4 in the third-party
  notices; loading another file also drops a project question or a project file
  still being read; the primer target's format example is 350-500.

One run of each suite on the code of D (Windows PC, Edge), 2026-12-26. After E
again: bridge 407, unit 720, relay 31, build 114, `npm run check` and ruff
pass, and Playwright 219 passed in two parts (the first full run failed in the
genome-scale spec after 1.9 h, with the PC in standby during it; that spec then
passed alone, as did the three projects that had not run). Python suite,
pyright gate, identity and Lighthouse were not run again.

| Command | Result | Time |
|---|---|---|
| `python -m unittest discover -s tests -t .` | Ran 811 tests, OK (skipped=5) | 71 s |
| bridge tests (`web/engine/tests`) | Ran 407 tests, OK | 97 s |
| `ruff check .`, `scripts/ci/pyright_gate.py` | passed; 11 allow-listed errors | 36 s |
| `npm run check` | 0 errors, 0 warnings, 4 hints | 14 s |
| `npm run test:unit` | 48 files, 720 tests passed | 9 s |
| `npm run test:relay` | 31 tests passed | 2 s |
| `npm run test:build` | 5 files, 114 tests passed | 78 s |
| `npm run test:e2e` (`GENOME_SCALE_INPUT=generated`) | 218 passed | 311 s |
| `npm run test:identity` | 636 scenarios, 632 identical, 4 listed differences, 0 unexpected | 12 s |
| `npm run test:lighthouse` | **failed**: Best Practices 81 (needed 95); performance, accessibility and SEO 100 on the pages listed. The only failing audit is `is-on-https`, for the ad blocker's request to `http://self.adblockultimate.net` | 183 s |

## Owner steps before BLAST works on the live site

1. Create a Cloudflare account (the free plan is enough).
2. Decide on the project e-mail address that NCBI asks of every client (a
   project address, never a private one). The relay sends it as `EMAIL` with
   the tool name `synapse` (lower case, as `wrangler.toml` has it). Use the same project address for the literature
   providers' polite-use parameters (`email` for PubMed, `mailto` for OpenAlex
   and Crossref); the engine reads it from `SYNAPSE_NCBI_EMAIL`,
   `SYNAPSE_OPENALEX_EMAIL` and `SYNAPSE_CROSSREF_EMAIL` in the terminal. In
   the web app no address is set by default, so the providers are called
   without one; whether and how the page should send the project address is
   not decided (see the open points).
3. Deploy the relay as `web/relay/README.md` says: in `web/relay`,
   `npx wrangler login`, `npx wrangler secret put EMAIL` (the e-mail is never
   written to a file), `npx wrangler deploy`. `ALLOWED_ORIGINS` in
   `wrangler.toml` is already `https://synapse-gen.com`; nothing to change.
4. Put the Worker's URL, ending in `/Blast.cgi`, into the repository variable
   `BLAST_RELAY_URL` (`docs/DEPLOYMENT.md`, step 4; the workflow hands it to
   the build as `PUBLIC_BLAST_RELAY_URL`) and deploy again.
5. Run one real search through the deployed relay and look at it: that run has
   not happened and is the first real test of the relay, of the Durable Object
   path and of the BLAST views against a real result XML. The free plan has
   daily request and Durable Object limits; read the current numbers when you
   deploy (links in the relay README).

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

**Plan 4.** The controller's full Playwright run on `b142a1d` included the
genome-scale spec (see the rulings of plan 4) and its CRISPR step again
reported "not finished within 600 s". No new genome figure was recorded for
plan 4; the figures above are those of plans 2 and 3.

## Rulings of plan 4 that changed behavior or interfaces

The code is right where it differs from the plan text
`docs/superpowers/plans/2026-12-03-web-04-literature-blast.md`. Positions,
fields and fixed phrases of the new modules are in
`docs/superpowers/plans/2026-12-03-web-04-inventory.md`.

- **R0, branch.** Work on `web/04-literature-blast` in the main checkout (no
  worktree), as plans 1 to 3 did.
- **R1, models.** Implementers and task reviewers on Sonnet, the final review
  on Opus (Sonnet if stopped); costs: somewhat shallower per-task review.
- **R2, endpoints file.** Task 2 creates `web/src/app/engine/endpoints.ts`
  (named in its interfaces, not in its file list), which Tasks 2, 7 and 8 need.
- **R3, `endpoint_for`.** Task 7 adds `net_transport.endpoint_for(url)` to
  Task 1's module, as the plan says.
- **R4, port 4321.** The local development server on port 4321 was stopped
  during execution so that Playwright never tests a stale engine; the owner's
  local link was down meanwhile.
- **R5, relay result fetches.** A result fetch (`FORMAT_TYPE`) is allowed only
  after the relay's cache holds READY for that request ID (at most 3 per
  request ID and hour); before READY it counts as a status request (1 per
  minute per request ID); `FORMAT_OBJECT` is matched case-insensitively. This
  keeps the engine's resume (cached READY status, then the XML fetch) working
  and closes a bypass of the per-ID limit. Cost: a client that fetches XML
  without a prior status poll through the relay is limited to 1 per minute
  until READY.
- **R6, literature sort and texts.** The date and citations sort and the
  "data sources and limitations" texts were first copied into the bridge and
  the page. They were moved into UI-free engine code
  (`analyses/_literature/ranking.py` `sort_articles`, `info.py`); the terminal
  and the bridge both call it, with a test of the terminal's rendered output.
  `core.api.literature_search` is unchanged, so `sort_by` date or citations
  has no effect there (open point). Cost: one fix round.
- **R7, resume without a new dialog.** "Wait again", "Collect again" and the
  automatic re-arming after a reload need no new consent dialog for a job the
  user submitted with consent: only the request ID is sent (a NOTE names the
  IDs). The resume-question dialog is shown for "Resume Search by Request ID"
  with a new ID. Cost: a broad reading of the "nothing sent without
  confirmation" rule would want a prompt there too.

- **R8, a project file never contacts NCBI.** The restore origin goes to the
  restored hooks. The browser's own autosave (the user's own searches) re-arms
  WAITING BLAST jobs as before, with the NOTE. A project file (which may come
  from anyone) restores WAITING jobs as STOPPED, sends nothing and shows a NOTE
  naming the request IDs; "Wait again" is then the user's decision and sends
  only the request ID. The project-file schema description says so. This
  narrows R7 for opened project files.

Accepted deviations that changed behavior or interfaces:

- Literature runs in the network worker, BLAST in the analysis worker with the
  waiting done in JavaScript; the bridge's BLAST clients use
  `min_request_interval=0` and collect with `max_wait=0`, so Python never
  sleeps. The relay holds the shared limits.
- The test build is recognized by an explicit flag
  (`PUBLIC_SYNAPSE_TEST_BUILD`); a production build never honors the test
  endpoint map (`npm run test:build`).
- A finished BLAST result is not persisted; after a reload a finished job
  stays listed and "Collect again" fetches it while NCBI holds the request ID.
- `blast_status` and `blast_collect` accept only request IDs the session knows
  (submitted or resumed here, or restored).
- The web-only labels of the BLAST views (for example "Review and send",
  "Collect again", job state words) and the BLAST compare columns are
  TypeScript or bridge text, not terminal text; the guide's E-value sentence
  is checked against `docs/USER_GUIDE.md` by a unit test.
- The relay's `ALLOWED_ORIGINS` in `wrangler.toml` is `https://synapse-gen.com`
  (a placeholder was found and fixed in review); the relay also accepts
  `http://localhost` and `http://127.0.0.1` on any port.
- `npx playwright test --grep-invert genome` matches test titles, not file
  names, so the genome-scale spec also ran in the full runs of plan 4 (its
  CRISPR step reported "not finished within 600 s", as in plan 3). The
  Playwright projects are chained (`chromium`, `literature`, `blast`,
  `identity-network`), so a failure in an earlier project stops the later ones.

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

## Rulings of plan 5 that changed behavior or interfaces

The code is right where it differs from the plan text.

- **Device gate (A).** Width >= 700 px, height >= 480 px, fine pointer, in the
  app and in the site's CSS; "smaller side >= 700" locked out common laptops.
- **Copy rules on `/docs/` (B, F).** The rendered guide is exempt from the
  card rules; a test of the guide checks its Planner and CRISPR sections
  instead.
- **Hero texts (C, owner).** Slogan "Analyze. Trace. Go further." with the
  initials A, T, G in the logo's cyan; below it "Most coding sequences start
  with ATG. See where yours leads."
- **Logo colors (owner).** The mark uses the original colors, not the token
  colors.
- **Caveats (E).** Every number on the site carries its limit with its own
  source quote.
- **Consent dialogs (G).** Literature names the later lookups; BLAST says that
  the query name is sent.
- **No "desktop version" (J, K).** The site says "terminal version" and states
  only what `docs/BENCHMARKS.md` supports. The app's structure view and the
  user guide still say "desktop/terminal version".
- **Header and privacy sentence (L, M).** The landing header keeps "Open the
  app"; the privacy sentence is "This website sets no cookies and uses no
  analytics."
- **Impressum (O).** It names the operator as responsible for the content and
  claims no authorship.
- **Hero script (N).** Without a film the build emits one unused script file;
  a test names it.
- **Deployment (P, Q).** `.py` files are published only under
  `app/engine/synapse_bridge/`; a manual deploy does not check CI itself
  (`docs/DEPLOYMENT.md` says to look first).
- **Consent dialogs and the sticky bar (R).** The dialogs are inline boxes and
  scroll under the bar like other content.

## Open points after plan 5

None of these is fixed.

**Needs an owner decision or an owner action**
- The owner steps above; the advisor's questions are in the checklist.
- One green Lighthouse run (ad blocker paused, or the first CI run).
- After going live: which cookies and headers GitHub Pages sends ("sets no
  cookies" was proven on the built site only).

**Behavior a visitor can meet**
- At 700 px window width the app's top bar is about 1,170 px wide: the page
  scrolls sideways and "Save project" is off screen (older than the sticky
  bar).
- `/download/`: the "web app" link in the text is also shown on phones.
- Tool cards are one large link, so their text cannot be selected with the
  mouse.
- Badges read "In the web app" and "Terminal version"; the run-time tables head
  the column "Limit of the comparison".
- Hero film: reduced motion is read once at load; after a failure the focus
  goes to an unnamed box.
- Impressum and privacy policy are English only.

**Code and tests**
- The guide renderer cuts wrongly if "Contents" were the last heading; both
  tables of contents on `/docs/` have the same label.
- `features.astro` repeats the markup of `ToolCard`; `ClaimTable` has
  redundant ARIA roles.
- `readCitation` ignores YAML escapes and blank lines in folded blocks;
  `bibtex` escapes no special characters.
- Loosely sourced: "get the source code and unpack it"; a test title says more
  rows vary than it checks.
- The origin check skips `<link rel=alternate>`; the style check proves one
  style source per page, not every one; the SVG check is a tag balance; the
  PNG test checks size only; the Open Graph font depends on the system.
- Spacing is tested on a few landing sections only; footer links that leave the
  site have no `rel="noopener"`.
- Hero film: only the WebM path is exercised; no browser test of a double
  Replay click.
- The release check scans a fixed list of file extensions.

## Open points after plan 4

None of these is fixed, except where marked. Grouped by their effect on the
user. Plan 3's, plan 2's and plan 1's points that plan 4 did not close follow
under "Open points after plan 3" and "Open points of plans 1 and 2".

**Needs an owner decision or an owner action**
- The relay must be deployed and one real search run through it (see "Owner
  steps before BLAST works on the live site"). Its Durable Object path has
  never run on Cloudflare.
- Whether the web app should send the project's e-mail address to the
  literature providers (polite-use parameters); today it sends none.
- `core.api.literature_search` accepts `sort_by` date or citations without
  applying it (the terminal sorts afterwards in its menu; the web calls
  `sort_articles`). An engine fix would change a public function.
- The terminal's BLAST taxonomy "Definition-inferred" count can never be
  non-zero (inference only applies to hits without a name); moved unchanged.
- One BLAST self-test check, `nested_runtime_alias`, fails in Pyodide (`os.link`
  is missing); the page shows it as FAIL with the engine's detail (32 of 33
  checks pass in the browser, 33 of 33 natively).
- The relay's client-address hash is unsalted (a salt in the configuration
  would make the stored tags unlinkable to addresses by brute force); an
  optional salt is the owner's decision.
- Plan 4 is on `main` and pushed, and its CI run was green (`main` at
  `59c608f`). CRISPR target discovery on a genome-scale record (finding 9) is
  still open.

**Behavior the user can meet (plan 4)**
- BLAST: a finished result is not stored (see above); "Stop" during an
  in-flight collect can leave a state mismatch; a reset of the generation
  counters can cost one extra status request; the busy-text wording for one
  minute; the compare differences are formatted `:.4f` in the bridge
  (engine-side, web-only format); the terminal's menu-6 hit list formats
  identity inline (same output as `display.percent_text`).
- Network worker: after a network cancel the restart is eager; `NetworkClient.cancel`
  is a no-op during a restart; the worker protocol handler is duplicated; the
  probe `__open_request` of the test build bypasses the installed `urlopen`;
  a broad "Timeout" fallback; `run_js` per request.
- Literature: `pyFloat` exponent formats. (The consent dialog now is the BLAST
  dialog: modal, focus handling; closed in the final fix wave.)
- Transport: silent `except` on setting `xhr.timeout` and headers; no test of
  `_parse_headers`, of the default timeout or of the content type; use of the
  private `socket._GLOBAL_DEFAULT_TIMEOUT`.
- Relay: the development server's `/__advance` runs before the origin check
  (local, environment-gated).
- The recording stand-ins listen on fixed ports (literature 4391, NCBI 4392),
  so no two specs that start them may run in parallel.

**Doc accuracy and process**
- Tests: `_recorded()` and the windowed read are duplicated in `native_digests.py` and
  `test_digests.py`; one test calls `literature_export` twice; `_UTC_STAMP`
  matches any `+00:00` stamp in export text.
- Commits `42df7d8`, `605a157` and others name Sonnet 5.5 in the trailer.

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
- Branch `web/03-mutation-reports` was merged and pushed after this list was written.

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

Pre-existing issues and measurements found during plans 2 to 4. None is
fixed; each is the owner's decision. Findings 1 to 6 are from plan 2 and are
still open except where marked.

1. **The user guide's step-6 example yielded no primer pairs (fixed in the
   final wave of plan 5: the guide now uses 350-500, whose first pair is a
   107-bp product from 360 to 466).** The target 396-447 on pUC19 gives 0 primer pairs in the
   terminal and in the engine. The engine's target is the region both primers
   must lie inside; 52 bp is shorter than the 80-bp minimum amplicon. The web
   shows the engine's answer with its reason (plan 2 R20). A target such as
   380-480 or 300-700 gives pairs.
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
12. **`core.api.literature_search` accepts `sort_by` date or citations without
    applying it.** The terminal sorts in its menu afterwards; the web calls the
    engine's `sort_articles` (plan 4 R6). Found in plan 4.
13. **The terminal's BLAST taxonomy overview counts "Definition-inferred"
    hits, but the count can never be non-zero** (inference applies only to
    hits that have no name). Moved unchanged into `analyses/_blast/evidence.py`;
    not fixed. Found in plan 4.
14. **One BLAST self-test check fails in the browser.** `nested_runtime_alias`
    needs `os.link`, which Pyodide's file system lacks; the page shows FAIL
    with the engine's detail (32 of 33 pass; natively 33 of 33). The identity
    job lists the same difference (`blast/self_test`). Found in plan 4.
15. **The relay has never run on Cloudflare.** Its tests use the Node
    development server and a stand-in for NCBI; the Durable Object path, the
    logging settings and the free-plan limits are unverified. Its guarded
    parameter names and request IDs are matched case-sensitively (parked).
    Found in plan 4.

## Next: final review of plan 5, then going live with the owner

The plan's final whole-branch review and its fix wave are done. Next are the
owner steps above. After one real BLAST search on the live site, record here
the request ID, the time until READY and the number of hits.

## How to resume

```bash
git switch web/05-website
python -m unittest discover -s tests -t .
python -m unittest discover -s web/engine/tests -t web/engine
ruff check . && python scripts/ci/pyright_gate.py
cd web && npm ci && npm run check && npm run test:unit && npm run test:relay && npm run test:build
PW_CHANNEL=msedge PYTHON="<absolute path to the Python with the engine>" GENOME_SCALE_INPUT=generated npm run test:e2e
npm run test:identity
npm run test:lighthouse
```

`build:engine` needs Python on the PATH, or `PYTHON` set to an interpreter.
Nothing else may listen on port 4321 (the end-to-end server), 4341 (Lighthouse)
or on 4391 and 4392 (the stand-ins). `npm run screens` renews the screenshots
and needs a clean working tree. Re-recording the network responses is done by
hand only (`web/tests/fixtures/network/README.md`), never from a test or CI.

## Plan 4 record (network worker, literature, BLAST relay, BLAST; on `main`)

Plan 4 was merged into `main` and pushed (`59c608f`, 2026-12-08). It added a
second Web Worker for network calls, Literature search, the BLAST relay
(`web/relay/`) and the BLAST module, two thin `core.api` wrappers and a test
that the browser's results equal the native results. No scientific result and
no default changed; CRISPR code is untouched.

- No live NCBI search has gone through a deployed relay; its Durable Object
  path has never run on Cloudflare.
- The recorded network responses are partly real: the literature responses
  were recorded live once on 2026-12-07; for BLAST the submit answer and a
  WAITING page are real, the READY page is derived and the result XML is the
  engine self-test's sample (`web/tests/fixtures/network/README.md`). So the
  BLAST views have never been tested against a real NCBI result in the
  browser.

### Finished tasks of plan 4 (commits `c1b1f52..` the Task 10 commit)

The plan was committed as `c1b1f52`. Each task was reviewed by a separate
reviewer; findings were fixed in rounds before a task was accepted.

| Task | Content | Last commit | Fix rounds |
|---|---|---|---|
| 1 | Network transport (`net_transport.py`: engine requests through a hook) | `e78baa9` | 0 |
| 2 | Network worker, `NetworkClient`, endpoints, test-build flag | `42df7d8` | 0 (the first implementer hung and was stopped; a second finished the uncommitted work) |
| 3 | Recorded responses, stand-ins, recorder | `c3284dd` | 1 |
| 4 | BLAST relay (`web/relay/`) | `a9d37b6` | 2 |
| 5 | Literature: inventory, `export_literature`, bridge | `fffe453` | 1 |
| 6 | Literature views | `9a563dc` | 2 |
| 7 | BLAST: inventory, `export_blast`, moves out of `ui/`, bridge, job loop | `d99edca` | 1 |
| 8 | BLAST views | `9502d3b` | 1 |
| 9 | Browser results of literature and BLAST equal the native results | `b142a1d` | 0 |
| 10 | Documentation, lead-in of the help page, this file | `fd9df6d` | 0 |
| Final fix wave | One fixer for the final whole-branch review (see R8 and "Final fix wave of plan 4") | the commits after `fd9df6d` | 0 |

Several commits (for example `42df7d8` and `605a157`) name Sonnet 5.5 in the
trailer where others name Opus 5.5 (no history rewrite).

### Test results (plan 4, code of the Task 10 commit, 2026-12-08)

Python, bridge, ruff, pyright, `npm run check`, unit, relay, build and
identity were run by the Task 10 implementer on 2026-12-08 on the code of the
documentation commit (documentation and the help lead-in changed; no engine
code). Playwright was not run in full by Task 10 (it ran only `help.spec.ts`
after the lead-in change: 1 passed); the full run is the controller's on
`b142a1d`, the last commit with changed code before this one.

| Command | Result |
|---|---|
| `python -m unittest discover -s tests -t .` | Ran 809 tests, OK (skipped=5) (final fix wave; 808 before it) |
| `python -m unittest discover -s web/engine/tests -t web/engine` | Ran 407 tests, OK |
| `ruff check .` and `scripts/ci/pyright_gate.py` | all checks passed; pyright: 11 errors, all in the allow-listed `analyses/crispr.py` |
| `npm run check` (in `web/`) | 0 errors, 0 warnings, 4 hints |
| `npm run test:unit` | 39 test files passed, 508 tests passed (final fix wave; 500 before it) |
| `npm run test:relay` | 31 tests passed (final fix wave; 30 before it) |
| `npm run test:build` | 2 tests passed |
| Final fix wave, full run (Edge, `--grep-invert genome`) | 90 passed in 15.3 min (the first run had 1 failure, the engine spec that expected no test hooks in the test build; fixed, then all 90 passed) |
| `npx playwright test --grep-invert genome` (Edge; controller's run on `b142a1d`) | 90 passed in 15.5 min (the genome-scale spec ran too, see the rulings; its CRISPR step reported "not finished within 600 s") |
| `npx playwright test help.spec.ts` (Task 10, after the lead-in change) | 1 passed |
| `npm run test:identity` | 636 scenarios, 632 identical, 4 listed differences, 0 unexpected |

The 4 listed differences are BLAST environment checks (`blast/default_root`,
`blast/executable_candidate_bins_in_project`, `blast/self_test`,
`blast/user_path_relative`), as in plans 1 to 3. The browser-equals-native
test now has 11 more cases (literature and BLAST) in its own project
`identity-network`; it ran in the controller's full run and in Task 9.
Recorded and stand-in timings of the literature and BLAST tests are not
provider timings and are not listed.

### Final fix wave of plan 4 (one fixer, after the final whole-branch review)

Fixed: a BLAST result and its compare run are dropped after a cancel or engine
restart (the job stays DONE, "Collect again" is offered); a project file never
contacts NCBI (R8); the relay rejects other spellings of CMD, RID,
FORMAT_OBJECT, FORMAT_TYPE, TOOL and EMAIL and request IDs that are not upper
case; the identity tests assert more than 0 articles and hits; waiting no
longer saves the session every minute (only a change of a job's state does; a
reload with an old check time asks at once, which the relay's one-per-minute
rule keeps harmless); the literature consent uses the BLAST dialog and
re-checks that a query and a source exist; missing SPDX headers; the page's
test hooks (`__engine`, `__session`, `__network`) exist only in the dev server
and in a test build (`npm run test:build` checks both); `export_literature`
maps CRLF only where `os.linesep` is CRLF; the unused `blastAvailable` and
`isTestBuild` are gone. The plan-3 bridge test count is 307 (measured on
`a33686a`), so plan 4's before-count is 307.

## Plan 3 record (mutation and variants, CRISPR (Limited), reports and export, help; on `main`)

Plan 3 was merged into `main` (`a33686a`) and pushed. Its state when it was finished:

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

### Finished tasks of plan 3 (commits `7f55e0b..` the Task 10 commit)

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

### Test results (final runs of 2026-12-02, on the code of the final fix wave)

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
