# Synapse on the web: website and browser application (Phase 11 design)

**Date:** 2026-11-26. **Status:** draft for the owner's approval. The
owner accepted the approach and the technical choices of §5 in the
conversation; this document records them.
**Base:** `main` at `a052f5b` (722 tests pass, CI green on GitHub).
**Governing brief:** the owner's Phase 11 master prompt
(`Synapse_Website/WEBSITE_MASTER_PROMPT.md`, local) and the design
conversation of 2026-11-26. Where this document and the repository
differ, the repository and its tests win.

---

## 1. Intent

Synapse is a finished, tested sequence-analysis engine with a terminal
interface. This phase puts it on **synapse-gen.com** so that researchers
and students can use it completely in a web browser on a computer,
without installing anything, and with **exactly the results of the
validated engine**.

The product's identity is *transparent and validated*, not "intelligent":
every result shows its method, parameters, warnings, limitations and
input checksum, and the website states only what `docs/BENCHMARKS.md`
and `docs/METHODS.md` support. The name stands for learning: the hero
film ends at a synapse, where knowledge is formed.

**Release rule (owner, binding):** version 0.3.0 is tagged and announced
only when the web application is finished and every analysis can be used
well on the website.

## 2. Goals, non-goals, anti-goals

### Goals

1. A public website (landing page, features, validation, documentation,
   download, legal pages), readable on phones, tablets and computers.
2. A browser application at `synapse-gen.com/app` that runs the unchanged
   Synapse Python package and covers every module of `docs/USER_GUIDE.md`
   §6 (local BLAST excepted): a user can do every step of the guide's
   tutorial in the browser.
3. Results identical to native CPython, proven by automated tests that
   run the engine inside a real browser.
4. Work that survives a closed tab (autosave in the browser) and can be
   moved or shared as a project file.
5. Fully automatic NCBI BLAST through a small relay; literature search
   directly from the browser.

### Non-goals (this phase)

- Accounts, cloud storage, collaboration ("Synapse Pro" may come later).
- A phone version of the application; a native mobile app.
- A desktop app (may later be built from this web interface).
- The built-in guided tutorial ("Learn with pUC19"): **after the
  release** (owner, 2026-11-26). Tutorial videos: later.
- Light mode (the colors are variables so it can be added later).
- Local BLAST databases in the browser (81 GB, BLAST+ binaries).
- Any change to scientific results.

### Anti-goals (a failure even if everything "works")

- Any claim the evidence does not support: an active or implied AI
  Experiment Planner, "AI"/"intelligent" claims, CRISPR without its
  limits, "experimentally validated", local databases in the browser.
- Results in the browser that differ from the native engine.
- Sequences leaving the user's computer without the user knowing (only
  BLAST to NCBI and literature queries to the providers, both announced
  and confirmed).
- Tracking, analytics or cookies.
- Generated or staged screenshots; invented numbers anywhere.
- Breaking the live domain (the `CNAME` in `synapse-website` must stay).

## 3. Constraints

- **Licence:** AGPL-3.0-or-later for all new code. The site links the
  source on GitHub and the licence (AGPL §13 for the network service).
- **Engine untouched in substance:** `analyses/` and `core/` never import
  UI code; golden master and characterization snapshots stay unchanged.
  Thin additions to `core/api.py` are allowed (with tests) where the web
  app needs an entry point the API lacks (§6.3).
- **Excluded areas:** CRISPR/CFD code is not modified, extended or
  researched; the AI Experiment Planner stays Coming Soon.
- **Hosting is free and static:** GitHub Pages serves the site; it cannot
  set HTTP headers. Consequences: no cross-origin isolation, therefore no
  `SharedArrayBuffer` (no Pyodide interrupt buffer, no `Atomics.wait`)
  unless a service-worker workaround is proven in the spike.
- **NCBI does not send CORS headers**, so BLAST needs the relay; the four
  literature providers do (verified 2026-11-26).
