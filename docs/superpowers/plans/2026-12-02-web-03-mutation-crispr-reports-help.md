# Web plan 3: mutation & variants, CRISPR (Limited), reports & export, help — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The browser app offers Mutation & variants, CRISPR (marked Limited), Reports & export and Help with every terminal entry that the engine's public functions cover, each proven to give the engine's exact results, so that the whole pUC19 tutorial of the user guide (steps 1–7) runs in the browser.

**Architecture:** Same layers as plans 1 and 2: Svelte views → session store → `EngineClient` → worker → `synapse_bridge` → unchanged `core.api` / `core.pipeline` / public `analyses.*` modules. New engine code only as thin, documented `core.api` wrappers named here, or as values moved out of `ui/` (design §6.3a), each with native tests. Large lists and texts stay in the worker and are paged (`page`, `text_window`). The variant workspace is held in the worker and replayed from a log on restore.

**Tech Stack:** as plan 2 (Astro 7, Svelte 5 runes, TypeScript, Vitest, Playwright, Pyodide 314.0.8, Python ≥ 3.10 `unittest`).

**Spec:** `docs/superpowers/specs/2026-11-26-web-app-design.md` (§2, §6.2, §6.3, §6.3a, §6.7, §7.2, §7.4, §9, §11; owner decision O6). State after plan 2, its rulings R0–R21 and open points: `docs/PHASE11_CONTINUATION.md`. Format and per-field bases: `docs/superpowers/plans/2026-11-30-web-02-analysis-modules.md`, `docs/superpowers/plans/2026-11-30-web-02-inventory.md`. Reference behavior: `ui/mutation_menu.py`, `ui/variant_analysis_menu.py`, `ui/variant_check.py`, `ui/crispr_menu.py` (read only), `ui/report.py` `print_pipeline_status`, `synapse_gen/app.py` (`export_report_interactive`, choices 7, 8, R, P), `docs/USER_GUIDE.md` step 7, §6 (7), (8), §7.

