# Phase 11 spike: Synapse in the browser (findings)

**Date:** 2026-11-26. **Code:** `main` at `f99762b`, wheel
`synapse_gen-0.2.0.dev0-py3-none-any.whl` built from it.
**Design:** `docs/superpowers/specs/2026-11-26-web-app-design.md`, §12 step 1.
The spike code was throwaway and is not in the repository; this document
records what it measured.

## Setup

| Item | Value |
|---|---|
| Pyodide | 314.0.8 (CPython 3.14.2, wasm32, Emscripten 5.0.3), npm package |
| Browser | the Claude desktop app's built-in browser (Chromium 156), Windows 11, Intel Core Ultra 7 255HX, 16 GB |
| Node.js | 26.13.0 (identity run) |
| Native reference | CPython 3.14.6, the project's `.venv` |
| Hosting | local static server (`python -m http.server`), so download times are not measured; sizes are |

The engine ran in a module Web Worker; the page stayed responsive
throughout (a 100 ms counter on the page kept running during every
analysis).

## 1. Identical results

**Characterization scenarios in Pyodide** (Node), installed from the wheel
(the source tree was not on the import path for `analyses`/`core`),
compared with the committed snapshots by the comparison function of
`tests/test_characterization.py`:

| Section | Scenarios | Identical |
|---|---:|---:|
| primer | 56 | 56 |
| mutation | 79 | 79 |
| cloning | 25 | 25 |
| protein | 103 | 103 |
| variant | 45 | 45 |
| sequence | 111 | 111 |
| orf | 27 | 27 |
| restriction | 46 | 46 |
| rna | 101 | 101 |
| literature (offline snapshot) | 21 | 21 |
| blast | 22 | 18 |
| **Total** | **636** | **632** |

All 632 are identical exactly, floats included (no tolerance needed). The
four BLAST differences concern local BLAST+ only, which the browser does
not offer:

- three file-system paths (the installed package lives in `site-packages`,
  the snapshot was taken from the source tree): `default_root`,
  `user_path_relative`, `executable_candidate_bins_in_project`;
- `self_test`: one check of the BLAST self-test fails because the browser's
  file system has no hard links (`os.link`, used for temporary views of
  nested local databases: `nested_runtime_alias`).

**End to end in the browser** (SHA-256 of the canonical JSON of the
complete `AnalysisResult`, without `created_at` and `python_version`):

| Case | Native | Browser | Same digest |
|---|---:|---:|---|
| pUC19 overview | 0.03 s | 0.07 s | yes |
| pUC19 ORFs, code 11 | 0.02 s | 0.03 s | yes |
| pUC19 RNA of the longest ORF | 0.04 s | 0.04 s | yes |
| pUC19 protein of the longest ORF | 0.03 s | 0.03 s | yes |
| pUC19 digest EcoRI + HindIII | 0.01 s | 0.01 s | yes |
| pUC19 primers around the MCS | 0.06 s | 0.07 s | yes |
| test gene: mutation report 1 vs 3 | 0.02 s | 0.03 s | yes |
| *E. coli* 100 kb: overview | 1.05 s | 0.87 s | yes |
| *E. coli* 100 kb: ORFs | 0.43 s | 0.53 s | yes |
| *E. coli* 100 kb: RNA | 2.69 s | 1.98 s | yes |
| *E. coli* 100 kb: digest, 22 enzymes | 0.59 s | 0.45 s | yes |
| genome 4.6 Mb: ORFs | 9.3 s | 8.9 s | yes |
| genome: digest, 22 enzymes | 5.4 s | 4.7 s | yes |
| genome: overview | 22.3 s | 23.7 s | yes |
| genome: RNA (summary and first 1,000 hairpins) | 69 s | 124 s | yes |
| pUC19 / genome: loading the file | – | – | no: `source_path` is the file's absolute path, which differs between the two file systems (not a scientific value) |

## 2. Start-up, download, restart

| Item | Value |
|---|---|
| Download (gzip): Pyodide runtime 3.5 MB + standard library 2.4 MB + loader 0.3 MB + Synapse wheel 0.46 MB | **≈ 6.6 MB** once, then cached |
| Engine ready (Pyodide + wheel + `import core.api`), files local | 1.1-1.4 s |
| Worker restart (= Cancel), cached | 1.4 s |

With 6.6 MB to download, the first start on a 10 Mbit/s line adds about
6 s; the design's targets (≤ 15 s cold, ≤ 5 s cached) hold with margin.

## 3. Memory at genome scale

WebAssembly heap of the worker (it only grows):

| After | Heap |
|---|---:|
| start | 30 MB |
| 100-kb analyses | 322 MB |
| genome ORFs | 557 MB |
| genome digest | 864 MB |
| genome overview | 864 MB |
| genome RNA, fresh worker | **1,837 MB** |