- **Privacy:** no personal data of the owner in commits or on the site
  except what the owner supplies for the Impressum.
- **Accounts and money:** the owner creates every account (Cloudflare,
  tokens); nothing is bought.
- **Language:** all product text, code and documentation in English
  (American spelling; the test suite checks documents).

## 4. Decisions made with the owner (2026-11-26)

| # | Decision |
|---|---|
| O1 | Release only when the web app is complete (master prompt D1). |
| O2 | App for computers; phones get the information site and a friendly notice instead of the app. |
| O3 | BLAST automatic via a relay; literature direct from the browser. |
| O4 | No accounts; autosave in the browser plus a project file. |
| O5 | Look of the owner's concept image: dark theme, cyan accents, the owner's logo (`Synapse_Website/Synapse Logo.jpeg`). Dark only for now. |
| O6 | **CRISPR is shown as a module marked "Limited"**, with its limitations up front (no CFD score, no genome-wide off-target search). Only UI is built; the CRISPR engine code is not touched. |
| O7 | AI Experiment Planner greyed out, "Coming soon", runs nothing. |
| O8 | **The ORF screen draft is approved** (§7.3): record bar on top, always-visible "Selected ORF" bar, module tabs, KPI cards, six-frame ORF map with linear/circular toggle, ORF table with "Select" per row, "Method & limits" beside results, colored notices. |
| O9 | **First start of the app: a start page** (load a sequence: drop, paste, pick a file; buttons for the bundled examples pUC19 and the test gene). The guided tutorial comes after the release. |
| O10 | **Hero film:** the owner's single 20-30 s film plays **once** in the hero (where the concept shows the laptop), muted, then **stops on its last frame (the logo)**; a small replay button and a sound toggle. No separate loop, no "Watch the film" button. Still image on phones and with `prefers-reduced-motion`. The owner produces the film. |
| O11 | No analytics, no cookies, no consent banner. |
| O12 | App address `synapse-gen.com/app`; the Python engine loads only there, never on the landing page. |

**Still to come from the owner, when they are needed** (placeholders until then):
the hero slogan (proposals in §8.2), the project e-mail address that
identifies Synapse to NCBI (never a private address), the Impressum
details, the Cloudflare account, and a deploy token (§10).

## 5. Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| **A. Unchanged Python engine in the browser (Pyodide, WebAssembly) inside a Web Worker** | Results identical by construction; no server, no running costs; data stays on the user's computer. Slower than native, a few MB to download once, browser memory limits on genome-size input. | **Chosen.** |
| B. Python on a server, browser as a thin client | Fast and simple to build, but costs money, needs operation and security, and every sequence leaves the user's computer. Contradicts O4 and the privacy promise. | Rejected. |
| C. Rewrite the engine in JavaScript/TypeScript | Fastest in the browser, but months of work and every validation (ORFfinder, ClinVar, Primer3, bcftools…) would have to be redone. Contradicts "unchanged validated engine". | Rejected. |

Technical choices within A (the builder's, stated to the owner, who may
object):

- **Site and app:** Astro (static site, Markdown documentation, zero
  JavaScript on content pages) with Svelte 5 + TypeScript for the
  application; Vite build. Charts and the sequence viewer are custom SVG
  and canvas components (no heavy chart library), because the views
  (six-frame map, circular map, gel, virtualized 4.6 Mb sequence) are
  domain-specific.
- **Where the code lives:** in the `synapse` repository under `web/`
  (site, app, engine bridge, relay, tests), so engine and interface are
  versioned and tested together. CI builds the site and publishes the
  built files to the `synapse-website` repository (GitHub Pages, `CNAME`
  kept). The domain setting does not change.
- **Tests:** Vitest (front-end units), Playwright (end-to-end and the
  in-browser identity checks), axe-core (accessibility), Lighthouse CI
  (performance).
