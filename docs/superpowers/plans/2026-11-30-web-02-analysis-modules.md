# Web plan 2: sequence viewer, RNA, protein, restriction & cloning, primer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The browser app offers the Sequence tab (a viewer that stays fast at 4.6 Mb, with IUPAC motif search and selection), and the RNA, Protein, Restriction & cloning and Primer modules with every view the terminal offers, each proven to give the engine's exact results.

**Architecture:** Same layers as plan 1: Svelte views → session store → `EngineClient` → worker → `synapse_bridge` → unchanged `core.api` / `core.pipeline`. New engine code is allowed only as (a) thin, documented `core.api` wrappers and (b) values moved out of `ui/` into UI-free functions (design §6.3a), each with native tests; nothing in `analyses/` changes a result. Large results stay in the worker and are paged.

**Tech Stack:** as plan 1 (Astro 7, Svelte 5 runes, TypeScript, Vitest, Playwright, Pyodide 314.0.8, Python ≥ 3.10 `unittest`).

**Spec:** `docs/superpowers/specs/2026-11-26-web-app-design.md` (§6.3, §6.3a, §6.5, §6.7, §7.2, §7.4, §11) and `docs/superpowers/specs/2026-11-26-spike-findings.md`. State after plan 1 and its open points: `docs/PHASE11_CONTINUATION.md`. Reference behavior: the terminal (`synapse_gen/app.py`, `ui/rna_menu.py`, `ui/protein_menu.py`, `ui/restriction_menu.py`, `ui/cloning_menu.py`, `ui/primer_menu.py`) and `docs/USER_GUIDE.md` steps 3–6.

**Series:** plan 2 of 5. Plan 3: mutation & variants, CRISPR (Limited), reports & export, help. Plan 4: network worker, literature, BLAST relay and BLAST module. Plan 5: public website, documentation pages, legal pages, film, deployment, release readiness.

## Global Constraints

- Everything in plan 1's Global Constraints still holds (licence header `SPDX-License-Identifier: AGPL-3.0-or-later` on every new source file; English, American spelling; no third-party requests, no analytics, no cookies; engine data 0-based, screen 1-based with en-US grouping; notices with the words ERROR / WARNING / NOTE; dark color tokens with contrast ≥ 4.5:1; LF line endings and `git diff --stat` before each commit; one commit per task with test counts and the `Co-Authored-By` line).
- Changed from plan 1: `core/` and `analyses/` may change **only** by (a) new thin `core.api` wrappers named in this plan, and (b) moving a value that `ui/` computes into a UI-free function (design §6.3a). Every such change has native tests; the golden master (`tests/test_golden_master.py`) and the characterization snapshots stay byte-identical; for every move, `tests/test_rendered_menus.py` / `tests/test_terminal_ui.py` prove the terminal output unchanged, extended with the affected view if it is not covered yet.
- The bridge never imports `ui/`. TypeScript never computes a scientific value; it formats, converts 0-based to 1-based, and draws.
- CRISPR code (`analyses/crispr.py`, `ui/crispr_menu.py`, CRISPR tests) is not touched. ViennaRNA is not shipped (owner decision 2026-11-26): the structure view shows exactly "Energy-based folding (ViennaRNA) is available in the desktop/terminal version." and the hairpin screen works.
- Each module offers the terminal menu's entries as views (tabs) and the terminal's parameters as a form with the engine's defaults shown; every result shows KPI cards, its views and `MethodLimits` beside them.
- The session-store patterns of plan 1 are the pattern for every module: per-module run status, the generation counter, `ensure()` with in-flight de-duplication, `hasCurrent(module)`, and the cancel NOTE "Cancelled. Run the analysis again when you are ready." with "Run again".
- Existing suites stay green: Python 722 (+ new), bridge 35 (+ new), `cd web && npm run check && npm run test:unit && npm run test:e2e && npm run test:identity`; CI on GitHub green after the push of each finished plan.
- Locally Playwright runs with `PW_CHANNEL=msedge` and `PYTHON` set to the absolute venv path; never download Chromium.

