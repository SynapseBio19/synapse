# Feature verification matrix

State as of the Phase 6 initial audit, 2026-10-30, commit `0c48a96`,
updated through 2026-11-13 (the completion run; `docs/CHANGES.md`). Since
P2-2 (2026-11-12) the dialog functions named in this matrix live in
`ui/<module>_menu.py`; the science functions stay in `analyses/<module>.py`.
Function names did not change. A finding marked
corrected names the date; the evidence is in `docs/CHANGES.md` and
`docs/PHASE6_PROGRESS.md`.
Menu numbers are those of the code at the end of Stage F (2026-11-03);
the line and definition counts in the section headings are those of the
initial audit (non-blank lines at `0c48a96`).
Companion to `docs/PHASE6_INITIAL_AUDIT.md`, which holds the evidence for
every defect referenced here as `D…` (confirmed) or `S…` (suspected).

The audit itself modified no application source file; later rows record
the corrections made since.

## Status vocabulary

| Status | Meaning |
|---|---|
| **Implemented** | The code exists and is reachable. Says nothing about correctness. |
| **Execution-tested** | Actually run in this audit or by an automated test, with its output inspected. |
| **Integration-tested** | Exercised together with at least one dependent module, including the hand-over of data. |
| **Independently validated** | Compared against an external reference implementation or a published worked example. Only used where that comparison was really performed. |
| **Partially implemented** | Some advertised part is missing; the missing part is named. |
| **Not implemented** | Advertised somewhere (menu, docs, config) but absent. |
| **Blocked by external dependency** | Cannot be completed or verified here; the blocker is named. |
| **Not applicable** | The column does not apply to this item. |

"Reachable" in the execution column means the menu entry dispatches to real
code that was read, but the interactive path itself was not driven by
simulated keystrokes (see audit §11.5).

## Summary

| | Count |
|---|---|
| Analysis modules | 13 (`analyses/rna_structure.py` added 2026-11-13) |
| Core modules | 10 (`core/alphabets.py` and `core/textformat.py` added in Phase 6) |
| Shared UI module | 1 (`ui/style.py`, added in Stage F), plus 11 dialog modules `ui/<module>_menu.py` and `ui/variant_check.py` (P2-2, T12) |
| Support modules (`fileio`, `ui`, `data`) | 8 |
| Functions and classes | 1,244 in `analyses/`, `core/`, `ui/`, `fileio/`, `data/` (all nesting levels, counted 2026-11-17); this table inventories them by feature, 271 rows |
| Main-menu entries | 15 |
| Sub-menu entries inventoried | 78 |
| Automated tests | 811 Python tests run on 3.14.6, all pass (5 skipped; 2026-12-26, web plan 5 after its final fix wave), plus 407 bridge tests (`web/engine/tests`), 720 Vitest unit tests, 114 tests of the built site, 31 relay tests and 219 Playwright tests in Edge; 808 Python tests on 2026-12-08 (web plan 4); 791 Python tests on 2026-12-02 (web plan 3); the last full run on both Pythons was 659 (2026-11-19, Phase 9; coverage 85.0 %). Skipped on 3.14.6 only the opt-in benchmark and the four opt-in refseq_rna searches; primer3-py and ViennaRNA comparisons ran (Smart App Control off since 2026-11-19). 608 in Phase 8, 601 at the end of Phase 7.1. 565 at the end of Phase 7 (2026-11-17; 516 at its start). 356 at the end of Stage F (2026-11-03), 421 on 2026-11-11, 463 on 2026-11-13. The suite also passes on Python 3.10.11 (452 tests on 2026-11-12, `docs/TOOL_AND_DATA_LEDGER.md`). Line coverage: `docs/TEST_COVERAGE.md`. The count at the end of Stage 4 was 283. |
| Module self-tests | 12 suites, all passing (literature 64, mutation 44, BLAST 33, CRISPR 28, variant 27, others aggregated) |
| Golden-master scenarios | 12 |
| Confirmed defects | 25 (D1–D25), all corrected with a regression test (D1–D19 by 2026-11-03, D20–D25 in the completion run 2026-11-12/13; `docs/PHASE6_FINAL_REPORT.md`, section D) |
| Suspected / unverified concerns | 14 at the audit (S1–S14); S15–S24 recorded since |
| External validations | 24 recorded in §17 (8 in the initial audit, the rest from 2026-11-02 to 2026-11-17) |
| Features advertised but not implemented | 1 (`[11] AI Experiment Planner`, labeled "Coming Soon": planned, not available, runs nothing; owner decision 2026-11-13) |

---

## 1. Main menu — `main.py`, `ui/menu.py`

| # | Feature | Function | Implementation | Execution | Integration | Validation | Notes |
|---|---|---|---|---|---|---|---|
| — | Load FASTA/GenBank file | `main.choose_sequence_file`, `fileio.loader.load_sequences` | Implemented | Execution-tested | Integration-tested | Not applicable | Rejects empty and header-less files; content-sniffs, ignores extension. **D14 corrected 2026-10-31**: each record is classified by `core.alphabets`; a record whose type the letters cannot decide is not guessed, the user declares it. |
| — | Sequence selection, `[F]` load another file | `ui.menu.select_gene` | Implemented | Execution-tested | Integration-tested | Not applicable | Shows length and topology. `examples/dna.fasta` = 14 records. |
| — | Sequence-type gate | `main.resolve_sequence_type`, `core.validation.validate_dna`, `get_dna_errors` | Implemented | Execution-tested | Integration-tested | Not applicable | Type from `core.alphabets`; undetermined records are declared by the user; RNA analyzed in the DNA alphabet with a note (**D13**, **D14-F4/F5** corrected 2026-10-31). |
| 1 | Sequence Overview | `analyses.sequence.*` (15 functions called from `main.py`) | Implemented | Execution-tested | Integration-tested | Not applicable | Self-test passes. Stored in the pipeline. |
| 2 | ORF Analysis | `analyses.orf.run_orf_analysis_ui` | Implemented | Execution-tested | Integration-tested | Independently validated (genetic codes, coordinates) | See §3. |
| 3 | RNA Analysis | `analyses.rna.run_rna_analysis_ui` | Implemented | Execution-tested | Integration-tested | Not applicable | Selected-ORF vs whole-sequence rule confirmed intact. |
| 4 | Protein Analysis | `ui.protein_menu.run_protein_analysis_from_orf` | Implemented | Execution-tested (`main.py` smoke test, in a subprocess that line coverage does not follow) | Integration-tested | Independently validated (ProtParam) | Requires a selected ORF by design; no silent whole-sequence fallback. The dialog moved to `ui/` in P2-2. |
| — | Protein record menu | `main.run_protein_record`, `analyses.protein.run_protein_analysis_from_record` | Implemented | Execution-tested | Integration-tested | Not applicable | Protein FASTA/GenPept records: protein analysis, BLAST (protein query), report (D14, 2026-10-31). X/B/Z/J/U/O keep their positions (**D14-F6** corrected 2026-10-31). |
| 5 | Restriction & Cloning | `analyses.restriction.run_restriction_cloning_ui` | Implemented | Execution-tested | Integration-tested | Independently validated (digests, circular map) | D3/D4/D5 corrected 2026-10-31. Open: **S17**, **S18**. |
| 6 | Primer Design | `analyses.primer.run_primer_analysis_ui` | Implemented | Execution-tested | Integration-tested | Independently validated (primer3-py) | **D16 corrected 2026-10-31**: one definition per name; superseded generations removed after a reachability review. Tm agrees with primer3-py within 0.0032 °C over 2,916 comparisons. |
| 7 | Mutation & Variant Analysis | `analyses.mutation.run_mutation_variant_ui` | Implemented | Execution-tested | Integration-tested | Normalization compared with bcftools' published outputs (2026-11-13) | **D12** in the variant branch — corrected 2026-10-31 (Phase 6 Tier 1). |
| 8 | CRISPR Guide Design | `analyses.crispr.crispr_menu` | Partially implemented | Execution-tested | Integration-tested | Not applicable | **D8, D9, D10 corrected 2026-10-31** (cut site, on-target exclusion, configuration fields). Partial because CFD scoring and genome-wide off-target search are absent by design. |
| 9 | BLAST Search | `analyses.blast.blast_menu` | Implemented | Execution-tested | Integration-tested | Independently validated (real BLAST+ run) | **D6, D7 corrected 2026-10-31**: programmatic local BLAST by database path; the stale artifact is labeled legacy. |
| 10 | Literature Search | `ui.literature_menu.main`, `_interactive_menu` | Implemented | Execution-tested (dialog with stubbed providers, `test_dialog_paths`) | Integration-tested | Live-checked once (2026-11-12, neutral query) | **S11** resolved by the live check (verified 2026-11-17, Phase 7). |
| 11 | **AI Experiment Planner** | — | **Not implemented (COMING SOON)** | Not applicable | Not applicable | Not applicable | Intentionally deferred (P3-1). D15 (2026-10-31) relabeled the entry "not implemented"; on 2026-11-13 the owner decided it stays **Coming Soon**. The entry says the feature is planned, not yet available, and that nothing is run or stored (`PlannerPlaceholderTests`). Not counted as a completed module. |
| P | Pipeline Status & Stored Results | `core.pipeline.PipelineContext.status_report`, `ui.report.print_pipeline_status` | Implemented | Execution-tested | Integration-tested | Not applicable | **D19 corrected 2026-10-31**: `completed` has a fixed shape. |
| R | Export Analysis Report (JSON/Markdown) | `core.report.export_analysis_report` | Implemented | Execution-tested | Integration-tested | Not applicable | Rejects suffixes other than `.json`/`.md`. **S8 corrected 2026-10-31**: a failing `to_dict()` is logged. Since 2026-11-02 a result's own warnings reach the summary. |
| S | Select Another Sequence | `main.py` loop | Implemented | Execution-tested | Not applicable | Not applicable | |
| 0 | Exit | `main.py` | Implemented | Execution-tested | Not applicable | Not applicable | **D17 corrected 2026-11-01**: `[0]` means Back, Cancel or Exit (main menu only), enforced by `tests/test_terminal_ui.py`. |

---

## 2. Sequence analysis — `analyses/sequence.py`

| Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|
| Nucleotide counts, percentages | `count_nucleotides`, `calculate_nucleotide_percentages` | Implemented | Execution-tested | Not applicable | |
| Ambiguous-base counting | `count_ambiguous_bases` | Implemented | Execution-tested | Not applicable | |
| GC / AT content, content ranges | `calculate_gc_content`, `calculate_at_content`, `calculate_dna_content_ranges` | Implemented | Execution-tested | Not applicable | |
| GC / AT skew | `calculate_gc_skew`, `calculate_at_skew` | Implemented | Execution-tested | Not applicable | |
| GC and complexity profiles | `calculate_gc_content_profile`, `calculate_complexity_profile`, `calculate_profile_statistics` | Implemented | Execution-tested | Not applicable | Window/step parameterized via `core.api`. |
| Sequence complexity | `calculate_sequence_complexity` | Implemented | Execution-tested | Not applicable | Normalized Shannon entropy of A/C/G/T composition; defined in `METHODS.md` with its limit (it does not detect repeats). P2-5: the name is kept, the meaning is now stated (2026-11-02). |
| Homopolymer detection | `find_homopolymers` | Implemented | Execution-tested | Not applicable | |
| CpG analysis and islands | `analyze_cpg`, `find_cpg_islands` | Implemented | Execution-tested | Not applicable | P2-6 sliding-count optimization deferred. |
| Molecular weight (DNA) | `calculate_dna_molecular_weight`, `calculate_average_dna_molecular_weight` | Implemented | Execution-tested | Not applicable | |
| Quality assessment | `analyze_sequence_quality` | Implemented | Execution-tested | Not applicable | |
| Complement / reverse complement | `get_complement`, `get_reverse_complement` | Implemented | Execution-tested | Independently validated | Agrees with Biopython on IUPAC symbols. |
| Interpretation text, summary | `create_sequence_interpretation`, `create_sequence_summary` | Implemented | Execution-tested | Not applicable | |
| Unified analysis | `analyze_sequence` | Implemented | Execution-tested | Not applicable | Entry point for `core.api.sequence_overview`. |
| Self-test | `run_sequence_self_test` | Implemented | Execution-tested | Not applicable | All pass. |

Test coverage: **2 test references** — the thinnest coverage of any module
relative to its use (every session runs it).

---

## 3. ORF analysis — `analyses/orf.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| 1 | ORF Discovery | `find_orfs`, `analyze_orfs`, `analyze_orfs_enhanced` | Implemented | Execution-tested | Independently validated (codes, coordinates; NCBI ORFfinder 2026-11-13) | Both strands, 3 frames each. All 69 ORFfinder ORFs on pUC19 (code 11, four settings) identical; ORFfinder's minimal length excludes the stop codon (`test_orffinder_reference`). |
| 2 | ORF Candidates | `print_orf_candidates`, `print_orf_candidate_details` | Implemented | Execution-tested (`test_dialog_paths`) | Not applicable | (verified 2026-11-17, Phase 7) |
| 3 | Compare ORFs | `compare_orf_candidates`, `print_orf_comparison_table` | Implemented | Execution-tested | Not applicable | Rows carry `heuristic_score` and `heuristic_classification` (**D18 corrected 2026-11-02**). |
| 4 | ORF Relationships | `analyze_orf_relationships` | Implemented | Execution-tested | Not applicable | Overlap/nesting by coordinates only, correctly disclaimed. |
| 5 | Select ORF | `select_orf`, `analyze_selected_orf` | Implemented | Integration-tested | Not applicable | Hands over to RNA, protein, CRISPR, BLAST. |
| 6.1 | Minimum ORF length | `_orf_settings_menu` | Implemented | Execution-tested | Not applicable | Default 75 nt incl. stop; any value ≥ 3. |
| 6.2 | Start-codon policy | `start_codons_for`, `resolve_start_codons` | Implemented | Execution-tested | Independently validated | `atg_only`, `atg_and_alternative`, `table_starts`. |
| 6.3 | Nested ORFs | `_keep_longest_per_stop` | Implemented | Execution-tested | Not applicable | **S2 not a defect** (verified by execution 2026-10-31): nested minus-strand ORFs share frame and 3' end and collapse correctly. |
| 6.4 | Ranking | `_orf_sort_key`, `rank_orf_candidates` | Implemented | Execution-tested | Not applicable | `length` (default) or `heuristic`. |
| 6.5 | Partial ORFs | `find_orfs(include_partial=, include_5prime_partial=)` | Implemented | Execution-tested | Not applicable | 3′-partial (missing stop) by default; 5′-partial (missing start, and missing both) on request since 2026-11-11 (P1-9). The first codon of a 5′-partial ORF is never read as initiator Met. `test_orf_partial_circular.py`. |
| 6.6 | Genetic code | `codon_table_for` | Implemented | Execution-tested | Independently validated | All 27 NCBI codes (gc.prt 4.6, since 2026-11-19; 1, 2, 4 and 11 before), each table checked against NCBI's file and `Bio.Data.CodonTable` (`tests/test_genetic_codes_ncbi.py`). Context-dependent codons of codes 27, 28, 31 end ORFs and decode as NCBI's amino acid inside. |
| 6.7/6.8 | Restore Synapse / legacy settings | `LEGACY_ORF_SETTINGS` | Implemented | Execution-tested | Not applicable | Golden-master proves legacy equivalence. |
| — | Start-codon classification | `classify_start_codon` | Implemented | Execution-tested | Not applicable | |
| — | Ambiguity analysis | `analyze_orf_ambiguity` | Implemented | Execution-tested | Not applicable | Deterministic vs uncertain codons separated. |
| — | Codon usage, diversity, GC3 | `analyze_codon_usage`, `calculate_codon_diversity` | Implemented | Execution-tested | Not applicable | |
| — | Kozak context | `analyze_kozak_context` | Implemented | Execution-tested | Not applicable | **S1 not a defect** (verified 2026-10-31): the reverse-complement frame is the biologically correct one. Simplified 3-position heuristic. |
| — | Shine–Dalgarno screen | `analyze_shine_dalgarno` | Implemented | Execution-tested | Not applicable | Fixed motif list, no energy model. |
| — | CDS quality, heuristic score | `calculate_cds_quality`, `calculate_orf_heuristic_score` | Implemented | Execution-tested | Not applicable | **D18 corrected 2026-11-02**: stored as `orf["heuristic_score"]`; `calculate_orf_confidence` remains as an alias of the former name. A ranking aid, not a probability. |
| — | ORF density, frame statistics | `calculate_orf_density`, `calculate_frame_statistics` | Implemented | Execution-tested | Not applicable | |
| — | ORF translation | `translate_orf_sequence`, `initiation_codons`, `is_initiation_codon` | Implemented | Execution-tested | **Independently validated** (Biopython, tables 1/2/4/11) | **D1 corrected 2026-10-31**: initiator Met only for initiation codons of the genetic code (table 1: ATG/CTG/GTG/TTG); internal codons use the elongation code. **D2 corrected 2026-10-31**: accepts the ORF dict and uses its `genetic_code`; a conflicting table raises; a bare string defaults to table 1. Agrees with `core.api` for every ORF found in tables 1/2/4/11. |
| — | Start-codon classification and scores | `classify_start_codon`, `calculate_cds_quality`, `calculate_orf_heuristic_score` | Implemented | Execution-tested | Not applicable | **S19 corrected 2026-10-31**: all three use the initiation codons of the ORF's genetic code, so a CTG ORF found with `table_starts` is classified and scored like an equivalent GTG ORF. |
| — | Circular / origin-spanning ORFs | `find_orfs(topology="circular")`, `_origin_spanning_orfs` | Implemented | Execution-tested | Not applicable | Since 2026-11-11 (P1-9): `wraps_origin`, unrolled `stop`, `stop_on_circle`; rotation-invariance test. Not covered by the ORFfinder comparison of 2026-11-13, which used a linear sequence. |

Test coverage: 19 test references — the best-covered module.

---

## 4. RNA analysis — `analyses/rna.py`, `analyses/rna_structure.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| — | Source resolution (ORF vs whole sequence) | `resolve_rna_source` | Implemented | Integration-tested | Not applicable | **Confirmed intact**: `mode="orf"`/label "Selected ORF" with a selection, whole sequence and "Selected DNA" without. |
| — | Transcription | `transcribe_rna` | Implemented | Execution-tested | Not applicable | T→U on the given strand. |
| 1 | RNA Overview | `print_rna_overview`, `analyze_rna` | Implemented | Execution-tested | Not applicable | |
| 2 | Translation & Codon Analysis | `translate_rna_frame`, `analyze_rna_three_frames`, `analyze_rna_codon_usage` | Implemented | Execution-tested | Biopython (genetic codes) | Since P1-9 (`027000d`, 2026-10-31) the three-frame view uses the selected ORF's genetic code (`ui/rna_menu.py` passes `genetic_code`; test in `test_phase6_tier2`); without a selected ORF it uses table 1. The row said "Always NCBI table 1" until 2026-11-17 (verified 2026-11-17, Phase 7). |
| 3 | RNA Features | `find_rna_hairpins`, `summarize_rna_structure`, `find_rna_start_stop_landscape`, `find_rna_homopolymers` | Implemented | Execution-tested | Not applicable | Hairpins are a complementarity proxy, **not** a folding model. G·U pairs are counted as a separate figure since 2026-11-11 (P2-5). Compared with RNAfold MFE structures on 2026-11-13: sensitive (86 % of MFE hairpins found), not specific (35 % of candidates favorable alone). |
| 6 | Secondary Structure (ViennaRNA, optional) | `analyses.rna_structure.predict_secondary_structure`, `ui.rna_menu.print_rna_secondary_structure`, `core.api.rna_secondary_structure` | Implemented (optional dependency) | Execution-tested | Not applicable | Independently validated against ViennaRNA's own known values (GGGGAAAACCCC, −5.4 kcal/mol) | MFE prediction with ViennaRNA 2.8.0 when installed; reports "not available" otherwise. 3,000 nt default limit. Not stored in the pipeline report. `tests/test_rna_secondary_structure.py`. |
| 4 | Complete RNA Report | `print_rna_report` | Implemented | Execution-tested | Not applicable | Every RNA view is drawn and checked by `test_execution_coverage.py` (2026-11-12). |
| 5 | RNA Sequence view | `print_rna_sequence_view` | Implemented | Execution-tested | Not applicable | |
| — | Base counts, GC/AU content, skew, profiles | `count_rna_bases`, `calculate_rna_gc_content`, `calculate_rna_gc_profile`, … | Implemented | Execution-tested | Not applicable | |
| — | Molecular weight, complexity | `calculate_rna_molecular_weight`, `calculate_rna_complexity` | Implemented | Execution-tested | Not applicable | |
| — | Ambiguity, quality | `analyze_rna_ambiguity`, `analyze_rna_quality` | Implemented | Execution-tested | Not applicable | |
| — | Kozak / Shine–Dalgarno on RNA | `analyze_rna_kozak_context`, `analyze_rna_shine_dalgarno` | Implemented | Execution-tested | Not applicable | Duplicates the ORF-module logic on RNA alphabet. |
| — | Feature score | `calculate_rna_feature_score` | Implemented | Execution-tested | Not applicable | Heuristic. |
| — | Pipeline storage | `_store_rna_in_pipeline`, `analyze_rna_from_pipeline` | Implemented | Integration-tested | Not applicable | |

Test coverage: 2 test references.

---