- **Supported browsers (builder's call):** current desktop versions of
  Chrome, Edge, Firefox and Safari. End-to-end tests run in Chromium,
  Firefox and WebKit. Genome-scale limits are measured per browser (Safari
  usually allows less WebAssembly memory) and announced in the app and
  the documentation.

## 6. Engine in the browser

### 6.1 Packaging and loading

- Synapse is built as a pure-Python wheel from `pyproject.toml` and
  loaded into Pyodide inside a **dedicated Web Worker**. The UI thread
  never runs Python.
- Pyodide and the wheel are fetched only when `/app` opens, cached by
  the browser (and a service worker if useful), and versioned so a new
  release invalidates the cache.
- Every engine dependency is in Pyodide's standard library (checked:
  `re`, `json`, `hashlib`, `xml`, `csv`, `gzip`, `html`, …). Exceptions:
  `subprocess` (local BLAST only; not offered) and ViennaRNA (§6.5).
- Files the engine reads by path (VCF, FASTA/GenBank loading) are written
  to Pyodide's in-memory file system first; nothing is uploaded.

### 6.2 Bridge protocol

A small Python module shipped with the web app (`web/engine/bridge.py`,
not part of `core/`) receives `{id, function, arguments}` messages from
the worker's JavaScript, calls `core.api` (or the public analysis
modules), and returns `{id, result}` where `result` is the
`AnalysisResult` converted with `core.report.to_jsonable` (module, data,
parameters, warnings, limitations, input SHA-256, Synapse version).
Errors return `{id, error: {kind, message}}`; Synapse's `ERROR:`,
`WARNING:` and `NOTE:` texts map to red, yellow and blue notices.
Coordinates stay 0-based in data; the UI shows them 1-based inclusive.

Session state (loaded records, selected ORF with its genetic code, stored
results) uses `core/pipeline.py` semantics, so "selected ORF feeds RNA
and protein" behaves exactly as in the terminal.

### 6.3 Coverage: every guide step maps to an entry point

| Module (guide §6) | Entry points | Gaps to close |
|---|---|---|
| Load sequences | `api.load_records` | – |
| Sequence overview | `api.sequence_overview` | – |
| ORF | `api.find_orfs`; compare, relationships in `analyses.orf` | API wrapper for compare/relationships if not in the result |
| RNA | `api.analyze_rna`, `api.rna_secondary_structure` | ViennaRNA (§6.5) |
| Protein | `api.analyze_protein_from_cds`, `api.analyze_protein` | – |
| Restriction & cloning | `api.restriction_digest`, `api.plan_cloning` | gel/Type IIS views from the digest data |
| Primer design | `api.design_primers`, `api.design_primers_for_restriction_site` | single-primer analysis (`analyses.primer.analyze_primer_professional`) needs a thin `core.api` wrapper |
| Mutation & variants | `api.compare_sequences`, `api.mutation_report`, `api.analyze_vcf`, `api.filter_variants`, `api.cross_check_variants` | variant-set comparison and VCF/TSV export need thin wrappers |
| CRISPR (Limited) | `api.design_crispr_guides` | none; CRISPR code untouched |
| BLAST (NCBI) | parsing, evidence and reporting of `analyses.blast`; transport see §6.4 | – |
| Literature | `api.literature_search`; exports in `analyses._literature.export` via the public module | export wrapper |
| Reports & export | `core.report.build_analysis_report`, `report_to_markdown` | – |

Every new `core.api` wrapper is thin, documented, and tested natively
like the existing ones (no change to results).

### 6.3a Logic that lives only in the terminal interface (builder's call)

`ui/` (about 9,800 lines) does not only draw: some values the terminal
shows are computed there (for example `ui/report.py`
`_sequence_statistics`), and some views exist only there (ORF comparison
and relationships, primer report sections). Rule for the web app:

- **What the browser must match:** the engine's data, that is the
  `core.api` / `core.pipeline` results, compared as canonical JSON
  (§6.8). The terminal's text layout is not a target.