## Review Focus

1. **A whole genome (4.6 Mb) in the Sequence viewer, RNA and restriction views** → scrolling, motif search and paging stay responsive; no message carries the whole sequence or a whole genome result to the page; a cancelled genome run leaves the app usable. (Tasks 1, 3, 5, 7; e2e `genome-scale.spec.ts` with the cached benchmark genome when present, a generated 1-Mb sequence in CI.)
2. **A selected ORF feeds RNA and Protein; clearing it switches back to the whole record** → the module says which source it analysed ("Selected ORF" / "Selected DNA", the engine's own label), never switches silently, and re-runs when the selection changes. (Tasks 4, 6.)
3. **Coordinates typed or selected by the user** (motif hits, primer target 396–447, a selection dragged in the viewer, a restriction site position) → shown 1-based inclusive, sent to the engine in its own convention, and an ORF/site across the origin of a circular record is handled as the engine handles it. (Tasks 3, 7, 10.)
4. **Inputs the engine refuses** (protein record in RNA/restriction/primer, RNA in a digest, an unknown enzyme name, a target outside the sequence, an empty primer) → the engine's own message as a red ERROR, the session stays usable. (Tasks 4–11.)
5. **The same result in the browser as natively** for every new module → canonical-JSON SHA-256 of each module's pUC19 result in the browser equals the native one. (Task 12.)

---

## File structure

```
web/engine/synapse_bridge/
  session.py            (extended: generic paging, result trimming)
  modules_sequence.py   sequence_window, find_motif
  modules_rna.py        run_rna, rna_structure
  modules_protein.py    run_protein
  modules_restriction.py enzymes, run_digest, run_cloning
  modules_primer.py     run_primers, run_primers_site, analyze_primer
  digests.py            result_digest (identity aid)
web/engine/tests/test_<module>.py
web/src/app/components/ModuleFrame.svelte   tabs + settings form slot + run status + MethodLimits
web/src/app/modules/sequence/  SequenceView.svelte, SequenceViewer.svelte (virtualized), MotifSearch.svelte
web/src/app/modules/rna/        RnaView.svelte + one component per view
web/src/app/modules/protein/    ProteinView.svelte + views
web/src/app/modules/restriction/ RestrictionView.svelte, EnzymePicker.svelte, CutMap.svelte, Gel.svelte, CloningView.svelte
web/src/app/modules/primer/     PrimerView.svelte, PairTable.svelte, SinglePrimer.svelte
web/engine/identity/native_digests.py, web/tests/e2e/identity-modules.spec.ts
docs/superpowers/plans/2026-11-30-web-02-inventory.md   (written by tasks 4, 6, 7, 10)
```

---

### Task 1: Shared foundations for large results and new modules

**Files:**
- Modify: `web/engine/synapse_bridge/session.py`, `web/src/app/state/session.svelte.ts`
- Create: `web/src/app/components/ModuleFrame.svelte`, `web/engine/tests/test_paging.py`, `web/tests/unit/moduleFrame.test.ts`

**Interfaces:**
- Consumes: plan 1's `run`, `ensure`, `hasCurrent`, `statusOf`, `generation`, `page`.
- Produces:
  - Bridge `page(result_id: str, field: str, offset: int, limit: int, fields: list[str] | None = None) -> {"items", "total"}` for any list-valued field of the module's current result (dotted paths allowed, e.g. `"hairpins.candidates"`); `fields` projects each item to those keys (slim table rows). Unknown field → `"input"` error naming it. ORF paging keeps working unchanged.
  - The bridge trims what it owns: on every new run of a module, the session's pipeline keeps only the latest result of that module (`pipeline.results[module]` reduced to one entry by the bridge after `store_result`; `store_result` itself unchanged). Closes the parked plan-1 point "heap grows on repeated genome runs of one record".
  - Store: engine payloads held with `$state.raw`; `run(module, params)` accepts every module id of this plan (`"rna" | "rna_structure" | "protein" | "restriction" | "cloning" | "primer" | "primer_site" | "primer_single" | "motif"`).
  - `ModuleFrame.svelte` props `{tabs: {id, label}[]; current: string; status; view: ResultView | null; onRunAgain}` with slots/snippets `settings`, `kpis`, `body`; shows JobStatus while running, the cancel NOTE + "Run again", ERROR text from the store, and `MethodLimits` beside the body. Overview and ORF modules are not migrated.
- [ ] **Step 1: Write the failing tests**: `test_paging.py` (page a nested field with projection; unknown field → input error; after two RNA runs on one record `len(pipeline.results["rna"]) == 1`); `moduleFrame.test.ts` (tabs switch; cancelled status shows the exact NOTE and "Run again").
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS; whole suites green.
- [ ] **Step 5: Commit** "Generic paging, result trimming and the module frame".

### Task 2: IUPAC motif search in the engine (new core.api wrapper)

**Files:**
- Create: `analyses/_sequence/motif.py`, `tests/test_motif_search.py`
- Modify: `analyses/sequence.py` (export), `core/api.py` (`find_motif`), `docs/METHODS.md` (one section)

**Interfaces:**
- Produces: `core.api.find_motif(record_or_sequence, pattern: str, *, both_strands: bool = True, max_hits: int = 10_000, sequence_type=None) -> AnalysisResult` with module `"motif"` and `data = {"pattern", "pattern_length", "hits": [{"start_0based", "end_0based_inclusive", "start_1_based", "end_1_based", "strand": "+"|"-", "matched"}], "hit_total", "truncated": bool, "wraps_origin_searched": bool}`. Matching uses the restriction module's IUPAC semantics (`analyses._restriction.sites.bases_match`: a sequence symbol matches a pattern symbol when their base sets overlap), so an N in the sequence matches every pattern symbol exactly as restriction-site matching does; minus-strand hits are matches of the reverse complement of the pattern, reported in forward coordinates; on circular records hits spanning the origin are found and reported with `end < start` in 1-based form. Pattern refused (ValueError, message names the bad symbol) when empty or containing a non-IUPAC symbol; RNA patterns read U as T.
- [ ] **Step 1: Write the failing tests** (`test_motif_search.py`): `GAATTC` in pUC19 finds the EcoRI site at the same 0-based position as `api.restriction_digest(pUC19, ["EcoRI"])` reports (compare, do not hard-code); a palindrome is reported once per strand; `RTTN` against a hand-made 20-bp sequence with expected hits written out in the test from first principles; an origin-spanning hit on a circular toy sequence; `max_hits` truncation flag; refusal messages.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS; golden master and characterization unchanged; identity job still 0 unexpected.
- [ ] **Step 5: Commit** "IUPAC motif search with a core.api wrapper".

### Task 3: Sequence tab (virtualized viewer, motif search, selection)

**Files:**
- Create: `web/engine/synapse_bridge/modules_sequence.py`, `web/engine/tests/test_sequence_module.py`, `web/src/app/modules/sequence/SequenceView.svelte`, `SequenceViewer.svelte`, `MotifSearch.svelte`, `web/src/app/modules/sequence/viewer.ts`, `web/tests/unit/viewer.test.ts`, `web/tests/e2e/sequence.spec.ts`
- Modify: `web/src/app/modules.ts` (sidebar: the Sequence tab sits in the "Sequence overview" module as its second tab, per design §7.2 "Overview → Sequence"), `App.svelte`

**Interfaces:**
- Bridge: `sequence_window(start: int, length: int, strand: "+"|"both" = "+") -> {"start", "sequence", "complement"?: str, "total_length"}` (0-based start, `length ≤ 20_000`), `find_motif(pattern, both_strands=True)` → ResultView with hits paged through `page`.
- `viewer.ts`: `lineLayout(totalLength, lineWidth = 60, group = 10)`, `visibleLines(scrollTop, lineHeight, viewportHeight, overscan)`, `selectionToRange(anchor0, focus0) → {start0, end0Inclusive}` and `rangeLabel(start0, end0)` (1-based "1,201–1,260").
- Viewer: renders only visible lines (fetched in windows of ≤ 20,000 bases, cached LRU of 50 windows); ruler with 1-based numbers every line; complementary strand on demand; motif hits highlighted (strand by pattern and label, not color alone); click-drag selection → "Copy" and "Download FASTA" (FASTA header `>{identifier} {start}-{end}`, 1-based) and "Use as primer target" (hands the range to the Primer module, Task 11).
- [ ] **Step 1: Write the failing tests**: `viewer.test.ts` (layout and visible-line math, selection range and label); `test_sequence_module.py` (window bounds, `length > 20000` → input error, complement equals `core` reverse-complement helper); `sequence.spec.ts` (pUC19: line 1 equals the first 60 bases of `data/examples/pUC19.fasta` read by the test, scroll to 2,641 shows that ruler number, motif `GAATTC` → 1 hit shown with its 1-based range, select 396–447 → label `396–447`, FASTA download first line `>{identifier} 396-447`; axe scan).
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Sequence tab: virtualized viewer, IUPAC motif search, selection".

### Task 4: RNA module — inventory and bridge

**Files:**
- Create: `docs/superpowers/plans/2026-11-30-web-02-inventory.md` (RNA section), `web/engine/synapse_bridge/modules_rna.py`, `web/engine/tests/test_rna_module.py`
- Modify (only if the inventory finds UI-computed values): `analyses/rna.py` / `analyses/_rna/*`, `ui/rna_menu.py`, `tests/test_rendered_menus.py`

**Interfaces:**
- Inventory step: list every value `ui/rna_menu.py` prints for the six views ("RNA Overview", "Translation & Codon Analysis", "RNA Features", "Complete RNA Report", "RNA Sequence", "Secondary Structure (ViennaRNA, optional)") with its source: engine field (path in `analyze_rna`'s data) or computed in `ui/` (function, line). Each UI-computed value the web view needs is moved into `analyses/` behind the engine function the terminal already calls, the terminal calls the moved function, and the rendered-menu test proves the screen unchanged.
- Bridge: `run_rna(profile_window=100, profile_step=1)` analyses exactly what the terminal analyses (`pipeline.get_rna_source_dna()`: selected ORF, else selected DNA) with the selected ORF's genetic code when an ORF is selected (as `ui/rna_menu.py` passes it), and returns a ResultView whose data replace large lists (hairpin candidates, profiles, homopolymers) by `{"total", "first": [...≤ 500]}` plus `source_label` ("Selected ORF" / "Selected DNA"); the lists are paged with Task 1's `page`. `rna_structure()` returns the engine's data (`available: False` in Pyodide with its reason) and the hairpin screen.
- [ ] **Step 1: Write the failing tests**: whole `data` minus the reshaped lists equals `to_jsonable(api.analyze_rna(source, genetic_code=…).data)`; with the 861-bp ORF selected the source label is "Selected ORF" and the analysed length is 861; without it "Selected DNA" and 2,686; protein record → input error; paging of hairpin candidates returns the engine's items in order.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS; Python suite, golden, characterization, rendered menus green.
- [ ] **Step 5: Commit** "RNA module: inventory and bridge".

### Task 5: RNA module — views

**Files:**
- Create: `web/src/app/modules/rna/RnaView.svelte`, `RnaOverview.svelte`, `RnaTranslation.svelte`, `RnaFeatures.svelte`, `RnaReport.svelte`, `RnaSequence.svelte`, `RnaStructure.svelte`, `web/tests/e2e/rna.spec.ts`

**Interfaces:**
- Six tabs named as the terminal's entries; settings form (profile window, step) with engine defaults; KPI cards chosen from the engine's overview fields as the terminal's overview shows them; source line "Analysed: Selected ORF (ORF 1, −3, 1,626–2,486)" or "Analysed: Selected DNA (whole record)"; tables paged through `page` with "N of M shown"; the structure tab shows the exact ViennaRNA sentence of the Global Constraints, the engine's reason, and the hairpin screen with the guide's caution text ("The hairpin screen … knows no energies …" — the guide's wording, `docs/USER_GUIDE.md` step 3).
- [ ] **Step 1: Write the failing tests** (`rna.spec.ts`): pUC19, select ORF 1 (861 bp) → RNA shows "Selected ORF" and length 861 nt from the engine; clear the ORF → re-run shows "Selected DNA", 2,686 nt; the structure tab shows the ViennaRNA sentence; cancel during a 1-Mb run → NOTE + Run again; axe scan.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "RNA module: six views".

### Task 6: Protein module

**Files:**
- Create: inventory section "Protein" in `docs/superpowers/plans/2026-11-30-web-02-inventory.md`, `web/engine/synapse_bridge/modules_protein.py`, `web/engine/tests/test_protein_module.py`, `web/src/app/modules/protein/ProteinView.svelte` + views, `web/tests/e2e/protein.spec.ts`
- Modify (only per inventory): `analyses/protein.py` / `analyses/_protein/*`, `ui/protein_menu.py`, rendered-menu tests

**Interfaces:**
- Inventory as in Task 4 for the five views ("Protein Overview", "Translation & Sequence", "Amino Acid Composition", "Physicochemical & Structural Properties", "Complete Protein Report").
- Bridge `run_protein()`: protein record → `api.analyze_protein(record)`; DNA/RNA record with a selected ORF → `api.analyze_protein_from_cds(orf_dict)` (the ORF's own genetic code, initiator read as Met as the guide says); DNA/RNA record without a selected ORF → input error "Select an ORF first: the protein is translated from the selected ORF." (the terminal's equivalent message if it has one — use its wording); ResultView with `source_label`.
- Views: five tabs; the guide's "What the numbers mean" explanations as short help text next to MW, pI, GRAVY, instability index, extinction coefficient (guide step 4 wording).
- [ ] **Step 1: Write the failing tests**: bridge data equal `api.analyze_protein_from_cds(orf)` for ORF 1 (286 aa); protein record path; no-ORF message; e2e: pUC19 → ORF 1 → Protein shows 286 aa and the engine's MW and pI formatted; a protein record from a pasted protein FASTA opens Protein with no error; axe.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Protein module".

### Task 7: Restriction — inventory and bridge

**Files:**
- Create: inventory section "Restriction & cloning", `web/engine/synapse_bridge/modules_restriction.py`, `web/engine/tests/test_restriction_module.py`
- Modify (only per inventory): `analyses/_restriction/*`, `analyses/_cloning/*`, `ui/restriction_menu.py`, `ui/cloning_menu.py`, rendered-menu tests

**Interfaces:**
- Inventory as in Task 4 for "Restriction Overview", "Restriction Map", "Digest & Gel Analysis", "Complete Restriction Report" and the cloning dialog's views (best strategy, top strategies, single enzyme for vector and insert). Gel bands come from the engine (`analyses/_restriction/digest.py:calculate_gel_bands`, `api.py:get_gel_band_prediction`), never from the page.
- Bridge: `enzymes() -> {"type_ii": [...], "type_iis": [...], "database_version"}` from the engine's enzyme database (names, recognition site, cut positions as the engine lists them); `run_digest(enzymes: list[str], topology: str | None = None, include_possible=False)` → `api.restriction_digest` on the selected record with fragments and sites paged; `run_cloning(vector_index: int, insert_index: int, enzymes: list[str] | None = None, top_n=5)` → `api.plan_cloning` with two loaded records (any file).
- [ ] **Step 1: Write the failing tests**: pUC19 `EcoRI,HindIII` circular → two fragments of 51 and 2,635 bp (guide step 5) and data equal `to_jsonable(api.restriction_digest(...).data)`; unknown enzyme → input error with the engine's message; RNA record → input error; cloning with the vector/insert pair of `tests/test_rendered_menus.py` (`VECTOR`, `INSERT`) equals `api.plan_cloning`.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Restriction and cloning: inventory and bridge".

### Task 8: Restriction views (picker, map, digest and gel)

**Files:**
- Create: `web/src/app/modules/restriction/RestrictionView.svelte`, `EnzymePicker.svelte`, `CutMap.svelte`, `Gel.svelte`, `FragmentTable.svelte`, `web/tests/e2e/restriction.spec.ts`

**Interfaces:**
- Module "Restriction & cloning" with tabs "Restriction Overview", "Restriction Map", "Digest & Gel Analysis", "Complete Restriction Report", "Cloning Analysis" (Task 9).
- Enzyme picker: search by name, Type II and Type IIS groups, typed list `EcoRI,HindIII` accepted as in the terminal; topology from the record (changeable, as the terminal asks); map linear or circular (circular records), cut positions 1-based with the engine's cut notation; fragment table (1-based ends, length, ends/overhangs from the engine) and end compatibility as the engine reports it (design §7.4); gel as an SVG lane drawing of the engine's predicted bands with a size ladder only if the engine provides one (otherwise none); Type IIS hint from the guide.
- [ ] **Step 1: Write the failing tests**: e2e pUC19, `EcoRI,HindIII` → fragment table rows 51 and 2,635 bp; map shows two cuts with their 1-based positions from the engine; gel shows two bands labelled with the engine's sizes; axe.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Restriction views: enzyme picker, map, digest and gel".

### Task 9: Cloning view

**Files:**
- Create: `web/src/app/modules/restriction/CloningView.svelte`, `StrategyList.svelte`, `web/tests/e2e/cloning.spec.ts`

**Interfaces:**
- Vector and insert pickers listing all loaded records (any file; DNA only — others shown disabled with the reason); "Find best strategy", "Show top strategies" (top_n from the engine default) and "Select enzyme" as the terminal offers; each strategy with the engine's explanation text, ends and scores; the limitation line from `api.plan_cloning`.
- [ ] **Step 1: Write the failing tests**: e2e with a FASTA file holding the rendered-menu test's `VECTOR` and `INSERT` → best strategy equals the engine's first strategy (enzyme names compared with `api.plan_cloning` natively via a fixture generated in Task 12's script, not typed by hand); axe.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Cloning planner view".

### Task 10: Primer — inventory, wrapper and bridge

**Files:**
- Create: inventory section "Primer", `web/engine/synapse_bridge/modules_primer.py`, `web/engine/tests/test_primer_module.py`
- Modify: `core/api.py` (`analyze_primer`), `tests/test_api.py` or a new `tests/test_api_primer_single.py`; only per inventory: `analyses/_primer/*`, `ui/primer_menu.py`, rendered-menu tests

**Interfaces:**
- New wrapper `core.api.analyze_primer(primer: str, *, config=None) -> AnalysisResult` (module `"primer_single"`) over `analyses.primer.analyze_primer_professional` exactly as `ui/primer_menu.py` `_primer_ui_single_analysis` calls it (design §6.3).
- Bridge: `primer_config_defaults()` (the engine's `ProfessionalPrimerConfig` defaults and conditions: Na⁺ 50 mM, Mg²⁺ 1.5 mM, dNTP 0.2 mM, primer 250 nM, NN model as the guide states — read from the engine); `run_primers(target_start: int, target_end: int, config: dict | None)` → `api.design_primers` (the terminal's target convention: check `_primer_ui_read_target` and convert the user's 1-based inclusive range exactly as it does); `run_primers_site(enzyme, site_start, flank=300, config)` with the site list from `run_digest`; `analyze_primer(sequence, config)`; config dicts validated against the engine's config fields (unknown key → input error naming it).
- [ ] **Step 1: Write the failing tests**: target 396–447 on pUC19 equals `api.design_primers` with the converted target (assert the conversion against the terminal's function on the same input); single-primer wrapper equals the direct `analyze_primer_professional` call; empty primer → input error with the terminal's message ("Primer sequence is empty."); site design for an EcoRI site of pUC19 equals `api.design_primers_for_restriction_site`.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Primer: single-primer wrapper, inventory and bridge".

### Task 11: Primer views

**Files:**
- Create: `web/src/app/modules/primer/PrimerView.svelte`, `PairTable.svelte`, `SitePrimers.svelte`, `SinglePrimer.svelte`, `Conditions.svelte`, `web/tests/e2e/primer.spec.ts`

**Interfaces:**
- Tabs "Design Primers", "Design Primers Around a Restriction Site", "Single Primer Analysis"; target typed as 1-based "start–end" or taken from the Sequence viewer's "Use as primer target"; conditions form (Tm model choice as the terminal offers: nearest-neighbor, Wallace, salt-adjusted; salt and primer concentrations) with engine defaults; ranked pair table with Tm, GC, product size and the engine's screen results (hairpin/dimer as screens, the guide's wording that they are not free energies); site tab lists confirmed sites as the terminal does ("Position a–b SEQ (cut after n)"); binding sites of the top pairs drawn on a small sequence strip from `api.binding_features`.
- [ ] **Step 1: Write the failing tests**: e2e pUC19 target 396–447 → first pair's Tm values equal the engine's (read through `__session`, formatted to the engine's precision); a selection 396–447 made in the viewer fills the target; single primer analysis of the first pair's forward primer shows the same Tm as the pair table; site tab lists the EcoRI site; axe.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Primer views: pairs, restriction-site design, single primer".

### Task 12: Same results in the browser for every new module

**Files:**
- Create: `web/engine/synapse_bridge/digests.py`, `web/engine/identity/native_digests.py`, `web/tests/e2e/identity-modules.spec.ts`
- Modify: `web/package.json` (`pretest:e2e` also writes `web/test-results/native-digests.json`), `.github/workflows/ci.yml` only if a step is needed

**Interfaces:**
- Bridge `result_digest(result_id) -> str`: SHA-256 of `core.report.canonical_json` of the stored `AnalysisResult` without `created_at` and `python_version` (the spike's method).
- `native_digests.py` computes the same digests natively for: pUC19 motif `GAATTC`; RNA of the selected 861-bp ORF and of the whole record; protein of ORF 1; digest `EcoRI,HindIII` circular; cloning of `VECTOR`/`INSERT`; primers 396–447 with defaults; site primers for the first EcoRI site; single primer of the first pair's forward primer.
- `identity-modules.spec.ts` runs each case in the browser and asserts equal digests.
- [ ] **Step 1:** write the spec and the native script → FAIL (no `result_digest`).
- [ ] **Step 2–3:** implement → PASS; the existing identity job still 632 + 4 listed, 0 unexpected.
- [ ] **Step 4: Commit** "Browser results of the new modules equal the native results".

### Task 13: Genome scale, documentation and plan-2 report

**Files:**
- Create: `web/tests/e2e/genome-scale.spec.ts`
- Modify: `docs/ARCHITECTURE.md` §10, `docs/FEATURE_STATUS.md` §19, `docs/CHANGES.md`, `docs/USER_GUIDE.md` (one short note per module that it is in the web app; no new claims), `docs/PHASE11_CONTINUATION.md`

**Interfaces:**
- `genome-scale.spec.ts`: a generated 1-Mb sequence (seeded) in CI, the cached genome `.cache/benchmarks/` locally when present: viewer scroll to the end and back, motif search, RNA run paged, digest with 22 Type II enzymes; records run times in the test output (not asserted beyond a 10-minute ceiling); cancel during the RNA run leaves the app usable. Measured times go into `docs/PHASE11_CONTINUATION.md` with the machine named.
- Docs: numbers only from this plan's runs; what has not happened stated plainly; open points updated (plan-1 points closed by Task 1 removed; new deferred items added).
- [ ] **Step 1:** write the spec → run → measure.
- [ ] **Step 2:** write the docs; run every suite → all pass.
- [ ] **Step 3: Commit** "Document plan 2: modules, genome-scale measurements, open points".