## 5. Protein analysis — `analyses/protein.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| — | Translation | `translate_protein`, `analyze_translation`, `resolve_codon` | Implemented | Execution-tested | Independently validated | GTG-ORF initiator → M matches `Bio.Seq.translate(table=11, cds=True)`. **D1 corrected 2026-10-31**: with `initiator_start=True` only an initiation codon of the genetic code becomes Met (previously any resolved first codon); same rule as the ORF translator. |
| — | Unresolved-residue handling | `get_positional_protein`, `get_resolved_protein` | Implemented | Execution-tested | Not applicable | Stage 5: `?` keeps its position; windows containing it are skipped, not shifted. |
| 1 | Protein Overview | `_print_protein_overview` | Implemented | Execution-tested | Not applicable | Every protein view is drawn and checked by `test_execution_coverage.py` (2026-11-12). |
| 2 | Translation & Sequence | `_print_translation_and_sequence` | Implemented | Execution-tested | Not applicable | |
| 3 | Amino Acid Composition | `analyze_protein`, `calculate_amino_acid_percentages` | Implemented | Execution-tested | Not applicable | |
| 4 | Physicochemical & Structural Properties | see below | Implemented | Execution-tested | **Independently validated** | |
| — | Molecular weight | `calculate_protein_molecular_weight` | Implemented | Execution-tested | Independently validated | Ubiquitin 8564.84 Da = ExPASy. Returns a dict with min/max/ambiguity flags. |
| — | Isoelectric point | `calculate_isoelectric_point` | Implemented | Execution-tested | Independently validated | 6.5616 vs ProtParam 6.56; lysozyme 9.3238 vs 9.32. |
| — | GRAVY | `calculate_gravy` | Implemented | Execution-tested | Independently validated | −0.48947 vs −0.489. |
| — | Instability index | `calculate_instability_index` | Implemented | Execution-tested | Independently validated | 36.055 vs 36.06; 16.091 vs 16.09. **IG weight corrected 2026-11-02** (−7.49 -> 1.0, the value in Biopython's table (`ProtParamData.DIWV`, which cites Guruprasad et al. 1990); the paper's table not consulted): the two audit proteins contain no IG dipeptide, so the error was invisible there; 20 of 31 random test proteins changed. Now within 2e-4 of Biopython on 31 proteins. All 400 weights compared with ExPASy ProtParam on 2026-11-13 by probe measurements: 399 identical; KQ 24.68 there, 24.64 here and in Biopython; undecided without the 1990 paper (`test_instability_expasy_reference`). |
| — | Aromaticity | `calculate_aromaticity` | Implemented | Execution-tested | Independently validated | Exact match. |
| — | Extinction coefficient | `calculate_extinction_coefficient` | Implemented | Execution-tested | Independently validated | Reduced/oxidized both match, incl. 4 disulfide pairs in lysozyme. |
| — | Charge at pH | `calculate_charge_at_ph`, `_get_pka_tables` | Implemented | Execution-tested | Not applicable | |
| — | Hydropathy profile, hydrophobic regions | `calculate_hydropathy_profile`, `find_hydrophobic_regions` | Implemented | Execution-tested | Not applicable | Kyte–Doolittle. |
| — | Transmembrane screen | `find_transmembrane_domains` | Implemented | Execution-tested | Not applicable | **A screen, not TMHMM/Phobius** — correctly labeled. |
| — | Signal-peptide screen | `predict_signal_peptide` | Implemented | Execution-tested | Not applicable | **Not SignalP** — correctly labeled. |
| — | Flexibility profile | `calculate_flexibility_profile` | Implemented | Execution-tested | Not applicable | |
| — | Secondary-structure propensity | `calculate_secondary_structure_propensity`, `…_fraction` | Implemented | Execution-tested | Not applicable | Propensity scales, not a predictor. |
| — | Aliphatic index | `calculate_aliphatic_index` | Implemented | Execution-tested | Not applicable | |
| 5 | Complete Protein Report | `_print_complete_protein_report` | Implemented | Execution-tested | Not applicable | |
| — | Quality assessment | `analyze_protein_quality`, `validate_protein_sequence` | Implemented | Execution-tested | Not applicable | |

Test coverage: 8 test references, incl. the 5 Stage-5 positional tests.

---

## 6. Restriction analysis — `analyses/restriction.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| — | Enzyme database (22 enzymes) | `data/restriction_enzymes.py` | Implemented | Execution-tested | **Independently validated** | 22/22 match REBASE data via Biopython on site, both cut offsets, polarity, overhang length. |
| — | Site finding, CONFIRMED/POSSIBLE | `find_restriction_site_matches` | Implemented | Execution-tested | Independently validated | Supports `topology="circular"` incl. origin-spanning. |
| — | Legacy site list | `find_restriction_sites` | Implemented | Execution-tested | Not applicable | **D3 corrected 2026-10-31**: `topology` parameter. |
| 2 | Restriction Map | `create_restriction_map` | Implemented | Execution-tested | **Independently validated** | **D3 corrected 2026-10-31**: circular maps include origin-spanning sites (`wraps_origin`), coordinates modulo length; the menu asks for the topology. Circular map vs Biopython on pUC19: 132/132. |
| — | Cut positions | `calculate_cut_positions`, `get_cut_positions` | Implemented | Execution-tested | Independently validated | Validates `cut_top`/`cut_bottom` against the site length. |
| 3 | Digest & fragments (linear) | `perform_digest`, `calculate_linear_fragments` | Implemented | Execution-tested | **Independently validated** | pUC19, 22 enzymes: 0 differences vs Biopython. |
| 3 | Digest & fragments (circular) | `calculate_circular_fragments` | Implemented | Execution-tested | **Independently validated** | Including two origin-rotation stress cases: 0 differences. |
| 3 | Gel bands | `calculate_gel_bands` | Implemented | Execution-tested | Not applicable | Groups equal-size fragments. |
| 1 | Restriction Overview | `_restriction_overview_ui`, `analyze_restriction` | Implemented | Execution-tested | Not applicable | D3 corrected: map, per-enzyme results, unique/non-cutters, internal sites and pairs follow the selected topology and agree with the digest. |
| — | Unique cutters / non-cutters / internal sites | `find_unique_cutters`, `find_non_cutters`, `find_internal_sites` | Implemented | Execution-tested | Not applicable | |
| — | Overhangs and polarity | `get_overhang_sequence`, `_site_overhang_polarity` | Implemented | Execution-tested | Independently validated | Derived from cut coordinates, not a hand table. |
| — | Sticky-end compatibility | `sticky_ends_are_compatible`, `analyze_cloning_compatibility` | Implemented | Execution-tested | Independently validated | Polarity enforced (P0-3). |
| — | Enzyme-pair recommendation | `recommend_enzyme_pairs` | Implemented | Execution-tested | Not applicable | |
| — | Double digest | `analyze_double_digest`, `run_double_digest` | Implemented | Execution-tested | Not applicable | |
| — | Database validation | `validate_enzyme_database` | Implemented | Execution-tested | Not applicable | |
| — | Methylation notes | enzyme `methylation_note` | Implemented | Execution-tested | Not applicable | Display only; blocking and star activity not modeled. |
| 4 | Complete Restriction Report | `print_restriction_report` | Implemented | Reachable | Not applicable | |
| — | Topology selection UI | `_synapse_ui_select_topology` | Implemented | Execution-tested (called by name in the tests) | Not applicable | (verified 2026-11-17, Phase 7) |
| — | Type IIS enzymes | `TYPE_IIS_ENZYMES`, `find_type_iis_sites`, `perform_digest` | Implemented | Execution-tested | **Independently validated** | Since 2026-11-11 (P2-7): BsaI, BsmBI, BbsI, SapI on both strands; definitions 4/4 and 140 cuts vs Biopython 1.88, 0 differences. Not used by the cloning planner; Golden Gate planning not implemented. |
| — | Self-test | `run_restriction_self_test` | Implemented | Execution-tested | Not applicable | |

---

## 7. Cloning — `analyses/cloning.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| — | Site finding | `find_restriction_sites` → `restriction.find_recognition_site_matches` | Implemented | Execution-tested | Independently validated (shared matcher, pUC19 vs Biopython) | **D4 corrected 2026-10-31**: the restriction matcher is used; only CONFIRMED sites are returned (`include_possible=True` for POSSIBLE); the private `_recognition_matches` was removed. **D5 corrected 2026-10-31**: `topology` parameter. |
| — | Enzyme analysis, map | `analyze_enzyme`, `build_restriction_map` | Implemented | Execution-tested | Not applicable | D4 corrected: `possible_sites` / `possible_site_count` reported; an enzyme with POSSIBLE sites never counts as unique (ends, single-enzyme, suitability, planner diagnostics). D5 corrected: `topology`, recorded in the result. |
| — | Vector / insert topology | `vector_topology`, `insert_topology` on every cloning entry point | Implemented | **Integration-tested** | Not applicable | **D5 corrected 2026-10-31**: origin-spanning sites of circular vectors and inserts are found; digests use the molecule's topology; pipeline and menus pass the loaded record's topology. Assumption stated in results: on a circular molecule the segment between the two sites in coordinate order is replaced/excised. Tests: `CloningCircularTopologyTests`. |
| — | Overhang / polarity accessors | `get_overhang`, `get_overhang_polarity`, `get_cut_type`, `is_blunt_enzyme` | Implemented | Execution-tested | **Independently validated** | Derived from cut coordinates; 484-pair matrix matches Biopython. |
| — | End compatibility | `ends_compatible`, `analyze_end_compatibility`, `_end_signature`, `_site_polarity` | Implemented | Execution-tested | **Independently validated** | Returns `None` for undetermined polarity — a deliberate tri-state. |
| — | Junction analysis | `analyze_junction`, `_end_definition` | Implemented | Execution-tested | Not applicable | |
| 1 | Automatic Cloning Planner | `automatic_cloning_planner`, `find_best_cloning_strategies`, `_find_all_cloning_strategies` | Implemented | Integration-tested | Not applicable | D4 and D5 corrected 2026-10-31. **S18**: slow with all 22 enzymes (minutes on a 1.3 kb vector). |
| 2 | Single-Enzyme Analysis | `_cloning_ui_single_enzyme`, `_print_single_enzyme_report` | Implemented | Execution-tested | Not applicable | **Corrected 2026-11-03**: the report raised `KeyError: 'left'` for every enzyme (since at least the audit); found by `tests/test_rendered_menus.py`. |
| 3 | Two-Enzyme Strategy Analysis | `analyze_enzyme_pair`, `analyze_directional_strategy`, `_cloning_ui_two_enzyme_strategy` | Implemented | Execution-tested | Not applicable | Directional-cloning logic incl. internal-site checks. |
| — | Strategy scoring / ranking | `_score_strategy`, `score_cloning_strategy`, `rank_cloning_strategy`, `compare_cloning_strategies` | Implemented | Execution-tested | Not applicable | Heuristic. **D4 corrected 2026-10-31**: only CONFIRMED sites define cloning ends. |
| — | Digest fragments | `_digest_fragments`, `_selected_digest` | Implemented | Execution-tested | Not applicable | D5 corrected: sites and fragments follow the molecule's topology. **S17 corrected** (`docs/CHANGES.md` §S17, "The cloning digest cuts where the enzyme cuts"; test in `test_phase6_tier2`). The row still described S17 as open until 2026-11-17 (verified 2026-11-17, Phase 7). |
| — | Enzyme suitability / compatible enzymes | `assess_enzyme_suitability`, `find_compatible_enzymes` | Implemented | Execution-tested | Not applicable | |
| — | Diagnostics when no strategy exists | `_site_diagnostics`, `_no_strategy_diagnostics` | Implemented | Execution-tested | Not applicable | Good failure reporting. |
| — | Design reasons, ASCII orientation view | `get_design_reasons`, `ascii_orientation_visualization` | Implemented | Reachable | Not applicable | |
| — | Reports | `print_cloning_report`, `_print_single_strategy_report`, `print_planner_report` | Implemented | Execution-tested | Not applicable | Drawn by the rendered cloning scenarios; `run_cloning_ui_self_test` checks they exist (in `ui/cloning_menu.py` since P2-2). |
| — | Self-tests | `run_cloning_self_test`, `run_cloning_ui_self_test` | Implemented | Execution-tested | Not applicable | |