- **Computed values found in `ui/`** that the web app needs are moved,
  before the module is built, into UI-free functions in `analyses/` or
  `core/` (exposed through `core.api`); the terminal then calls the moved
  function. A snapshot of the terminal's rendered output taken before the
  move proves it unchanged (the Phase 7.1-10 procedure). The bridge never
  imports `ui/`, and TypeScript never re-implements a scientific
  calculation; it only formats.
- The inventory of such values is the first task of each module's
  implementation package.

### 6.4 Network inside the browser

Python's sockets do not exist in the browser. The scientific code paths
stay unchanged; only the transport is replaced, at the HTTP layer
(`analyses/_literature/http.py`, `analyses/_blast/ncbi.py`).

- **Literature:** requests are short. The spike decides between a
  synchronous-XHR adapter for `urllib` inside the worker (allowed in
  workers) and passing pre-fetched responses in. Short retry sleeps are
  acceptable.
- **BLAST:** a search waits minutes at NCBI. Blocking `time.sleep` in
  Python would busy-wait the worker for minutes and block every other
  analysis. Therefore the **submit → wait → poll → fetch** loop runs in
  JavaScript (outside Python), through the relay, under the same rules as
  `NCBIBlastClient` (one submission per 10 s, one status poll per minute
  per RID, the same parameters); the returned XML goes through Synapse's
  own parser, evidence scoring and reporting. A characterization test
  proves the parsed result equals the native client's result for recorded
  NCBI responses.