**Series:** plan 3 of 5. Plan 4: network worker, literature, BLAST relay and BLAST module (needs the owner's Cloudflare account). Plan 5: public website, documentation pages, legal pages, film, deployment, release 0.3.0.

## Global Constraints

- Everything in plan 2's Global Constraints still holds (licence header `SPDX-License-Identifier: AGPL-3.0-or-later` on every new source file; English, American spelling; no third-party requests, no analytics, no cookies; engine data in its own per-field base, screen 1-based inclusive with en-US grouping; notices with the words ERROR / WARNING / NOTE; dark color tokens, contrast ≥ 4.5:1; LF line endings and `git diff --stat` before each commit; one commit per task with test counts and the `Co-Authored-By` line; the bridge never imports `ui/`; TypeScript never computes a scientific value).
- Plan 2's rulings R1–R21 stay in force; in particular R6 (cancel and restore drop results), R16 (a result is shown only for the exact settings and the hashes of every record it read) and R17 (slow analyses start on a click).
- **CRISPR (owner decision O6, binding):** shown as a module marked "Limited", UI only. `analyses/crispr.py`, `ui/crispr_menu.py` and the CRISPR tests are never edited; no CRISPR or CFD research; no new `core.api` wrapper over CRISPR code. The web uses only `core.api.design_crispr_guides`, `core.api.binding_features` / `cross_check_variants` and read-only constants of `analyses.crispr`. If a safety mechanism stops a CRISPR step: stop, do not retry it, ask the owner.
- `core/` and `analyses/` change only by the wrappers this plan names (`coding_consequences`, `analyze_variants`, `compare_variant_sets`, `export_variants`) and by moves the inventories require. Golden master and characterization snapshots stay byte-identical; every move is proven by the rendered-menu tests.
- Every implementer runs before committing: `python -m unittest discover -s tests -t .`, `python -m unittest discover -s web/engine/tests -t web/engine`, `ruff check .`, `python scripts/ci/pyright_gate.py`, `cd web && npm run check && npm run test:unit`, `PW_CHANNEL=msedge PYTHON=<absolute venv python> npx playwright test` (never download Chromium), `npm run test:identity`. All green; counts go into the commit message.
- Test expectations come from the engine (natively through `web/tests/e2e/native.ts` or a fixture script) or from the user guide, never invented. Before converting a position to 1-based, check that field's base in the engine and record it in the inventory.
- Downloads are made in the page from text the engine returned (Blob + `a[download]`); no file leaves the computer; no network request.
- Work on branch `web/03-mutation-reports` from `main` at `268d740`; one merge at the end; never push or merge without the owner's OK.

## Review Focus

1. **Genome-scale input in the new modules** (CRISPR guide design on the 4.6-Mb genome, a session report that holds a genome RNA result, a VCF with 100,000 records) → each finishes or can be cancelled with the cancel NOTE and the app stays usable; nothing is silently limited; a failure from memory is a red ERROR, not a dead worker. Measured in Task 10; Task 7 pins the report error.
2. **Variant positions and the loaded record** (a contig not in the VCF, REF mismatches, a `chr` prefix, a position beyond the sequence, multiallelic records, a record switch after mapping) → the engine's notes and warnings are shown verbatim, and variants are checked against binding sites only on the record they were mapped onto. Tasks 3, 6.
3. **Reload or cancel in the middle of variant work** (VCF loaded, a variant added, normalized, filtered; then reload or cancel another run) → the workspace comes back by replaying its log in order, or a WARNING says which step could not be restored. Task 3.
4. **Mutation inputs the engine refuses or treats specially** (a protein record, identical sequences, sequences of different length with the selected ORF used as CDS, IUPAC symbols) → the engine's own message or result; identical sequences show 0 mutations, not an error. Tasks 1, 2.
5. **Downloads equal the engine's output** (VCF, TSV, report JSON and Markdown, per-result JSON) → byte-equal to the native engine text for the same session, named as the terminal names them, with no network request while downloading. Tasks 4, 7, 9.

---

## File structure

```
core/api.py                                  coding_consequences, analyze_variants, compare_variant_sets, export_variants
tests/test_api_mutation_variant.py           native tests of the four wrappers
web/engine/synapse_bridge/
  modules_mutation.py   run_mutation, run_coding, mutation_report, mutation_self_test
  modules_variant.py    variant workspace (load, add, normalize, filter, statistics, cohort, compare, export,
                        report, self-test), variants_in_binding_sites, replay log
  modules_crispr.py     crispr_systems, run_crispr
  modules_report.py     pipeline_status, session_report, result_json
  session.py            (extended: variant workspace field, session_state/restore replay)
web/engine/tests/test_mutation_module.py, test_variant_module.py, test_crispr_module.py, test_report_module.py
web/src/app/state/variants.svelte.ts         variant workspace store
web/src/app/modules/mutation/   MutationVariantView.svelte (Mutation | Variant switch), Mutation*.svelte, Variant*.svelte
web/src/app/modules/crispr/     CrisprView.svelte, GuideTable.svelte, LimitedBanner.svelte
web/src/app/modules/shared/     BindingSiteVariants.svelte, download.ts
web/src/app/modules/reports/    ReportsView.svelte, PipelineStatus.svelte
web/src/app/modules/help/       HelpView.svelte, leadIn.ts
web/src/pages/app.astro         (renders docs/USER_GUIDE.md into a <template> at build time)
docs/superpowers/plans/2026-12-02-web-03-inventory.md   (written by tasks 1, 3, 5, 7)
```

---

### Task 1: Mutation — inventory, wrapper and bridge

**Files:**
- Create: inventory section "Mutation" in `docs/superpowers/plans/2026-12-02-web-03-inventory.md`, `web/engine/synapse_bridge/modules_mutation.py`, `web/engine/tests/test_mutation_module.py`, `tests/test_api_mutation_variant.py`
- Modify: `core/api.py`, `web/engine/synapse_bridge/__init__.py` (import), `docs/METHODS.md` only if a method sentence is needed; only per inventory: `analyses/_mutation/*`, `ui/mutation_menu.py`, `tests/test_rendered_menus.py`

**Interfaces:**
- Consumes: `_session._store`, `_keep_result`, `_require_record`, `page`, `text_window`, `_selected_orf_view`; `api.compare_sequences`.
- Inventory: every value of the five entries of `run_mutation_analysis_ui` ("Compare Sequences", "Mutation Statistics", "Coding Consequence Analysis", "Mutation Report", "Run Mutation Self-Test") with its source. Two points it must settle with a test each: (a) whether `api.compare_sequences(...).data.statistics` equals the terminal's recomputation `calculate_mutation_statistics(mutations, reference_length=...)` (line 351) — if not, `run_mutation` applies that same recomputation and the inventory records it; (b) whether `analyses.mutation.build_mutation_report(data, include_alignment=True)` is the text `print_mutation_report(..., include_alignment=True)` prints.
- Produces `core.api.coding_consequences(comparison: AnalysisResult, *, reference_cds: str | None = None, variant_cds: str | None = None, selected_orf: dict | None = None) -> AnalysisResult` (module `"mutation_coding"`): the terminal's choice 3 (lines 496–567) on a deep copy of `comparison.data`, in the same order: with `selected_orf`, `orf_reference_cds(selected_orf, ungapped aligned reference, ungapped aligned variant)` gives the CDS and `cds_source`; when it returns no variant CDS and none is given → `ValueError("Variant length differs from the reference: enter the variant CDS explicitly (ORF coordinates do not carry over).")`; a missing CDS defaults to the ungapped aligned sequence; `annotate_mutations_with_coding_consequences`, `assess_coding_frame`, the notes (`CODING_FRAME_ASSUMPTION`, `"Reference CDS: …"`), `coding_analysis` and the recomputed statistics set as the terminal sets them. `data = {"comparison", "coding", "cds_source", "frame_warnings"}`; `warnings` = `"Coding frame assumption: <w>"` per frame warning; limitations as `compare_sequences`.
- Bridge (`modules_mutation.py`):
  - `run_mutation(reference_index: int, variant_index: int) -> ResultView` over two loaded records (any file; names = description or identifier, as the terminal's header). Protein record → the engine's input error. `mutations` and alignment rows paged; currency per R16 (both record hashes).
  - `run_coding(use_selected_orf: bool = True, reference_cds: str | None = None, variant_cds: str | None = None) -> ResultView`; needs a current mutation result, else input error "Run a sequence comparison first." (terminal NOTE); the selected ORF is used only when the reference is the selected record (terminal: ORF and loaded `dna`).
  - `mutation_report() -> {"result_id", "text": {"total", "first"}}` (rest through `text_window`), `mutation_self_test() -> {"tests": [{"name", "passed"}], "passed", "total"}`.
  - Results stored with `_store`: `"mutation"` on compare, `"mutation_coding"` on coding.
- [ ] **Step 1: Write the failing tests**: `test_api_mutation_variant.py` — `coding_consequences` on records 1 and 3 of `data/examples/dna.fasta` equals a native replay of the terminal's choice-3 calls in order (reference CDS = reference, no ORF); the different-length ORF case raises the exact sentence; `test_mutation_module.py` — `run_mutation(0, 2)` data minus paged fields equals `to_jsonable(api.compare_sequences(...).data)` (plus the inventory's statistics ruling); identical records → `total_mutations == 0`; a pasted record with an IUPAC symbol (R) against record 1 equals the native `api.compare_sequences` result, whatever the engine reports; protein record → input error with the engine's message; `run_coding` before `run_mutation` → the NOTE text; report text equals `build_mutation_report(..., include_alignment=True)`.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS; golden master, characterization, rendered menus green.
- [ ] **Step 5: Commit** "Mutation: coding_consequences wrapper, inventory and bridge".

### Task 2: Mutation — views

**Files:**
- Create: `web/src/app/modules/mutation/MutationVariantView.svelte`, `MutationCompare.svelte`, `MutationStatistics.svelte`, `MutationCoding.svelte`, `MutationReport.svelte`, `SelfTest.svelte`, `web/tests/unit/mutationView.test.ts`, `web/tests/e2e/mutation.spec.ts`
- Modify: `web/src/app/App.svelte` (route `"mutation"`), `web/src/app/state/session.svelte.ts` (`RunModule` gains `"mutation" | "mutation_coding"`)

**Interfaces:**
- `MutationVariantView`: a two-button switch "Mutation Analysis" / "Variant Analysis" (the terminal's first menu), then a `ModuleFrame` per side. Mutation tabs named as the terminal's entries: "Compare Sequences", "Mutation Statistics", "Coding Consequence Analysis", "Mutation Report", "Self-Test".
- Compare: reference picker defaults to the selected record, variant picker lists every loaded nucleotide record (protein records disabled with the reason); KPI cards from the engine (total mutations, alignment identity %, similarity %); mutation table with 1-based position, HGVS c./p. text exactly as the engine writes it (`p.(…)` in parentheses), type; alignment rows from `text_window`.
- Statistics: the terminal's 16 fields with its formats (`ratio` "inf" / "N/A" / 3 decimals, `+d bp`, 2 decimals per kb).
- Coding: "Use the selected ORF as CDS" checkbox (shown only when the reference is the selected record and an ORF is selected), optional CDS text fields, then the terminal's fields (reference/variant protein, counts, frameshift YES/NO, positions); frame warnings as WARNING notices.
- [ ] **Step 1: Write the failing tests**: unit — statistics formatting of inf, null and finite ratios; e2e — load `data/examples/dna.fasta`, reference record 1, variant record 3 → the mutation table's HGVS strings equal the native `api.compare_sequences` result (via `native.ts`); Coding tab shows the native `coding_consequences` missense count; Self-Test shows "N/N tests passed." from the engine; axe scan.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Mutation views: comparison, statistics, coding consequences, report".

### Task 3: Variants — inventory, wrappers and bridge workspace

**Files:**
- Create: inventory section "Variant", `web/engine/synapse_bridge/modules_variant.py`, `web/engine/tests/test_variant_module.py`
- Modify: `core/api.py`, `tests/test_api_mutation_variant.py`, `web/engine/synapse_bridge/session.py` (`Session.variant_set`, `session_state`, `restore`), `docs/superpowers/specs/project-file.schema.json` (optional `session.variant_set`), `web/src/app/persistence/projectFile.ts` (`SessionState.variant_set?`), `web/tests/unit/projectFile.test.ts`; only per inventory: `analyses/_variant/*`, `ui/variant_analysis_menu.py`, rendered-menu tests

**Interfaces:**
- Inventory: the twelve entries of `run_variant_analysis_ui` with each value's source; the terminal's call order per entry (lines 214–425) is the bridge's call order.
- New wrappers: `core.api.analyze_variants(variants, *, name: str = "Variant Analysis") -> AnalysisResult` (module `"variant"`, over `analyses.variant_analysis.analyze_variants`); `core.api.compare_variant_sets(left, right) -> AnalysisResult` (module `"variant_comparison"`); `core.api.export_variants(variants, fmt: "vcf" | "tsv", *, metadata=(), sample_names=()) -> str` (`variants_to_vcf` text / `variants_to_tsv`; unknown format → `ValueError`).
- Bridge workspace `session.variant_set = {"variants", "metadata", "samples", "filtered", "log"}`; every call below appends `{op, args}` to `log` on success; each returns the refreshed `analyze_variants` ResultView (name `f"Variant Analysis - {header}"`, as `run_mutation_variant_ui` passes it) plus its own fields:
  - `variants_load(filename: str, text: str, split_multiallelic: bool = True)`: text written to the in-memory file system, `parse_vcf_file(path, split_multiallelic=…, skipped=…)`; `.vcf.gz` → input error "Unzip the .vcf.gz file first; the web app reads uncompressed VCF text."; reference-only records → the terminal's NOTE.
  - `variants_add(chromosome: str, position: int, reference: str, alternative: str, quality: float | None = None)` (the terminal's `_prompt_variant` fields; `filter_status="UNFILTERED"`).
  - `variants_normalize(contig: str | None)`: `None` → trim only; a contig not in the VCF → NOTE "Contig '<c>' is not in the VCF; no mapping used." and trim only (as the terminal); otherwise REF check against the selected record's pipeline sequence, `normalize_variants`, `set_mapped_variants(contig, …)` on the pipeline context; returns `{"reference_check": {"checked", "mismatched", "not_checked"} | None, "with_reference", "without_reference", "mapped_contig"}`.
  - `variants_filter(criteria: dict)`: keys are `VariantFilter` fields (unknown key → input error naming it) → `api.filter_variants`; `filtered` kept.
  - `variants_statistics()`, `variants_cohort()`, `variants_compare(filename: str, text: str)`, `variants_export(fmt) -> {"filename": "synapse_variants.vcf" | "synapse_variants.tsv", "text"}`, `variants_report() -> text of build_variant_report(result, max_variants=100)` (paged), `variants_self_test()`.
  - Any call with no variants loaded → input error "No variants loaded." (terminal NOTE).
- Persistence: `session_state()` adds `"variant_set": {"log": [...]}` (optional in the project-file schema, so older files still open; the log holds the VCF texts, which stay on the computer like the sequence texts); `restore` replays the log after the records and the selected record; a failing step stops the replay with WARNING "The variant set could not be fully restored (step N: <op>)."; a record switch keeps the workspace but the new pipeline has no mapped variants (as the terminal's new sequence).
- [ ] **Step 1: Write the failing tests**: wrappers equal the direct engine calls; `variants_load` of `analyses/test_variants.vcf` → data equal `to_jsonable(api.analyze_variants(parse_vcf_file(...)[0], name=…).data)`; normalize against the selected record with a contig name in the VCF reports the engine's REF check counts and sets `pipeline.context.mapped_variants`; unknown filter key → input error; export text equals `api.export_variants`; `.vcf.gz` refusal; restore of a log (load, add, normalize, filter) gives the same workspace digest as before; a log step that fails gives the WARNING; `projectFile.test.ts` round-trips a session with and without `variant_set`.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Variants: wrappers, inventory and the bridge workspace with replay".

### Task 4: Variants — views and downloads

**Files:**
- Create: `web/src/app/state/variants.svelte.ts`, `web/src/app/modules/mutation/VariantInput.svelte`, `VariantNormalize.svelte`, `VariantFilter.svelte`, `VariantStatistics.svelte`, `VariantCompare.svelte`, `VariantCohort.svelte`, `VariantExport.svelte`, `web/src/app/modules/shared/download.ts`, `web/tests/unit/variants.test.ts`, `web/tests/e2e/variants.spec.ts`
- Modify: `MutationVariantView.svelte`; `web/src/app/persistence/autosave.ts` only if the saved state does not already carry `session_state()` whole (then the variant log travels with it)

**Interfaces:**
- `download.ts`: `downloadText(filename: string, text: string, mime: string): void` (Blob URL, revoked after the click).
- Store `variants`: `{count, filteredCount, view: ResultView | null, status, mappedContig}`, one method per bridge call, the plan-1 generation counter and cancel NOTE pattern.
- Tabs grouped as the terminal's menu: "Load VCF" (file picker and paste box, split-multiallelic checkbox) and "Add Variant Manually"; "Normalize Variants" (contig select from the VCF's contigs, "None: trim only"); "Filter Variants" (form of the `VariantFilter` fields with the engine's defaults); "Variant Statistics" (the terminal's 17 fields and formats); "Analyze Variants" and "Full Variant Report"; "Compare Variant Sets" (second VCF by file or paste; left, right, shared, Jaccard 4 decimals, only-in lists); "Cohort / Sample Analysis"; "Export VCF" / "Export TSV"; "Self-Test".
- [ ] **Step 1: Write the failing tests**: unit — statistics formats (`.` for missing, 2 and 5 decimals, `inf`); `downloadText` creates and revokes one URL; e2e — load `analyses/test_variants.vcf` → statistics equal the native engine's; Export VCF downloads `synapse_variants.vcf` whose text equals the native `api.export_variants`; no request to another origin during load and export (plan 1's privacy check); reload the page → variant count and filter view come back; axe scan.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Variant views: load, normalize, filter, statistics, compare, cohort, export".

### Task 5: CRISPR (Limited) — inventory, bridge and views

Dispatch to a Sonnet implementer and reviewer (plan 2 lesson). On a safety stop: stop, nothing retried, ask the owner.

**Files:**
- Create: inventory section "CRISPR" (read-only look at `ui/crispr_menu.py`), `web/engine/synapse_bridge/modules_crispr.py`, `web/engine/tests/test_crispr_module.py`, `web/src/app/modules/crispr/CrisprView.svelte`, `GuideTable.svelte`, `LimitedBanner.svelte`, `web/tests/e2e/crispr.spec.ts`
- Modify: `App.svelte` (route `"crispr"`), `session.svelte.ts` (`RunModule` gains `"crispr"`)

**Interfaces:**
- Inventory: the thirteen terminal entries, each marked "shown from `api.design_crispr_guides` data" or "terminal only"; the read-only constant of `analyses.crispr` that lists the systems; which `DesignResult` fields the views show and each position field's base.
- Bridge: `crispr_systems() -> {"systems": [...]}` (names and the engine's descriptions from that constant); `run_crispr(system: str = "SpCas9", use_selected_orf: bool = False) -> ResultView` → `api.design_crispr_guides(selected record, system=system, selected_orf=<raw selected ORF or None>)`; candidates paged; RNA/protein → the engine's input error; currency per R16.
- Views: `LimitedBanner` above every result, exact text "Limited: CRISPR guide design here has no CFD score and no genome-wide off-target search; the off-target search covers only this sequence. Validate guides experimentally."; tabs "Target Discovery" (system select, region "Whole record" / "Selected ORF", Run button per R17) and "Guide Analysis & Ranking" (candidate table with the engine's fields, 1-based positions, no score the engine does not return); a list "In the terminal version" naming the terminal-only entries with their terminal names; `MethodLimits` shows the engine's limitation line.
- [ ] **Step 1: Write the failing tests**: bridge data minus paged fields equal `to_jsonable(api.design_crispr_guides(pUC19, system="SpCas9").data)`; ORF-restricted run equals the native call with the selected ORF; RNA record → input error; e2e — pUC19, SpCas9 → the first candidate's sequence and 1-based position equal the native result; banner text exact; axe scan.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS; `git diff --stat main -- analyses/crispr.py ui/crispr_menu.py tests/*crispr*` is empty.
- [ ] **Step 5: Commit** "CRISPR (Limited): bridge and views over design_crispr_guides".

### Task 6: Variants in binding sites (primer and CRISPR)

**Files:**
- Modify: `modules_variant.py`, `test_variant_module.py`, `web/src/app/modules/primer/PrimerView.svelte`, `CrisprView.svelte`
- Create: `web/src/app/modules/shared/BindingSiteVariants.svelte`, `web/tests/e2e/binding-variants.spec.ts`

**Interfaces:**
- Bridge `variants_in_binding_sites(result_id: str, top_n: int = 5) -> dict | None`: as `ui/variant_check.py` `print_variant_check` — `pipeline.context.variants_for_sequence(<the design's sequence>)`; `None` when there is no mapping for it; else `api.cross_check_variants(result, mapping["variants"], chromosome=mapping["contig"], top_n=top_n)` → `{"contig", "variants_on_contig", "designs_checked": "top 5 primer pairs" | "top 5 guides", "findings": [{feature, position, reference, alternative, severity, region}]}`. Applied where the terminal applies it (inventory names the call sites).
- `BindingSiteVariants.svelte`: section "Variants in binding sites", the terminal's NOTE "No variant lies in a binding site of these designs." or the table and its WARNING sentence verbatim.
- [ ] **Step 1: Write the failing tests**: bridge — a VCF whose contig is mapped onto pUC19 with one variant inside the first primer pair's 3' window → findings equal `api.cross_check_variants`; after a record switch → `None`; e2e — the primer tab shows the section with the engine's severity; axe.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Variants in primer and guide binding sites".

### Task 7: Reports & export

**Files:**
- Create: inventory section "Reports", `web/engine/synapse_bridge/modules_report.py`, `web/engine/tests/test_report_module.py`, `web/src/app/modules/reports/ReportsView.svelte`, `PipelineStatus.svelte`, `web/tests/e2e/reports.spec.ts`, `web/tests/e2e/tutorial.spec.ts`
- Modify: `web/src/app/components/MethodLimits.svelte` ("Download result (JSON)"), `App.svelte` (route `"reports"`); only per inventory: bridge modules that must set `rna_source` / `protein_source`

**Interfaces:**
- Inventory: every field of `PipelineContext.status_report()` after the tutorial's steps in the terminal versus the bridge; where the bridge leaves `rna_source` or `protein_source` empty (it stores through `store_result`; the continuation file's open point), the bridge sets them as the terminal's path sets them. `source_path` is the loaded file name.
- Bridge: `pipeline_status() -> status_report()`; `session_report(fmt: "json" | "md") -> {"filename": "synapse_report_<YYYYMMDD_HHMMSS>.<json|md>", "text"}` with JSON text exactly `json.dumps(build_analysis_report(pipeline), indent=2, ensure_ascii=False, sort_keys=False) + "\n"` and Markdown `report_to_markdown(report)` (as `export_analysis_report`); `result_json(result_id) -> {"filename": "synapse_<module>_<YYYYMMDD_HHMMSS>.json", "text"}` = `build_analysis_report` over a context holding only that result (same input section, no change to `core/report.py`). `MemoryError` → input error "The report is too large for this browser's memory; the terminal version can write it."
- View: module "Reports & export" with tabs "Session Status" (the terminal's "Pipeline status": Current Sequence fields, SHA-256 first 16 characters + "...", Analysis Status rows "COMPLETED (N stored)" / "NOT RUN") and "Export Report" (the terminal's note "Report of all results stored in this session; use .json (complete) or .md (summary).", JSON and Markdown buttons, Markdown preview); the guide's disclaimer as written by the engine.
- [ ] **Step 1: Write the failing tests**: bridge — after overview, ORF select, RNA, protein, digest and primers on pUC19, `session_report("json")` minus `generated_at`, `software.python_version`, `software.platform` and each `created_at` equals the native report of the same `core.api` calls stored in a native pipeline; status equals the native status (with the file name as `source_path`); `MemoryError` raised by a stub → the exact message; e2e `tutorial.spec.ts` — guide steps 1–7 on pUC19 in one session (step 6 with target 380–480, R20), the Markdown download lists those analyses; `reports.spec.ts` — per-result JSON download of the protein result; no request to another origin; axe.
- [ ] **Step 2–4:** inventory written; run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Reports and export: session status, JSON and Markdown report, per-result JSON".

### Task 8: Help (the user guide inside the app)

**Files:**
- Create: `web/src/app/modules/help/HelpView.svelte`, `web/src/app/modules/help/leadIn.ts`, `web/tests/unit/help.test.ts`, `web/tests/e2e/help.spec.ts`
- Modify: `web/src/pages/app.astro` (renders `docs/USER_GUIDE.md` at build time into `<template id="user-guide">`), `App.svelte` (route `"help"`), `web/astro.config.*` only if Vite needs `server.fs.allow` for `../docs`

**Interfaces:**
- The guide is the repository's `docs/USER_GUIDE.md` rendered by Astro's own Markdown at build time (no copy, no new dependency, no runtime fetch). `HelpView` clones the template, builds a table of contents from the `h2` headings, rewrites relative links to other repository files to `https://github.com/SynapseBio19/synapse/blob/main/<path>` (opened in a new tab with `rel="noopener"`), keeps in-page anchors.
- `leadIn.ts` exports `HELP_LEAD_IN`, shown above the guide as a NOTE: "This guide was written for the terminal version. In the web app the modules are in the sidebar. The web app does not offer local BLAST, energy-based RNA folding (ViennaRNA) or the AI Experiment Planner, and CRISPR is marked Limited. BLAST and literature search are not yet in the web app."
- [ ] **Step 1: Write the failing tests**: unit — link rewriting (`METHODS.md` → `…/blob/main/docs/METHODS.md`, `../README.md` → `…/blob/main/README.md`, `#step-7-report` unchanged); e2e — Help shows "Synapse user guide", the lead-in, a table of contents entry "5. Tutorial: the plasmid pUC19 from start to report" that scrolls to its heading; opening Help makes no network request; axe.
- [ ] **Step 2–4:** run → FAIL, implement, run → PASS.
- [ ] **Step 5: Commit** "Help: the user guide inside the app".

### Task 9: Same results in the browser for the new modules

**Files:**
- Modify: `web/engine/identity/native_digests.py`, `web/tests/e2e/identity-modules.spec.ts`

**Interfaces:**
- Consumes: plan 2's `result_digest(result_id)`; Task 7's `session_report`; Task 3's `variants_export`.
- New native cases, each compared with the browser by digest: mutation `dna.fasta` records 1 vs 3; `coding_consequences` on it; `analyze_variants` of `analyses/test_variants.vcf`; `compare_variant_sets` of `test_variants.vcf` vs `test_export.vcf`; SpCas9 guides on pUC19; SHA-256 of the exported VCF and TSV texts; SHA-256 of the session report JSON of the Task 7 sequence with the volatile fields removed.
- [ ] **Step 1:** add the cases → run → FAIL where the browser side is missing.
- [ ] **Step 2–3:** complete → PASS; identity job still 632 + 4 listed, 0 unexpected.
- [ ] **Step 4: Commit** "Browser results of mutation, variants, CRISPR and reports equal the native results".

### Task 10: Genome scale, documentation and the plan-3 report

**Files:**
- Modify: `web/tests/e2e/genome-scale.spec.ts`, `docs/ARCHITECTURE.md` §10, `docs/FEATURE_STATUS.md`, `docs/CHANGES.md`, `docs/USER_GUIDE.md` (one "*Web app:*" note each for modules 7 and 8 and §7; no new claims), `docs/PHASE11_CONTINUATION.md`

**Interfaces:**
- `genome-scale.spec.ts` gains: CRISPR SpCas9 on the genome input; the session report (JSON) after the existing steps; a generated VCF of 100,000 records loaded and its statistics. Times printed, 10-minute ceiling per step. A step that does not finish is recorded, stays cancelable, and is reported to the owner; no size limit is added without the owner's decision (design §6.7).
- Docs: numbers only from this plan's runs; what has not happened stated plainly; plan 3 rulings and open points added; the CRISPR sentence corrected to "shown as Limited (UI only; CRISPR code untouched)".
- [ ] **Step 1:** extend the spec → run → measure (locally with the cached genome, once with `GENOME_SCALE_INPUT=generated`).
- [ ] **Step 2:** write the docs; run every suite → all pass.
- [ ] **Step 3: Commit** "Document plan 3: modules, genome-scale measurements, open points".