---

## 8. Primer design — `analyses/primer.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| — | Nearest-neighbor Tm | `calculate_tm_nearest_neighbor` (one definition since **D16**), `calculate_duplex_thermodynamics` | Implemented | Execution-tested | **Independently validated** | **40/40 comparisons vs primer3-py in the audit, max difference 0.003 °C; extended in Stage I to 2,916 comparisons over Mg²⁺ 0-3 mM, max 0.0032 °C, kept in the suite.** |
| — | SantaLucia 1998 / 2004 / legacy parameter sets | `_nn_parameter_set`, `_nearest_neighbor_sum` | Implemented | Execution-tested | Independently validated | Default 1998 unified set. |
| — | Salt correction, Mg²⁺ model | `calculate_salt_correction`, `calculate_effective_ionic_strength` | Implemented | Execution-tested | Independently validated | von Ahsen 2001 monovalent-equivalent; `na_only` and legacy 4× selectable. (`_effective_monovalent_salt_mM` was removed with the superseded generations, D16 part 2.) |
| — | Symmetry / self-complementarity term | `_is_self_complementary`, `calculate_duplex_concentration_term` | Implemented | Execution-tested | Independently validated | C/4 vs C and −1.4 e.u. handled. |
| — | Wallace Tm | `calculate_tm_wallace` | Implemented | Execution-tested | Not applicable | Offered as a UI alternative; correctly described as approximate. |
| — | Salt-adjusted Tm | `calculate_tm_salt_adjusted` | Implemented | Execution-tested | Not applicable | |
| — | Tm model comparison | `compare_tm_methods`, `get_thermodynamic_summary` | Implemented | Execution-tested | Not applicable | Good transparency feature. |
| 1 | Design Primers | `design_primers`, `design_primers_professional`, `generate_primer_candidates` | Implemented | Execution-tested | Not applicable | |
| — | Candidate scoring and ranking | `_screening_quality`, `_measure_candidates`, `_pair_quality`, `_select_diverse_pairs`, `rank_professional_primer_pairs` (`analyses/_primer/screening.py`, `analyses/_primer/ranking.py`) | Implemented | Execution-tested | Not applicable | **D16 corrected 2026-10-31**: the reachability review showed only the last binding of each name was reachable; superseded generations removed. Phase 8 (2026-11-18): the surviving `_v5`–`_v11` helpers have descriptive names and the public functions are defined directly (mapping in `docs/CHANGES.md`). |
| — | GC clamp, homopolymer, repeat screens | `count_gc_clamp`, `longest_homopolymer`, `longest_tandem_repeat` | Implemented | Execution-tested | Not applicable | |
| — | Hairpin / self-dimer / heterodimer | `analyze_hairpin`, `analyze_self_dimer`, `analyze_heterodimer`, `_alignment_stem`, `_three_prime_complementarity` | Implemented | Execution-tested | Compared with primer3-py ΔG (2026-11-11; Spearman ρ −0.78 hairpin, −0.74 self-dimer, −0.51 heterodimer) | Heuristic complementarity screens, **not** thermodynamic structure prediction; the severity classes overlap in ΔG. Correctly disclaimed in METHODS. |
| — | Specificity screen | `screen_primer_specificity` | Implemented | Execution-tested | Not applicable | Against supplied sequence only, not a genome (P3-2). |
| — | Pairing and amplicon | `build_primer_pair`, `get_amplicon`, `summarize_primer_pair` | Implemented | Execution-tested | Not applicable | |
| 3 | Single Primer Analysis | `analyze_primer`, `analyze_primer_professional`, `_primer_ui_single_analysis` | Implemented | Execution-tested | Not applicable | |
| — | Failure diagnostics | `diagnose_thermodynamic_failure` | Implemented | Execution-tested since 2026-11-17 (`test_library_functions`) | Not applicable | Module function without a menu caller. The row said "Execution-tested" although no test ran it; `_professional_failure_diagnostics` was removed in D16 part 2 (verified 2026-11-17, Phase 7). |
| — | Condition entry UI | `_primer_ui_read_conditions`, `_primer_ui_select_tm_model` | Implemented | Execution-tested (empty answers and defaults, `EmptyAnswerTests`) | Not applicable | (verified 2026-11-17, Phase 7) |
| 2 | Design Primers Around a Restriction Site | `restriction_site_choices`, `design_primers_for_restriction_site`, `_primer_ui_restriction_site_design`, `core.api.design_primers_for_restriction_site` | Implemented | Execution-tested | Integration-tested | Added 2026-11-12 (Master Prompt 10.2): a CONFIRMED site is chosen, forward primers lie upstream of the site and its cuts, reverse primers downstream; each pair carries the predicted digest of its amplicon. Linear templates only. `test_integration_workflows` (RestrictionPrimerWorkflowTests), `test_rendered_menus` (primer_site). |
| — | Reports | `print_professional_primer_report` (`ui/primer_menu.py`), `get_professional_primer_summary` | Implemented | Reachable | Not applicable | |
| — | Self-tests | `run_primer_self_test`, `run_thermodynamic_self_test`, `run_primer_v3_self_test`, `run_primer_v3_self_test_final`, `run_primer_v4_screening_self_test` | Implemented | Execution-tested | Not applicable | Several self-test entry points, a remnant of the generations removed under **D16**. |

---

## 9. Mutation analysis — `analyses/mutation.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| 1 | Compare Sequences | `compare_sequences`, `global_align`, `build_alignment_blocks` | Implemented | Execution-tested | Not applicable | Needleman–Wunsch, match 2 / mismatch −1 / gap −2. **S9 quantified 2026-10-31**: O(n·m) memory, ~45 bytes per cell (about 4.5 GB for 10 kb x 10 kb); the note states it. |
| — | Mutation detection | `detect_mutations`, `detect_mutations_from_alignment`, `_detect_simple_indel` | Implemented | Execution-tested | Not applicable | Pure length changes use a prefix/suffix representation. |
| — | Substitution classification | `classify_substitution`, `is_transition` | Implemented | Execution-tested | Not applicable | |
| — | Coding consequences | `analyze_coding_consequences`, `classify_coding_substitution`, `annotate_mutations_with_coding_consequences` | Implemented | Execution-tested | Not applicable | Synonymous / missense / nonsense / start-loss / stop-loss / frameshift / in-frame indel all covered by self-tests. |
| — | Start-loss restricted to codon 1 | `classify_coding_substitution(codon_index=)` | Implemented | Execution-tested | Not applicable | P0-6 holds. Limitation: alternative initiation codons in the reference are not recognized as starts. |
| — | CDS from the selected ORF | `orf_reference_cds`, `assess_coding_frame` | Implemented | Integration-tested | Not applicable | Both strands; variant CDS derived only at equal length. |
| 2 | Mutation Statistics | `calculate_mutation_statistics` | Implemented | Execution-tested | Not applicable | |
| — | Mutation spectrum, hotspots | `build_mutation_spectrum`, `find_mutation_hotspots` | Implemented | Execution-tested | Not applicable | |
| — | HGVS-style notation | `mutation_hgvs_c`, `mutation_hgvs_p`, `_mutation_notation` | Implemented | Execution-tested | **Independently validated** (Mutalyzer 3, synthetic sequences) | Predicted protein changes `p.(R12C)`, `p.(R12=)`, `p.(W24*)`, `p.(M1?)`, `p.(*110Qext*?)` since 2026-11-11, parsed by Mutalyzer without error. DNA changes in HGVS syntax with the 3′ rule, dup and delins since 2026-11-13 (`hgvs_c_allele`); 11/11 identical to Mutalyzer's `description_extract` (`test_hgvs_mutalyzer_reference.py`). On 1,500 ClinVar variants of six RefSeq transcripts (2026-11-20, `test_hgvs_clinvar_benchmark.py`): c. 1,489 identical and 11 equivalent, p. 1,186/1,186. Since 2026-11-20 a change of a multi-change allele is not shifted past the next one (`test_hgvs_allele_shift.py`). |
| — | Indel left-normalization | `normalize_indel_left` | Implemented | Execution-tested since 2026-11-17 (`test_library_functions`) | Not applicable | Module function without a menu caller; separate from the variant module's implementation (duplication). The row said "Execution-tested" although no test ran it (verified 2026-11-17, Phase 7). |
| — | Context extraction | `extract_mutation_context` | Implemented | Execution-tested | Not applicable | |
| — | Restriction-site impact | `restriction_site_impact` | Implemented | Execution-tested | Not applicable | Cross-module check. |
| — | Primer / CRISPR overlap with variants | `check_features_against_variants`, `core.api.cross_check_variants`, `binding_features`, `ui/variant_check.py` | Implemented | **Integration-tested** | Not applicable | P2-4: API since 2026-11-11; in the primer and CRISPR menus since 2026-11-13 (T12) for variants of a VCF contig mapped onto the loaded sequence. `test_variant_crosscheck.py`. |
| — | Protein comparison | `compare_proteins` | Implemented | Execution-tested since 2026-11-17 (`test_library_functions`) | Not applicable | Module function without a menu caller; the row said "Execution-tested" although no test ran it (verified 2026-11-17, Phase 7). |
| 3 | Coding Consequence Analysis (UI) | `run_mutation_analysis_ui` branch 3 | Implemented | Execution-tested (`test_dialog_paths`) | Not applicable | (verified 2026-11-17, Phase 7) |
| 4 | Mutation Report | `build_mutation_report`, `print_mutation_report`, `advanced_mutation_report`, `mutation_map` | Implemented | Execution-tested (`test_dialog_paths`, `test_hgvs_mutalyzer_reference`) | HGVS descriptions checked with Mutalyzer | (verified 2026-11-17, Phase 7) |
| — | Advanced analysis | `create_advanced_analysis`, `mutation_signature` | Implemented | Execution-tested | Not applicable | |
| — | JSON export | `result_to_json` | Implemented | Execution-tested | Not applicable | |
| — | Validation | `validate_mutation_result` | Implemented | Execution-tested | Not applicable | |
| 5 | Self-test | `run_mutation_self_test` | Implemented | Execution-tested | Not applicable | 44/44 incl. the TEST_8 family. |
| — | Size guard | 2,000 nt note | Partially implemented | Execution-tested | Not applicable | **S9**: a note with the measured figures, not a limit. Similar sequences of 10 kb now align in an exact band (about 0.2 s, P2-6); unrelated long sequences still take O(n·m) time (about 23 s at 10 kb) (verified 2026-11-17, Phase 7). |

---