- Before anything is sent, the app asks, as the terminal does ("The
  query sequence will be sent to NCBI…"; literature: "The query will be
  sent to PubMed, Europe PMC, OpenAlex and Crossref").

### 6.5 RNA secondary structure (ViennaRNA)

**Decided 2026-11-26 after the spike (owner): not shipped on the website
for now** (licence: no redistribution for a fee, commercial products need
the authors' consent; see `2026-11-26-spike-findings.md` §5). The view
shows the message below; the hairpin screen works.

Original plan:

ViennaRNA is not available for Pyodide. The spike checks (a) whether it
can be built for WebAssembly with reasonable effort and (b) whether its
licence permits redistribution on the website alongside AGPL code. If
either fails, the view says: "Energy-based folding (ViennaRNA) is
available in the desktop/terminal version", the hairpin screen still
works, and the guide states it. This view is optional in the guide too.

### 6.6 Long tasks, cancel, parallel work

- Every analysis runs as a job with a progress indicator (indeterminate
  where the engine reports no progress) and a **Cancel** button.
- Without `SharedArrayBuffer`, Python cannot be interrupted; **Cancel
  terminates the worker and starts a fresh one** (restoring the session
  from the stored state). The restart time is measured in the spike.
- BLAST and literature waits run outside the engine worker, so the user
  keeps working while NCBI computes. BLAST shows its RID; a search can be
  resumed after a reload (the RID is stored with the session) until NCBI
  expires it.
- Whether a second engine worker (parallel analyses) is worth its memory
  is the builder's call after the spike.

### 6.7 Performance and memory budgets

Set from the spike's measurements; initial targets on a typical
laptop (to be confirmed or revised with the owner):

| Item | Target |
|---|---|
| Landing page | Lighthouse performance ≥ 90 (desktop); no Python loaded |
| App, first open (cold, broadband) | engine ready ≤ 15 s, with visible progress |
| App, later opens (cached) | engine ready ≤ 5 s |
| Any analysis on pUC19 (2.7 kb) | ≤ 3 s |
| Genome scale (4.6 Mb *E. coli*) | measured per analysis and published; slower than native is accepted |

**Known risk:** RNA analysis of the whole genome needs 2.1 GB natively;
WebAssembly (32-bit) allows at most 4 GB and browsers may allow less.
Memory and speed optimizations inside `analyses/` are allowed when the
results stay bit-identical, proven by differential tests against the
former code (owner mandate of 2026-11-18; the Phase 10 procedure). Only
if an analysis still cannot complete at genome scale in the browser does
the app refuse it **before** starting, says why and names the size limit and the
terminal version. Any such limit is reported to the owner after the spike
before it is accepted, because it touches "every analysis works".

### 6.8 Proof of identical results

- CI runs a subset of the characterization scenarios (every module,
  covering IUPAC input, circular topology, all genetic codes used by the
  scenarios) **inside Pyodide in a headless browser** and compares the
  canonical JSON (`core.report.canonical_json`) with the native result,
  byte for byte. The genome-scale identity check runs as an opt-in job.
- The existing 722 tests, golden master and characterization stay green
  on native CPython.

## 7. Web application

### 7.1 Device gate (O2)

On phones the app does not load the engine. It shows: "Synapse is
designed for use on a computer" with a link back to the information
site. Detection: small viewport or touch-only primary input (the
builder's exact rule; tablets in landscape with a keyboard may pass).

### 7.2 Layout

- **Top bar:** logo; record switcher (name, accession, length, topology,
  type); "Load sequence"; "Saved in this browser"; engine status ("Engine
  ready" / loading progress); "Save project".
- **Sidebar** (groups as in the terminal): Sequence overview, ORFs, RNA,
  Protein | Restriction & cloning, Primer design, Mutation & variants,
  CRISPR *(Limited)* | BLAST (NCBI), Literature, AI Experiment Planner
  *(Coming soon, greyed)* | Reports & export, Help (user guide).
- **Selected ORF bar** (always visible when an ORF is selected): strand,
  1-based range, length in bp and aa, genetic code, "feeds RNA and
  Protein", Clear.
- **Module tabs** where a module has several views (concept: Overview →
  Sequence → ORFs → RNA → Protein → Analysis).
- **Every result** has KPI cards with exact values, the result views, and
  a **Method & limits** panel (parameters, warnings, limitations, input
  checksum, versions) next to it, not hidden.
- **Notices:** ERROR red, WARNING yellow, NOTE blue, with text (not color
  alone).

### 7.3 Start page and ORF screen

- **Start page (O9):** drop zone, paste box, file picker (FASTA,
  GenBank; several records), example buttons (`data/examples/pUC19.fasta`,
  `data/examples/dna.fasta`), the list of recent projects stored in this
  browser, and one line on privacy ("Your sequences stay in this
  browser").
- **ORF screen (O8, approved draft):** KPI cards (ORFs found, longest
  ORF, genetic code, GC content, topology); six-frame ORF map with ruler
  and a linear/circular toggle (circular map for circular records; ORFs
  across the origin drawn at both ends); ORF table with frame, 1-based
  start/end, bp, aa, start/stop codon, genetic code, "Complete"/"Partial",
  sorting, filtering, CSV export, "Select" per row; GC profile; Method &
  limits. The approved draft is kept at
  `docs/superpowers/specs/assets/2026-11-26-orf-screen-draft.html`.

### 7.4 Other modules

Each module offers the guide's menu entries as views and its parameters
as a form with the engine's defaults (shown, never hidden). Highlights:

- **Sequence:** virtualized viewer for 4.6 Mb (ruler, both strands on
  demand, motif search with IUPAC codes, selection → copy/FASTA), GC and
  complexity profiles, composition chart.
- **Restriction & cloning:** enzyme picker (22 Type II + 4 Type IIS),
  linear/circular map of cuts, fragment table, virtual gel, end
  compatibility, cloning planner with vector/insert from the loaded
  records.
- **Primer:** target region by typing or by selecting on the sequence;
  ranked pairs with Tm, GC, screens; restriction-site design; single
  primer check; conditions editable.
- **Mutation & variants:** reference/variant pickers from the loaded
  records, alignment view, HGVS table; VCF upload, normalization with a
  chosen reference, filters, statistics, comparison, export.
- **CRISPR (Limited):** a banner with the limitations above the results;
  candidate table; no scores presented beyond what the engine returns.
- **BLAST:** program and database choice (remote databases only), consent
  dialog, RID and status, resume by RID, hits with identity, coverage,
  E-value and evidence label, exports.
- **Literature:** query fields, provider choice, consent line, merged
  ranked list, exports (JSON, CSV, text, RIS, BibTeX).
- **Reports & export:** session report as JSON and Markdown (from
  `core/report.py`), per-result exports.
- **Help:** the user guide inside the app.

## 8. Public website

### 8.1 Pages

Landing page, Features, Validation, Documentation (from
`docs/USER_GUIDE.md`, updated to cover the web app), Download (desktop
and terminal version: pip / GitHub; hidden on phones), About/Cite
(`CITATION.cff`), Impressum, Privacy policy (Datenschutzerklärung),
source-code and licence links in the footer of every page.

### 8.2 Landing page (owner's concept, corrected)

Sections in the concept's order and look:

1. **Hero:** headline "SYNAPSE", slogan, subline, "Open the app"
   (computers) and "Explore features"; the hero film on the right (O10);
   a dark gradient keeps the text readable. Slogan proposals for the
   owner: *"Transparent Bioinformatics. Connected Analysis."*,
   *"From sequence to insight, every step shown."*, *"Connecting
   knowledge."* (the tagline of the film's last frame).
   Badges under the hero: Integrated workflow · Validated methods ·
   Online in the browser, local in the desktop version · Built for
   research and teaching.
2. **From sequence to insight:** the workflow chain (DNA → ORF → RNA →
   Protein → BLAST → further analysis).
3. **Tools:** cards for Sequence & ORF, RNA, Protein, Restriction &
   cloning, Primer design, Mutation (HGVS, ClinVar-checked) & variants
   (VCF), BLAST (NCBI), Literature, CRISPR *(Limited)*, AI Experiment
   Planner *(Coming soon)*.
4. **See Synapse in action:** real screenshots of the real app, made by
   Playwright from the built app (reproducible, no generated UI images).
5. **Validated & transparent:** the benchmark numbers of `docs/BENCHMARKS.md`
   (ORFfinder 69/69; every RefSeq gene ≥ 90 nt of *E. coli* K-12 found;
   Primer3 Tm within 0.003 °C over 2,916 comparisons; bcftools 29/29;
   ClinVar 1,500 variants: c. 1,489 identical + 11 equivalent, p.
   1,186/1,186; ExPASy 399/400; 27/27 genetic codes), the statement "not
   experimentally or clinically validated", and links to BENCHMARKS and
   METHODS.
6. **Privacy as a feature:** sequences stay on the user's computer; BLAST
   queries go to NCBI and literature queries to the providers, only after
   confirmation; no tracking.
7. **Reproducible reports:** parameters, checksum, versions in every
   result.
8. **Open source:** GitHub, AGPL-3.0-or-later, "Cite Synapse".
9. **Built for research, education and biotechnology** (concept's
   closing section, without "global databases" claims beyond NCBI).

### 8.3 Hero film integration (O10)

`<video muted playsinline autoplay preload="metadata" poster=…>` with
WebM (VP9/AV1) and MP4 (H.264) sources; plays once and holds the last
frame; replay and sound buttons with labels; no layout shift (fixed
aspect ratio box); still image on phones and with
`prefers-reduced-motion`; loaded after the page content. Target size
≤ 8 MB per format at 1080p. Until the film exists, the hero shows the
logo still on the dark background.

### 8.4 Quality bars

WCAG 2.1 AA (contrast: the concept's faint grey text is raised; focus
outlines; keyboard navigation through app and site; alt texts), responsive
site, SEO basics, Open Graph image, favicon and touch icons from a vector
redrawing of the logo (approved by the owner).

### 8.5 Legal pages

Structure and technical content prepared; the owner supplies identity
details and should have the texts checked (not legal advice).
Processing to describe: hosting (GitHub Pages: server logs at GitHub),
the BLAST relay (Cloudflare: request metadata; no sequence logging),
NCBI (receives BLAST queries), the four literature providers (receive
queries), local browser storage (IndexedDB) under the user's control, no
cookies, no analytics.

## 9. Persistence (O4)

- **Autosave** to IndexedDB after every change: records, selected ORF,
  per-module parameters, results (large results may be dropped and
  recomputed on reopen; the builder's call), BLAST RIDs.
- **Project file** `*.synapse.json`: `{"format": "synapse-project",
  "schema_version": 1, "synapse_version", "saved_at", "records", "session",
  "results"}` with a published JSON Schema; opening a file from another
  Synapse version shows a NOTE; the input SHA-256 is checked on open.
- "Save project", "Open project", "Clear all data" (with confirmation);
  the privacy line on the start page.

## 10. BLAST relay

- A Cloudflare Worker (TypeScript, in `web/relay/`), forwarding **only**
  to `https://blast.ncbi.nlm.nih.gov/Blast.cgi`, with CORS for
  `https://synapse-gen.com` only (and `localhost` for development).
- Adds `tool=synapse` and the project e-mail (owner supplies) to every
  request; never the user's data beyond the query.
- NCBI sees one client (the relay's tool name and e-mail), so the limits
  apply to **all users together** (builder's call): the relay keeps a
  shared queue in a Durable Object (available on Cloudflare's free plan;
  to be confirmed when the owner creates the account). At expected usage
  the wait is seconds; under load the app shows the queue position.
- Enforces centrally: one submission per 10 s overall, one status poll
  per minute per RID, a payload size limit, simple per-IP rate limits;
  stores no sequences and logs no request bodies.
- When the free tier or a limit is reached, the app shows a clear message
  ("NCBI searches are busy; try again in N minutes") and keeps the RID.
- Deployed after the owner has created the Cloudflare account; a local
  relay runs in development and in end-to-end tests (against recorded
  NCBI responses, never live NCBI in CI).

## 11. Testing and evidence

- Native: the 722 tests stay green; new `core.api` wrappers get tests.
- Engine in browser: identity checks (§6.8).
- Front end: unit tests for parsing, formatting (1-based display,
  number formats), persistence (schema round-trip), the device gate.
- End to end (Playwright): every module's main path, including the whole
  pUC19 tutorial of the guide, BLAST via the local relay with recorded
  responses, literature with recorded responses, save/open project,
  cancel and recovery.
- Accessibility (axe) and performance (Lighthouse CI) as CI gates.
- One logical commit per package with the evidence in its message.

## 12. Delivery order

The next step after this document is approved is the spike, not the full
plan: the implementation plan is written from the spike's findings, so it
does not branch on unknowns (literature transport, ViennaRNA, the
`SharedArrayBuffer` question, worker count, budgets).

1. **Spike (throwaway, agreed first):** Synapse wheel in Pyodide (start
   time, run times on pUC19, 100 kb and the genome, memory, identical
   results), literature fetch from the browser, BLAST through a local
   relay prototype, ViennaRNA feasibility, worker restart time. Findings
   go back to the owner before planning.
2. Implementation plan.
3. Engine bridge → app shell and loading → modules (overview, ORF, RNA,
   protein, restriction/cloning, primer, mutation/variant, CRISPR,
   literature, BLAST, reports) → persistence → landing page → docs →
   legal pages → film integration.
4. Deployment (CNAME kept), relay deployment after the owner's account.
5. Release readiness: the owner tests every guide step on the live site;
   then 0.3.0, tag, GitHub release, `CITATION.cff` `date-released`.

## 13. Left to the builder

Component structure, state management, exact device-gate rule, caching
strategy, chart internals, the worker count, which large results are
persisted, CI job layout, the exact identity-check subset (every module
must be covered), and the visual details within the approved look.
Every such choice is stated in one line to the owner when it is made.