The genome RNA analysis **computes** within the browser's 4 GB limit. But
its result holds over 3.1 million hairpin candidates, and converting the
whole result to JSON for the page failed: the heap reached 3,872 MB and
Python ran out of memory while serializing. Consequence for the design:
large results stay inside the worker and the page asks for pages of them
(tables, map windows) and for summaries; a full JSON export of such a
result is written in chunks, not built in memory at once.

## 4. Network from the browser

**Literature.** All four providers answer cross-origin requests from the
browser (PubMed 0.3 s, OpenAlex 0.9 s, Crossref 1.2 s, Europe PMC 32 s for
one search page). Python's own `urllib` fails in Pyodide ("TLS not
supported"). A 70-line transport that replaces `urlopen` with a
synchronous `XMLHttpRequest` (allowed in workers) made Synapse's
unchanged literature code work: `api.literature_search("pUC19 cloning
vector", max_results=5)` returned 13 merged records from PubMed, Europe
PMC and OpenAlex (default providers) in 179 s. The same search natively
took 118 s; per provider natively: PubMed 4.8 s, OpenAlex 38 s, Crossref
39 s, Europe PMC timed out (25 s). Europe PMC was slow on the day, both
natively and in the browser.

Two consequences:

- A synchronous request blocks the worker that makes it. Network work
  (literature, BLAST requests) therefore runs in its **own worker**, so a
  slow provider never blocks the analyses.
- The browser does not let a page set the `User-Agent` header; the
  transport drops it. Providers still answered. Synapse's identification
  for PubMed and Crossref travels in URL parameters (`tool`, `email`,
  `mailto`), which do work.

**BLAST relay prototype** (local Node server, 60 lines): forwards only to
`Blast.cgi`, CORS for the spike origin only, payload limit, no logging of
query content, NCBI spacing enforced centrally.

- Submission of a 100-aa protein (blastp, swissprot) through the relay:
  accepted, RID `GGP940N0014`, RTOE 9 s, 1.4 s round trip.
- A second submission right after it was refused by the relay with HTTP
  429 and `Retry-After: 9` (10-s spacing works).
- Status polls through the relay: one per minute.
- The live search did not finish at NCBI: status WAITING at every poll
  from 16:07 to 17:00 UTC (54 minutes; NCBI's queue, as in Phase 10).
- Collecting and parsing were therefore checked with a recorded answer: a
  local stand-in for NCBI returned `Status=READY` and the self-test's
  sample BLAST XML. In the browser, Synapse's unchanged
  `api.blast_resume` (status, then XML, then parsing, evidence and
  ranking) ran through the XHR transport; the canonical JSON of the result
  (timestamps removed) has the same SHA-256 as the native run with the
  same responses (`264b846f1397fdec`, 1 hit).
- `NCBIBlastClient` waits 10 s between its own requests with
  `time.sleep`, which busy-waits in Pyodide (below). In the browser the
  client is created with `min_request_interval=0` and the relay enforces
  the spacing instead.

## 5. ViennaRNA (energy-based folding)

- Not available for Pyodide (its 357 packages include Biopython, not
  ViennaRNA). It would have to be compiled for WebAssembly (C library
  plus SWIG bindings): possible, but a project of its own.
- **Licence** (`COPYING` of ViennaRNA 2.8.0): free for research,
  education and commercial use and modification, provided that the
  package and derived works are not redistributed for any fee and the
  authors are credited; "if you want to include this software in a
  commercial product, please contact the authors." These conditions are
  additional restrictions in AGPL terms, and they would collide with a
  later paid offer ("Synapse Pro").
- **Recommendation:** do not ship ViennaRNA on the website. The folding
  view in the browser says that it is available in the desktop/terminal
  version (where users install ViennaRNA themselves, as today); the
  hairpin screen works everywhere.
- **Owner decision (2026-11-26): left out for now.** Asking the ViennaRNA
  authors remains possible later.

## 6. Consequences for the design

1. Identity is proven by construction and by test: the characterization
   run in Pyodide becomes a CI job (with the four local-BLAST scenarios
   excluded and listed).
2. No genome-scale refusals are needed for the measured analyses; the
   genome RNA result needs paged access (§3).
3. Two workers: one for analyses, one for network work (§4).
4. The `urlopen` transport is injected at the HTTP layer exactly as the
   design said; the scientific code is unchanged.
5. BLAST: the page or the network worker does the waiting (one status poll
   per minute, outside Python: in Pyodide `time.sleep(2)` took 2.01 s of
   wall time and 2.02 s of CPU time, so it busy-waits); Synapse's own `NCBIBlastClient.resume`
   collects and parses the result once NCBI reports READY.
6. The record's `source_path` in the browser is the file name the user
   chose, not a virtual path.
7. ViennaRNA: see §5.