## 10. Variant analysis — `analyses/variant_analysis.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| 1 | Load VCF | `parse_vcf`, `parse_vcf_file`, `_load_vcf_text_interactive` | Implemented | Execution-tested | Not applicable | VCF 4.x text, gzip and BGZF. |
| — | Header `Number=` parsing | `parse_vcf_header_numbers`, `_field_number` | Implemented | Execution-tested | Not applicable | VCF 4.3 reserved keys as fallback. |
| — | Multi-allelic splitting | `_select_allele_specific_info`, `_remap_sample_data_for_alt`, `_genotype_index` | Implemented | Execution-tested | Not applicable | A/R/G cardinality; G uses F(j,k) = k(k+1)/2 + j. Other ALT alleles in GT → 0, as `bcftools norm -m-`. |
| — | Genotype parsing, phasing, categories | `parse_genotype`, `genotype_category` | Implemented | Execution-tested | Not applicable | |
| — | FILTER semantics | `_normalize_filter_status` | Implemented | Execution-tested | Not applicable | `.` = not applied, not failed. |
| 2 | Add Variant Manually | `_prompt_variant` | Implemented | Execution-tested (`test_dialog_paths`) | Not applicable | (verified 2026-11-17, Phase 7) |
| 3 | Normalize Variants | `left_normalize_variant`, `normalize_variants`, `trim_common_bases` | Implemented | Execution-tested | **Independently validated** (against bcftools' published outputs) | Algorithm hand-verified against Tan et al. 2015 (audit §3.7); 29/29 alleles identical to `bcftools norm -m-` on the bcftools 1.25 test vectors, REF mismatch handling as `-cx` (2026-11-13, `test_bcftools_norm_reference`). Reference-only records (ALT `.`) are reported, not counted. |
| — | REF validation | `check_reference_alleles`, `_reference_allele_matches` | Implemented | Execution-tested | Not applicable | **D12 corrected 2026-10-31**: a contig without a reference is flagged `REFERENCE_CONTIG_NOT_FOUND` and listed in `contigs_not_found`; `not_checked` is split by reason. Previously it was skipped silently. Tests: `tests/test_phase6_tier1.py::VariantContigMatchingTests`. |
| — | Contig-name matching | `resolve_contig_names`, `ContigResolution`, `contig_matching=` | Implemented | Execution-tested | Not applicable | Exact by default; opt-in `chr_prefix` pairs `1`/`chr1` (flag `CONTIG_NAME_ALIASED`, CHROM unchanged). Mitochondrial names never paired; case variants not folded. **Not covered**: contig-length checks against `##contig`, RefSeq/GenBank accession names. |
| 4 | Filter Variants | `variant_passes_filter`, `filter_variants`, `VariantFilter` | Implemented | Execution-tested | Not applicable | Missing-value filtering covered by a self-test. |
| 5 | Variant Statistics | `calculate_variant_statistics`, `is_transition_variant` | Implemented | Execution-tested | Not applicable | Ti/Tv, allele frequencies, quality. |
| 6 | Analyze Variants | `analyze_variants`, `annotate_variant`, `annotate_from_info` | Implemented | Execution-tested | Not applicable | |
| 7 | Compare Variant Sets | `compare_variant_sets`, `variant_key_set` | Implemented | Execution-tested | Not applicable | |
| 8 | Cohort / Sample Analysis | `sample_variant_summary`, `calculate_cohort_summary` | Implemented | Execution-tested | Not applicable | |
| 9 | Export VCF | `variants_to_vcf`, `write_vcf` | Implemented | Execution-tested | Not applicable | Round-trip self-tested. |
| 10 | Export TSV | `variants_to_tsv` | Implemented | Execution-tested | Not applicable | |
| 11 | Full Variant Report | `build_variant_report`, `print_variant_report` | Implemented | Execution-tested | Not applicable | `build_variant_report` checked by `test_execution_coverage.py`. |
| — | Prioritization, intervals, grouping | `prioritize_variants`, `variants_in_interval`, `interval_variant_density`, `variants_by_*` | Implemented | Execution-tested | Not applicable | |
| — | Evidence container | `VariantEvidence`, `attach_evidence` | Implemented | Execution-tested | Not applicable | |
| — | Mutation-module bridge | `annotate_from_mutation_analysis` | Implemented | Execution-tested | Not applicable | |
| 12 | Self-test | `run_variant_analysis_self_test` | Implemented | Execution-tested | Not applicable | 27/27. |

---

## 11. CRISPR analysis engine — `analyses/crispr.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| 1 | Sequence & Region | `build_target_region`, `_load_orf_or_region`, `TargetRegion` | Implemented | Execution-tested | Not applicable | Region offsets verified: a sub-region at `region_start=61` reports parent-consistent coordinates. |
| — | ORF integration | `orf_target_context`, `extract_orf_context`, `core.orf_context.resolve_orf_region` | Implemented | **Integration-tested** | Not applicable | Minus-strand ORF → forward region 5–100 identical to the parent slice, strand `-`; 0 coordinate mismatches. P0-2 holds. |
| 2 | Batch Analysis | `batch_design_guides`, `batch_summary`, `load_fasta`, `parse_fasta_text` | Implemented | Execution-tested | Not applicable | |
| 3 | CRISPR System selection | `get_crispr_system`, `list_crispr_systems`, `format_system_details` | Implemented | Execution-tested | Not applicable | 4 systems: SpCas9 NGG/20, SpCas9-NG NG/20, SaCas9 NNGRRT/21, Cas12a TTTV/23. |
| 4 | Target Discovery | `find_targets`, `_find_targets_in_region`, `_candidate_from_oriented_window`, `pam_matches` | Implemented | **Execution-tested** | Not applicable | Both strands; 0 coordinate mismatches over all candidates in 3 sequences. Cas12a 5′-PAM geometry verified (PAM 41–44, guide 45–67). |
| — | Guide characterization | `characterize_guide`, `GuideMetrics`, `quality_flags` | Implemented | Execution-tested | Not applicable | GC, homopolymer, repeats, complexity, self-complementarity, hairpin proxy, ambiguity. **S4 resolved 2026-10-31**: thresholds sourced or labeled as Synapse conventions. |
| 5 | Guide Analysis & Ranking | `rank_guides`, `_component_*`, `ranking_mode_label` | Partially implemented | Execution-tested | Not applicable | Transparent weighted heuristic, correctly disclaimed. **D9 corrected 2026-10-31**: the on-target site no longer counts against specificity. |
| — | Cut-site / cleavage position | `cut_site`, `cut_site_complementary`, `cut_type` per guide | Implemented | Execution-tested | Not applicable | **D8 corrected 2026-10-31**: modeled cut per system with its citation, in the model, display and exports. |
| — | PAM quality | `pam_quality` | Implemented | Execution-tested | Not applicable | Pattern degeneracy only, explicitly not an activity score. |
| 6 | Mutation / Variant Targeting | `annotate_mutation_targets`, `mutation_position_in_guide`, `parse_mutation_target`, `parse_vcf_variant_line` | Implemented | Execution-tested | Not applicable | |
| 7 | Base Editing | `analyze_base_editing`, `analyze_base_editing_candidate`, `base_editing_window`, `get_base_editor` | Partially implemented | Execution-tested | Not applicable | 4 editor models (CBE/ABE/CBE+/ABE+). Guide-relative window verified (position 5 in window 4–8). **D10 corrected 2026-10-31**: a configured window is used. Bystander detection works. |
| 8 | Prime Editing | `design_prime_editing_candidates`, `_prime_edit_for_candidate` | Partially implemented | Execution-tested | Not applicable | **S3 corrected 2026-10-31**: the RTT is checked to contain the intended edit. Honest heuristic labeling. |
| 9 | Off-Target Analysis | `search_local_off_targets`, `search_local_off_targets_detailed`, `annotate_local_off_targets`, `_oriented_candidate_windows` | Partially implemented | **Execution-tested** | Not applicable | PAM-aware, seed-aware, mismatch positions reported. **D9 corrected 2026-10-31**: the on-target site is excluded. Scope limited to supplied sequences — correctly stated. |
| 10 | Specificity Profile | `specificity_profile`, `has_specificity_analysis` | Partially implemented | Execution-tested | Not applicable | **D9 corrected 2026-10-31**: `exact_matches` no longer counts the guide's own site. |
| — | **CFD scoring** | — | **Not implemented** | Not applicable | Not applicable | P2-3: deliberately rejected pending a cited published mismatch matrix. **Correct decision — do not fabricate weights.** **Deferred** since 2026-11-17: CRISPR-related work is excluded from the continuation run by the owner's decision (`docs/PROJECT_HISTORY_AND_DECISIONS.md`). |
| — | U6 poly-T rule | `quality_flags` poly-T warning | Partially implemented | Execution-tested | Not applicable | **S5 addressed 2026-10-31**: the flag is named as the Pol III (U6) terminator consideration and sourced; still a sequence rule, not a promoter model. |
| 11 | Reports & Export | `format_report`, `print_report`, `export_json`, `export_csv`, `export_guides_fasta`, `export_batch_summary`, `resolve_export_path` | Implemented | Execution-tested | Not applicable | **D11 corrected 2026-10-31**: exports go to `exports/crispr` in the project unless `SYNAPSE_EXPORT_DIR` is set. |
| — | Serialization | `guide_to_dict`, `result_to_dict`, `result_to_json` | Implemented | Execution-tested | Not applicable | Includes the modeled cut position (**D8 corrected 2026-10-31**). |
| 12 | Self-Test | `run_self_test` | Implemented | Execution-tested | Not applicable | 28/28. |
| 13 | Supported Systems | `list_crispr_systems` | Implemented | Execution-tested | Not applicable | |
| — | Config fields `include_low_quality`, `rank_by_gc`, `editing_window_start/end`, `base_editor` | `DesignConfig` | Implemented | Execution-tested | Not applicable | **D10 corrected 2026-10-31**: each field now acts, with the previous behavior as default (`CrisprConfigurationTests`). |
| — | Input validation | `normalize_sequence`, `validate_sequence` | Implemented | Execution-tested | Not applicable | Empty, invalid-symbol and all-N inputs all raise clear errors; short sequences warn and return 0 candidates. |

Test coverage: **4 test references for 2,574 lines** — the weakest coverage
relative to size; the 28 self-tests are the module's own fixtures.

---

## 12. BLAST search — `analyses/blast.py`

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| 1 | Run BLAST Search (local) | `run_blast_analysis(engine="local")`, `LocalBlastEngine.run` | Implemented ("Partially implemented" until 2026-11-17; blastp and tblastn work since D14-F2 and a real local blastp run is a test) | **Execution-tested** | **Independently validated** | **Real BLAST+ 2.17.0+ run executed** (audit §6): 2 hits, coverage 100 % / 98.04 %, correct E-values and bands. The programmatic `local_database_path` branch now verifies the database prefix like a managed database (**D6**, **S7** corrected 2026-10-31; tested with real BLAST+). Protein queries (blastp/tblastn) were rejected by a type-vocabulary mismatch and the menu offered them no program (**D14-F2**, corrected 2026-10-31; a real local blastp run is now a test). |
| 1 | Run BLAST Search (remote) | `NCBIBlastClient.submit/status/fetch_xml/run` | Implemented | Execution-tested (simulated network, `test_blast_polling`) | **Live-checked** (public pUC19 fragment: `nt` 2026-11-13, `core_nt` 2026-11-17, RID FR8EK6FN014) | Privacy confirmation before sending is implemented. Databases include `core_nt`, NCBI's default since 2024 (`test_blast_core_nt`). Live checks are snapshots; NCBI's databases change. |
| — | Query building | `build_query`, `build_orf_query`, `infer_sequence_type`, `normalize_sequence` | Implemented | Execution-tested | Not applicable | ORF query retains global coordinates and strand. The query type comes from `core.alphabets`; an undetermined type is asked for (menu) or refused (API), RNA is searched as DNA with a note (**D14-F1**, corrected 2026-10-31). |
| — | FASTA query loading | `load_fasta_queries`, `_resolve_synapse_user_path` | Implemented | Execution-tested | Not applicable | |
| 2 | Resume Search by Request ID (RID) | `NCBIBlastClient.resume`, `core.api.blast_resume` | Implemented | Execution-tested (stubbed client) | Not applicable | **S6 implemented 2026-10-31** (P1-7). A live resume was not run (external request). |
| 3 | Search Configuration | `BlastParameters`, `.normalized()` | Implemented | Reachable | Not applicable | Program/database compatibility self-tested; program/query-type compatibility via `check_program_query_type` (D14-F2). |
| 4 | BLAST Database Manager | `blast_database_manager_menu`, `LocalBlastDatabaseManager` | Implemented | Execution-tested | Not applicable | 8 sub-entries: status, download/update, verify, create custom from FASTA, remove, information, BLAST+ tool status, change root. |
| 4.1/4.3/4.6 | Database status / scan / verify | `scan_database`, `verify_database`, `database_info`, `_parse_blastdbcmd_info` | Implemented | Execution-tested | Not applicable | 6 catalog entries correctly report `NOT_INSTALLED`. Multi-volume and alias discovery self-tested. |
| 4.5 | Remove database | `remove_database` | Implemented | Execution-tested (real `makeblastdb` database created and removed, `test_blast_dialog`; skipped without BLAST+) | Not applicable | Since Phase 7 the BLAST+ version 5 metadata file (`.njs`/`.pjs`) is removed too; it was left behind before, and Database Information counted too few files. Removal needs the typed confirmation `REMOVE <name>`. |
| 4.2 | Download / update NCBI database | `update_ncbi_database` | Implemented | **Not tested** (the menu's catalog list is rendered; the download itself never runs) | Blocked by external dependency | Would be a very large download; deliberately not run. |
| 4.4 | Create custom database from FASTA | `create_custom_database` | Implemented | Execution-tested (real `makeblastdb` and `blastp`, `test_phase6_sequence_types`; skipped without BLAST+) | Not applicable | (verified 2026-11-17, Phase 7) |
| — | XML parsing | `parse_blast_xml`, `_parse_hsp`, `_parse_hit`, `_parse_parameters`, `_parse_database_statistics` | Implemented | **Execution-tested** | **Independently validated** | Validated on real BLAST+ output, not only synthetic XML. |
| 5 | Result Summary | `print_hit_summary`, `rank_hits` | Implemented | Execution-tested | Not applicable | |
| 6 | Hit Detail & Alignment | `print_hit_detail`, `alignment_text` | Implemented | Execution-tested | Not applicable | |
| — | Query coverage | `BlastHSP.query_coverage`, `BlastHit.best_coverage_percent` | Implemented | Execution-tested | **Independently validated** | Union of HSP query intervals / query length (NCBI "Query cover"); 51/51 and 50/51 verified. P0-1 confirmed on real output. |
| 7 | Evidence Profile | `calculate_evidence_score`, `build_evidence_profile`, `HitEvidence` | Implemented | Execution-tested | Not applicable | Bands gated at E ≤ 1e-3 (`DEFAULT_EVIDENCE_EVALUE_THRESHOLD`, configurable); `NOT_SIGNIFICANT` otherwise. |
| 8 | Taxonomic Overview | `group_hits_by_taxonomy`, `taxonomy_overview`, `taxonomy_source`, `_infer_scientific_name_from_definition` | Implemented | Execution-tested | Not applicable | Definition-line fallback is self-tested. |
| 9 | Compare BLAST Runs | `compare_blast_runs`, `BlastComparison` | Implemented | Execution-tested | Not applicable | |
| 10 | Export Results | `export_json`, `export_csv`, `export_text`, `run_to_dict`, `run_to_json` | Implemented | Execution-tested | Not applicable | |
| 11 | Full BLAST Report | `build_text_report` | Implemented | **Execution-tested** | Not applicable | Rendered from the real run. |
| — | Provenance | `BlastRunMetadata`, `database_details`, `reported_parameters` | Partially implemented | Execution-tested | Not applicable | Effective parameters, BLAST version, engine, local path and timestamps all recorded. Title/date/size are also recorded on the user-supplied-path branch (**S7** corrected 2026-10-31). |
| — | BLAST+ executable management | `BlastExecutableManager` (`available`, `resolve`, `require`, …) | Implemented | **Execution-tested** | Not applicable | Correctly located BLAST+ 2.17.0+ in `C:\Program Files\NCBI\`. |
| — | Short-query rescue | `_should_run_short_query_rescue`, task configuration | Implemented | Execution-tested | Not applicable | Self-tested policy for short queries. |
| 12 | Self-Test | `run_self_test` | Implemented | Execution-tested | Not applicable | 33/33. |
| 13/14 | Supported programs; database status | `PROGRAMS`, `LOCAL_DATABASE_CATALOG` | Implemented | Execution-tested | Not applicable | |
| — | Stored run artifact | `tests/fixtures/legacy_blast/TEST_8_REFERENCE_blast.json` | Legacy record (test evidence) | Not applicable | Not applicable | Labeled as a pre-P0-1 legacy record in `tests/fixtures/legacy_blast/SOURCE.md` (**D7** corrected 2026-10-31; moved from `blast_results/` on 2026-11-18, Phase 8, because `test_p0_regressions` reads it). Originally: stale pre-P0-1 values (100 % coverage at E = 7.45, null query length) and an obsolete key schema. |

---

## 13. Literature search — `analyses/literature.py` (implementation in `analyses/_literature/` since Phase 10)

| Menu | Feature | Function | Implementation | Execution | Validation | Notes |
|---|---|---|---|---|---|---|
| 1 | New Literature Search | `run_literature_search`, `LiteratureQuery` | Implemented | Execution-tested (offline; dialog driven with stubbed providers, `test_dialog_paths`) | Live-checked once (2026-11-12, neutral query) | (verified 2026-11-17, Phase 7) |
| — | PubMed provider | `search_pubmed`, `_journal_from_pubmed_xml`, `_publication_types_from_pubmed_xml` | Implemented | Execution-tested (fixtures) | Live-checked once (2026-11-12; two records compared with PubMed) | Throttled 3/s, 10/s with `SYNAPSE_NCBI_API_KEY`. |
| — | Europe PMC provider | `search_europe_pmc` | Implemented | Execution-tested since 2026-11-17 (request and parsing with a recorded-shape response, `test_library_functions`) | Live-checked once (2026-11-12, neutral query; METHODS) | Until 2026-11-17 no test ran this function; the row said "fixtures" (verified 2026-11-17, Phase 7). |
| — | OpenAlex provider | `search_openalex` | Implemented | Execution-tested since 2026-11-17 (request filters, abstract reconstruction, `test_library_functions`) | Live-checked once (2026-11-12, neutral query; METHODS) | Stage 3 fixed a malformed `YYYY-MM-01-01` date. Until 2026-11-17 no test ran this function (verified 2026-11-17, Phase 7). |
| — | Crossref provider | `search_crossref` | Implemented | Execution-tested since 2026-11-17 (`test_library_functions`) | Not validated (not among the default sources of the live check) | Until 2026-11-17 no test ran this function (verified 2026-11-17, Phase 7). |
| — | Throttling and retry | `_throttle`, `_retry_delay`, `_request_text`, `_request_json` | Implemented | Execution-tested | Not applicable | Up to 3 attempts on 429/5xx, honours `Retry-After`; a simulated 503 is tested. |
| — | Date handling | `_date_bound`, `_date_in_range`, `_apply_date_validation`, `_future_date_note` | Implemented | **Execution-tested** | Not applicable | `2020-03` → 2020-03-01 / 2020-03-31; `2020` → 2020-12-31. Correct. |
| — | Deduplication | `deduplicate_articles`, `_is_placeholder_journal` | Implemented | Execution-tested (fixtures) | Not applicable | **S11**: cross-source duplicates unverified live (needs the owner's approval for external requests). |
| — | Author-name handling | `_normalize_person_name`, `_deduplicate_author_names` | Implemented | Execution-tested (`test_literature_authors`) | Not applicable | Since 2026-11-20 Europe PMC's "Smith A" matches PubMed's "Ann Smith"; merged records listed such authors twice before. |
| — | Relevance ranking | `rank_articles`, `_coverage`, `_tokenize`, `_query_phrase` | Implemented | Execution-tested | Not applicable | Text matching only — correctly stated not to measure evidence quality. |
| — | Metadata enrichment | `_enrich_missing_metadata` | Implemented | Execution-tested (fixtures) | Not applicable | |
| 2 | Search Configuration | `_interactive_menu` | Implemented | Execution-tested (`test_dialog_paths`) | Not applicable | Parameters entered per search (verified 2026-11-17, Phase 7). |
| 3 | Run Self-Test | `self_test` | Implemented | Execution-tested | Not applicable | Passes offline. |
| 4 | Data Sources & Scientific Limitations | `_interactive_menu` branch 4 | Implemented | Execution-tested (`test_dialog_paths`) | Not applicable | Good transparency feature (verified 2026-11-17, Phase 7). |
| — | Export | `export_results`, `article_to_dict` | Implemented | Execution-tested (all five formats, `test_literature_pipeline`) | Not applicable | BibTeX escapes the LaTeX special characters since Phase 7 (an `&` or `%` in a title used to stop a LaTeX run); the DOI field is left as it is. |
| — | Sequence-context suggestion | `build_sequence_literature_context` | Implemented | Integration-tested | Not applicable | Offers the header as a suggestion; **no sequence data is sent**. |

---

## 14. Core — `core/` (10 modules)

| Component | Function/class | Implementation | Execution | Notes |
|---|---|---|---|---|
| Shared data model | `models.Interval`, `Feature`, `SequenceRecord`, `AnalysisResult` | Implemented | Execution-tested | One internal convention (0-based half-open + strand) with explicit 1-based conversion. `SequenceRecord.alphabet` comes from `core.alphabets.classify_sequence` with an evidence level (**D14 corrected 2026-10-31**; level renamed from "confidence" under D18). |
| Hashing / provenance | `models.sha256_text`, `sha256_file`, `provenance()` | Implemented | Execution-tested | Present in every stored result. |
| Non-interactive API | `core.api` (`__all__`: 21 entry points) | Implemented | Execution-tested | Every analysis has an entry point without `input()`: loading, sequence overview, ORFs, RNA (and the optional secondary structure), protein, restriction digest, primers (also around a restriction site), cloning, mutation report, VCF analysis and filtering, variant cross-check, CRISPR guides, BLAST (search and resume), literature. The two that make external requests refuse to run without an explicit confirmation argument. Input types are checked with `core.alphabets` (**D14-F7**). `analyze_vcf` reports `normalized: True` only when every variant had a reference (**D12**) and lists reference-only records. Until 2026-11-17 the row said "Partially implemented" and listed cloning, filtering, mutation, BLAST and literature as missing, which S14 had added on 2026-10-31 (verified 2026-11-17, Phase 7). |
| Pipeline context and store | `pipeline.PipelineContext.store`, `store_result`, `latest`, `results` | Implemented | **Integration-tested** | ORF change clears `rna`, `protein`, `crispr`, `blast` — verified. `completed` has a fixed shape and `run_orf` takes the ORF search settings (**D19** corrected 2026-10-31). |
| ORF-dependent invalidation | `pipeline.ORF_DEPENDENT_MODULES` | Implemented | Integration-tested | Confirmed working. |
| RNA / protein source resolution | `pipeline.get_rna_source_dna`, `get_protein_source_rna` | Implemented | **Integration-tested** | Selected-ORF-vs-whole-sequence rule confirmed intact. |
| Pipeline module runners | `pipeline.run_sequence`, `run_orf`, `run_rna`, `run_protein`, `run_restriction`, `run_cloning`, `run_cloning_planner`, `run_core_pipeline` | Implemented | Integration-tested | **D19 corrected 2026-10-31**: `run_orf` takes the menu's search settings. Workflow tests (10.1, 10.7) run these runners end to end. |
| ORF hand-over adapter | `orf_context.resolve_orf_region`, `OrfRegion`, `is_synapse_orf` | Implemented | **Integration-tested** | Validates the ORF against the parent and refuses parent coordinates on mismatch. P0-2's central fix. |
| Sequence alphabets and type classifier | `alphabets.classify_sequence`, `require_sequence_type`, `normalize_sequence`, `declared_type_from_molecule` | Implemented | Execution-tested | Letter sets **independently validated** against `Bio.Data.IUPACData`. Added in Phase 6 (D14/D13). Used by `fileio`, `SequenceRecord` (D14-F3, F11) and BLAST (D14-F1). |
| Shared sequence tools | `seqtools.normalize_dna`, `complement`, `reverse_complement`, `gc_fraction`, `GeneticCode`, `codon_dict`, `get_genetic_code` | Implemented | Execution-tested | **Independently validated** against `Bio.Data.CodonTable`. `normalize_dna` has the same contract as `core.validation` (**D13** corrected 2026-10-31). |
| Legacy validation | `validation.normalize_dna`, `validate_dna`, `get_dna_errors` | Implemented | Execution-tested | Thin layer over `core.alphabets`; empty input invalid (**D13**, **D14-F4** corrected 2026-10-31). |
| Reproducible report | `report.build_analysis_report`, `report_to_markdown`, `export_analysis_report`, `to_jsonable`, `canonical_json` | Implemented | **Execution-tested** | JSON and Markdown both written; per-analysis payload SHA-256; rejects other suffixes. **S8 corrected 2026-10-31**. |
| Logging | `logging_setup.configure_logging` | Implemented | Execution-tested | Rotating `logs/synapse.log`; `main.report_error` writes tracebacks there. |

---

## 15. Support modules

| Component | Function | Implementation | Execution | Notes |
|---|---|---|---|---|
| FASTA loading | `fileio.fasta` | Implemented | Execution-tested | `topology=circular` header token supported. |
| GenBank loading | `fileio.genbank` | **Partially implemented** | Execution-tested | LOCUS topology read (circular fixture confirmed, 3 features). Locations: simple spans, `complement()`, `join()`; **S10 corrected 2026-10-31**: other forms keep the raw string and the record says so in a note. |
| Loader dispatch | `fileio.loader.load_sequences` | Implemented | Execution-tested | Content-sniffs; clear errors for empty/header-less files; records path, format, SHA-256, index. **D14 corrected 2026-10-31**: declared molecule type read and every record classified. |
| Main menu rendering | `ui.menu.show_menu`, `select_gene` | Implemented | Execution-tested | **D17 corrected 2026-11-01**: 70-column rules from `ui.style`; `[0] Exit`. |
| Sequence overview rendering | `ui.report.print_results` (728 lines) | Implemented | Execution-tested | **D17 corrected 2026-11-01**: one width through `ui.style`. |
| Enzyme data | `data.restriction_enzymes` (22 enzymes + 6 accessors) | Implemented | Execution-tested | **Independently validated** (22/22). `ENZYME_DATABASE_VERSION = "synapse-2026-10-29"`. |
| Amino-acid data | `data.amino_acids` | Implemented | Execution-tested | |
| Genetic code data | `data.genetic_code` | Implemented | Execution-tested | Derived from `core.seqtools.codon_dict` since Stage 4. |

---

## 16. Advertised-but-absent features

As found by the audit, with the outcome of Phase 6 in each row.

| Advertised where | Feature | Status |
|---|---|---|
| `main.py` menu `[11]` | AI Experiment Planner | **Not implemented: COMING SOON** (owner decision 2026-11-13). The entry states that the feature is planned and not yet available and runs nothing. P3-1. |
| `crispr.DesignConfig` | `include_low_quality`, `rank_by_gc`, `editing_window_start`, `editing_window_end`, `base_editor` | Implemented 2026-10-31 (**D10**): each field acts (`CrisprConfigurationTests`). |
| CRISPR menu `[4]`/`[5]` | Cut position for the chosen system | Implemented 2026-10-31 (**D8**), with the source per system. |
| CRISPR menu `[9]`/`[10]` | On-target exclusion from off-target counts | Implemented 2026-10-31 (**D9**). |
| `restriction` docs / P2-7 | Type IIS enzymes, reverse-strand site search | **Implemented 2026-11-11** (see the restriction section). |
| `variant` P1-5 | Contig-name unification (`chr1` vs `1`) | **Implemented 2026-10-31** (**D12**): opt-in `contig_matching="chr_prefix"`; unmatched contigs are flagged, not skipped. |
| BLAST P1-7 | RID resume | Implemented 2026-10-31: `resume()`, menu [2] (numbered [14] until the Stage F renumbering), `core.api.blast_resume()`. Tested against a stub; a live resume was not run. |
| ORF METHODS | 5′-partial ORFs; ORFs across a circular origin | **Implemented 2026-11-11** (P1-9). |
| Brief §10.2 | Restriction-site-driven primer design | **Implemented 2026-11-12**: primer menu entry 2, `core.api.design_primers_for_restriction_site`, workflow test 10.2. |
| P2-3 | CFD off-target scoring | **Not implemented** — deliberately deferred pending a citable matrix. Correct call. **Deferred** since 2026-11-17: CRISPR-related work is excluded from the continuation run by the owner's decision (`docs/PROJECT_HISTORY_AND_DECISIONS.md`). |

**No original feature was lost.** Every capability listed in
`docs/AUDIT_STATUS.md` and in the previous cycle's reports is accounted for
above, either as working, as defective with a `D`/`S` reference, or as
explicitly not implemented.

---

## 17. Validation ledger

### Performed (external references)

| # | Validation | Reference | Result |
|---|---|---|---|
| 1 | 22 restriction enzymes | Biopython 1.88 `Bio.Restriction` (REBASE/EMBOSS) | 22/22 on 5 properties |
| 2 | Digests on pUC19 (L09137.2) | Biopython, 22 enzymes × 2 topologies × 3 rotations | 132 comparisons, 0 differences |
| 3 | End-compatibility matrix | Biopython `ovhg`/`ovhgseq` | 484 pairs, 0 mismatches |
| 4 | Melting temperature | primer3-py 2.4.0 (SantaLucia) | 40 comparisons, max 0.003 °C |
| 5 | Genetic codes (all 27 NCBI codes since 2026-11-19) | NCBI gc.prt 4.6 and `Bio.Data.CodonTable` | Identical, incl. start sets |
| 6 | Protein properties | `Bio.SeqUtils.ProtParam`, ExPASy | pI, GRAVY, instability, aromaticity, extinction, MW all match |
| 7 | Local BLAST pipeline | BLAST+ 2.17.0+ on the bundled database | Real run; coverage, E-values, bands, provenance correct |
| 8 | Variant left-alignment | Tan et al. 2015, hand-verified | 5/5 cases correct, incl. correct non-shifts |
| 9 | Circular restriction map (after D3) | Biopython 1.88 on pUC19, 22 enzymes × 2 topologies × 3 rotations | 132 comparisons, 0 differences |
| 10 | Melting temperature, extended (Stage I, 2026-11-02) | primer3-py 2.4.0, 81 primers × 36 conditions (Mg²⁺ 0-3 mM) | 2,916 comparisons, max 0.0032 °C; in the suite |
| 11 | Enzymes, digests, end compatibility (Stage I) | Biopython 1.88 `Bio.Restriction`, 6-kb test sequence, 2 topologies × 3 rotations | 22/22 enzymes, 132 digests and 484 pairs, 0 differences; in the suite |
| 12 | Protein descriptors (Stage I) | Biopython 1.88 `ProtParam`, 31 proteins | found the IG instability weight error (corrected); then all within tolerance; in the suite |
| 13 | Restriction enzyme definitions | REBASE 611, one-off query (2026-11-13) | 26/26 (22 palindromic, 4 Type IIS) |
| 14 | Type IIS cut positions | Biopython 1.88, both strands | 140 cuts, 0 differences (2026-11-11) |
| 15 | Primer hairpin and dimer screens | primer3-py 2.4.0 ΔG, 250 primers and 100 pairs | Spearman ρ −0.78 / −0.74 / −0.51 (heuristic; 2026-11-11) |
| 16 | Live remote BLAST | NCBI, public pUC19 fragment, `nt` (2026-11-13) and `core_nt` (2026-11-17, RID FR8EK6FN014) | Expected vector hits, 100 % identity and coverage |
| 17 | Literature providers | PubMed, Europe PMC, OpenAlex live, one neutral query (2026-11-12) | 29 records, no provider error; two compared with PubMed |
| 18 | RNA MFE structures; hairpin screen | ViennaRNA 2.8.0 (2026-11-13) | Known values; screen finds 86 % of MFE hairpins, 35 % of candidates favorable alone |
| 19 | Variant normalization | bcftools 1.25 published test outputs (2026-11-13) | 29/29 split-and-normalized alleles; REF check as `-cx` |
| 20 | ORF calls | NCBI ORFfinder web service, pUC19, code 11, four settings (2026-11-13) | 69/69 ORFs identical; minimal length excludes the stop codon there |
| 21 | HGVS descriptions | Mutalyzer 3.2.0.dev0 `description_extract`, 11 synthetic pairs (2026-11-13) | 11/11 |
| 22 | Instability-index weights | ExPASy ProtParam, 420 probes (2026-11-13) | 399/400; KQ 24.68 there, 24.64 here |
| 23 | Python 3.10 runtime | CPython 3.10.11 embeddable (2026-11-12, again 2026-11-17) | Full suite, 0 failures |
| 24 | Local custom BLAST database | BLAST+ 2.17.0 `makeblastdb` and `blastp` | Built and searched in the suite |
| 25 | ORF calls against curated gene models | RefSeq annotation of *E. coli* K-12 MG1655, NC_000913.3, 4,294 CDS (2026-11-20, `scripts/benchmarks/orf_refseq.py`) | 4,250 found at their stop codon (98.98 %); all 44 misses shorter than the 90-nt minimum |
| 26 | HGVS on curated variants | 1,500 ClinVar names on 6 RefSeq transcripts (2026-11-20, `test_hgvs_clinvar_benchmark`) | c. 1,489 identical, 11 equivalent split delins; p. 1,186/1,186 |
| 27 | Genome-length input | *E. coli* K-12 genome, every analysis (2026-11-20, `scripts/benchmarks/genome_scale.py`, docs/BENCHMARKS.md) | All complete; results identical to the code of `a2898aa` on 400-kb segments |
| 28 | Live remote BLAST against `refseq_rna` | NCBI, public GAPDH NM_002046.7 nt 301-700 (2026-11-20, RID FZ5HPRV0014) | Not completed: still queued at NCBI after 45 minutes; the time-out and RID resume behaved as designed (docs/BENCHMARKS.md) |

### Still open (2026-11-20)

| Validation | Blocker | Route |
|---|---|---|
| NEBcutter comparison | Web application without an interface | Substance covered by validations 1, 2, 13, 14 |
| Local BLAST on a real database | Done 2026-11-18 against the owner's `refseq_rna` (21 volumes, 81 GB, VERIFIED): `tests/test_blast_refseq_rna.py` (opt-in, 4 searches) passed. It found and fixed the E = 0 parsing defect and the runtime views left behind (`docs/CHANGES.md`, Phase 8, G/H) | Protein databases (`swissprot`) not yet run locally |
| Instability weight KQ | Guruprasad et al. 1990 not freely accessible | Read Table I of the paper |
| ORFs across the origin vs ORFfinder | ORFfinder's web form treats sequences as linear | Standalone ORFfinder (Linux) or a curated circular set |
| Running bcftools itself | No Windows build; WSL not installed | WSL or Linux (approval) |
| Crossref live check | Not part of the 2026-11-12 query | One neutral live query |
| CFD scoring, genome-wide off-targets | CRISPR work excluded by the owner (2026-11-17) | Owner decision |
| primer3-py comparisons on 2026-11-17 | Windows application control blocked the compiled module that day (not bypassed) | Resolved: ran and passed on 2026-11-18 (Phase 7.1); also passed 2026-11-02 and 2026-11-11 |

---

## 18. How to keep this document honest

1. Never move a row to **Independently validated** without naming the
   external reference and the observed numbers.
2. **Execution-tested** requires that the output was inspected, not merely
   that no exception was raised.
3. A green test suite does not change any status in this table. All 19
   confirmed defects live in code the 109 tests report as passing.
4. When a defect is fixed, cite the test that would now catch it.
5. Re-check the "advertised-but-absent" table (§16) at the end of Phase 6;
   every row must be implemented, removed from the interface, or
   explicitly labeled unavailable to the user.
6. `tests/test_documentation_consistency.py` checks that every function
   named in this table exists in the code. Before changing an execution
   status, check the row against line coverage (Phase 7, 2026-11-17: the
   check found rows marked "Execution-tested" whose functions no test ran,
   and rows marked "Reachable" whose views tests had driven).

---

## 19. Web application and website (Phase 11, plans 1 to 5; plan 5 on branch `web/05-website`, not merged, not pushed)

Sections 1 to 18 describe the terminal software. This section lists what
exists in the browser version under `web/`. It runs the same engine, so the
scientific status of an analysis is the one in its section above; the rows
here state only the status of the web interface and the bridge.

| Web feature | Engine behind it | Implementation | Execution | Notes |
|---|---|---|---|---|
| Engine in the browser (Pyodide, Web Worker, cancel with restore) | all | Implemented | Execution-tested (Vitest, Playwright, `web/engine/tests`) | Self-hosted; no third-party host is contacted: the e2e test `web/tests/e2e/privacy.spec.ts` records every request of the page and its engine worker from boot through loading pUC19 and an ORF run and finds only same-origin ones. A fatal engine failure during a call restarts and restores the worker. |
| Same results as native CPython | characterization scenarios | Implemented | Integration-tested: identity job, 636 scenarios inside Pyodide | 4 listed differences, all BLAST environment checks (paths, `os.link`); 0 unexpected. Run locally under Node, not in a browser page. |
| Sequence loading (paste, file, examples), record switcher, type declaration | section 1, `core.alphabets` | Implemented | Execution-tested | Mirrors the terminal's type rules. |
| Sequence overview with method and limits | section 2 | Implemented | Execution-tested | The Sequence tab is listed below. |
| ORF analysis (six-frame and circular maps, table, selection, CSV) | section 3 | Implemented | Execution-tested | The selected ORF feeds the RNA and Protein modules (plan 2). |
| Autosave in the browser; project file (export, import, validation) | none | Implemented | Execution-tested | Not tested with browsers other than the one named in `docs/PHASE11_CONTINUATION.md`. |
| Sequence tab: virtualized viewer, ruler, complement, selection, FASTA download, IUPAC motif search | section 2, `core.api.find_motif` | Implemented | Execution-tested (genome scale: see `docs/PHASE11_CONTINUATION.md`) | Hands a selected range to the Primer module as its target. |
| RNA analysis: overview, translation, features with paged hairpin screen, report, RNA sequence, structure tab | section 4 | Implemented | Execution-tested | The structure tab states that energy-based folding (ViennaRNA) is available in the desktop/terminal version; ViennaRNA is not shipped in the browser. |
| Protein analysis (from a selected ORF or a protein record) | section 5 | Implemented | Execution-tested | |
| Restriction analysis, restriction map, digest and gel, complete report | section 6 | Implemented | Execution-tested | The overview analysis and the digest start on a click; the overview analysis on a 4.6-Mb genome with 22 enzymes finishes in 37 s in the browser (Edge) and 25 s natively since 2026-12-01 (the sequence is validated once per analysis, results bit-identical; before, it did not finish within 600 s; times in `docs/BENCHMARKS.md` and `docs/PHASE11_CONTINUATION.md`). RNA records are refused, as `core.api` does. |
| Cloning analyses (planner, single-enzyme, two-enzyme strategy) | section 7 | Implemented | Execution-tested | The ranked list is capped at 100 strategies in the web. |
| Primer design (pairs, restriction-site design, single primer) | section 8 | Implemented | Execution-tested | The web shows amplicon starts 1-based. |
| Results of the new modules equal the native results | sections 2 to 8 | Implemented | Integration-tested: `identity-modules.spec.ts`, 16 cases, browser digest equals native digest | Run in Edge locally. |
| Mutation analysis (comparison, statistics, coding consequences with HGVS, report, self-test) | section 9 | Implemented | Execution-tested | HGVS texts come from the engine. The IUPAC-R record needs its type declared first (engine). |
| Variant analysis (load, add, normalize, filter, statistics, analyze, compare, cohort, export VCF and TSV, report, self-test) | section 10 | Implemented | Execution-tested | The variant set is autosaved as a replay log. A generated VCF of 100,000 records loads in 4 to 10 s and its statistics take about 1 s (Edge, 2026-12-02). Fixed decimals follow Python rounding. |
| Variants in primer and guide binding sites | section 10, `core.api.cross_check_variants` | Implemented | Execution-tested | Not shown for ORF-restricted CRISPR results. |
| CRISPR guide design (target discovery for four systems) | section 11 | Shown as Limited (UI only; CRISPR code untouched) | Execution-tested | No CFD score, no genome-wide off-target search (the page says so). At genome scale target discovery did not finish in the browser within 10 minutes (4.6 Mb); 1 Mb took 22 to 61 s in four recorded runs, natively 21 s (`docs/PHASE11_CONTINUATION.md`). |
| Reports and export (session status, JSON and Markdown report, per-result JSON) | all | Implemented | Execution-tested | The browser report digest equals the native one. The text stays in the worker and the page reads it in windows; a report too large for the browser's memory gives the engine's red ERROR instead of an engine restart. The complete JSON report downloads in 12.5 s on the 4.6-Mb genome (85 MB, Task 10 run) and in 69 s on the generated 1-Mb input (798 MB, final fix wave). |
| Help (user guide in the app) | none | Implemented | Execution-tested | |
| Results of the plan-3 modules equal the native results | sections 9 to 11 | Implemented | Integration-tested: `identity-modules.spec.ts`, 8 more cases | Run in Edge locally. |
| Literature search (PubMed, Europe PMC, OpenAlex, Crossref; result list, article detail, five export formats) | section 13, `core.api.literature_search`, `core.api.export_literature` | Implemented | Execution-tested over recorded provider responses and local stand-ins; never against a live provider from a test | The page asks before anything is sent. Runs in a second Web Worker (the network worker). One recording of the live providers was made on 2026-12-07; the tests' timings over the stand-ins are not provider timings. `sort_by` date or citations is applied by the web layer's call of the engine's `sort_articles` but has no effect in `core.api.literature_search` (open point). PubMed, Europe PMC and OpenAlex are the default sources; Crossref can be added. |
| BLAST search on NCBI's servers (consent, job status with resume by request ID, hits, evidence, taxonomy, compare, exports, self-test) | section 12, `core.api.export_blast` | Implemented; needs the relay | Execution-tested over recorded NCBI responses and local stand-ins; not against a deployed relay and not against live NCBI | Works on the live site only after the owner deploys the relay (`web/relay/README.md`) and sets `PUBLIC_BLAST_RELAY_URL` in the site build; without it the module says so and sends nothing. The relay is tested natively with a stand-in for NCBI; its Durable Object path has never run on Cloudflare. Local BLAST+ is not offered in the browser. In Pyodide one self-test check (`nested_runtime_alias`) fails (`os.link` is missing) and is shown as FAIL. |
| Results of literature and BLAST equal the native results | sections 12 and 13 | Implemented | Integration-tested: `identity-modules.spec.ts`, 11 more cases over the recordings | Run in Edge locally. |
| AI Experiment Planner | none | Not implemented | Not applicable | Shown as "Coming soon". |
| Public website (landing, features, validation, documentation, download, about, Impressum, privacy, 404) | none | Implemented; not published | Execution-tested (`web/tests/build`, `site.spec.ts`, Lighthouse) | Impressum and privacy policy still hold three owner markers (name, address, contact e-mail) and have not been checked by the owner's legal advisor. Browser tests ran in Edge locally; none in Firefox or Safari. |
| Hero film on the landing page | none | Partially implemented: the slot exists, the film does not | Execution-tested with a test film | The page shows the logo still. |
| Deployment to synapse-gen.com (`deploy-site.yml`, release-ready check, staging) | none | Implemented; switched off | Scripts execution-tested; the workflow has never run on GitHub | Owner steps in `docs/DEPLOYMENT.md`. The relay's deployment is a separate owner step. |
