# Restriction overview speed — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** `analyses.restriction.analyze_restriction` (the terminal's Restriction Overview / Map / Report, `core.api.restriction_analysis` in the browser) finishes on the 4.6-Mb *E. coli* genome with the 22 Type II enzymes, with bit-identical results.

**Owner decision (2026-12-01):** make it faster (not a size limit). Design §6.7: optimizations inside `analyses/` are allowed when results stay bit-identical, proven by differential tests against the former code (Phase 10 procedure, `docs/BENCHMARKS.md`).

**Diagnosis (profile, 20-kb random DNA, all default enzymes, 1.95 s):** `analyze_restriction_site` runs once per found site (2,069) and each call re-validates and re-normalizes the WHOLE sequence: `_require_valid_restriction_sequence` → `_restriction_sequence_status` 6,461 calls (1.67 s), `_normalize_restriction_sequence` 20,153 calls; `get_overhang_sequence` likewise. Work is O(sites × length): quadratic. At 1 Mb and 4.6 Mb it did not finish within 600 s (browser, measured 2026-12-01).

## Global Constraints
- No result changes: the complete output of `analyze_restriction`, `create_restriction_map`, `find_internal_sites`, `recommend_enzyme_pairs`, `perform_digest` and the cloning functions is bit-identical (canonical JSON SHA-256) to the former code for every input, including IUPAC codes, lower case, invalid input (same exception type and message), linear and circular topology, sites across the origin, edge sizes (empty, shorter than a site).
- Public signatures and error messages unchanged; `ui/` unchanged; golden master and characterization snapshots unchanged; the identity job still 0 unexpected.
- English, American spelling; files keep their existing line endings (check `git ls-files --eol`); Python edit scripts write bytes.
- Checks before every commit: `.venv/Scripts/python.exe -m ruff check .`, `.venv/Scripts/python.exe scripts/ci/pyright_gate.py`, the full Python suite, and (Task 2) `cd web && npm run test:identity`.

### Task 1: Validate once per analysis, with differential tests

**Files:** `analyses/_restriction/sites.py`, `analyses/_restriction/api.py`, `analyses/_restriction/digest.py`, `analyses/_restriction/compatibility.py` (only where the per-site re-validation happens); new `tests/test_restriction_overview_speed.py`.

- [ ] **Step 1: Differential test first.** Copy the former versions of every function you will change into the test module (verbatim, marked "former code, commit <base>") and assert, on ≥ 200 random sequences (seeded; lengths 0–3,000; IUPAC codes incl. N; lower case; linear and circular; every default enzyme set and random enzyme subsets), that the canonical JSON of each changed public function's output (or the exception type and message) is identical between former and new code. Also a SHA-256 comparison of `api.restriction_analysis` on pUC19 and three *E. coli* segments (50 kb, 150 kb) against values computed by the former code in the same test run.
- [ ] **Step 2:** Run it against the unchanged code (it must pass trivially) and against a deliberately wrong change (it must fail) — record both.
- [ ] **Step 3: Implement.** Validate and normalize the sequence once at each public entry point; pass the validated, normalized sequence to internal per-site helpers (e.g. private `_..._validated` variants, or a keyword that skips re-validation) so no per-site call is O(length). Keep every public function's own validation for direct callers.
- [ ] **Step 4:** Differential test, Python suite, ruff, pyright gate → green. Measure natively: 20 kb, 150 kb, 1 Mb, and the 4.6-Mb genome (`.cache/benchmarks/NC_000913.3.fasta`) — before (former code, where it finishes in ≤ 15 min) and after.
- [ ] **Step 5: Commit** "Restriction overview: validate the sequence once per analysis (bit-identical)".

### Task 2: Browser measurement and documentation

- [ ] Run `cd web && npm run test:identity` (0 unexpected) and the genome-scale spec with the cached genome (Edge): the restriction overview step must now finish; record the time.
- [ ] Update `docs/BENCHMARKS.md` (before/after table, evidence), `docs/CHANGES.md`, `docs/PHASE11_CONTINUATION.md` (finding 6 and the measurement table: resolved with numbers), `docs/FEATURE_STATUS.md` §19 restriction row; if the overview now finishes at genome scale, remove the long-sequence NOTE in `RestrictionView.svelte` only if the measured browser time is under 2 minutes, otherwise change its text to the measured time.
- [ ] Commit "Document the faster restriction overview".
