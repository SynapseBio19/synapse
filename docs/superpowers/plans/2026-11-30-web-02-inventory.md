# Web plan 2: inventory of values shown by the terminal (design §6.3a)

For each terminal view: every value it prints, where it comes from, and what the web app does about it.
"Engine" paths are keys of `core.api.analyze_rna(...).data` (the dict built by `analyses._rna.summary.analyze_rna`).
Fixed wording (headers, method lines, interpretation sentences) is not listed.

## RNA

Terminal entry: `ui/rna_menu.py` `run_rna_analysis_ui` (line 954) calls
`analyses._rna.pipeline.analyze_rna_from_pipeline(dna, pipeline=..., selected_orf=...)`, then offers six views
(menu at line 1001). The bridge (`web/engine/synapse_bridge/modules_rna.py`, `run_rna`) calls
`core.api.analyze_rna` on `core.pipeline.SynapsePipeline.get_rna_source_dna()` (selected ORF, else the selected
DNA) with the selected ORF's genetic code (`analyses.rna.orf_genetic_code`), as the terminal does.

### What `analyze_rna_from_pipeline` adds

| Added value | Source | Needed by the web views | Action |
|---|---|---|---|
| `pipeline_input.source` ("Selected ORF" / "Full DNA Sequence") | `analyses._rna.pipeline.resolve_rna_source` | yes (source line) | none: bridge `source_label` from `core.pipeline.get_rna_source_dna()` ("Selected ORF" / "Selected DNA", the label of plan 2) |
| `pipeline_input.mode` ("orf" / "full_sequence") | same | yes (ORF fields or whole-record fields) | none: follows from `source_label` |
| `pipeline_input.selected_orf` (rank, strand, frame, status) | the selected ORF dict | yes | none: bridge `selected_orf` = the session's selected-ORF view (`session._selected_orf_view`: rank, strand, frame, start, stop, length, status, genetic code) |
| `pipeline_input.dna`, `pipeline_input.dna_length` | the resolved source DNA | length yes, DNA preview yes | none: `length` (equal to `dna_length`, both count the normalized source); bridge `dna_preview` = `analyses.rna.create_rna_preview(source DNA)` |
| all other keys | `analyze_rna(source, genetic_code=orf_genetic_code(orf))` | — | none: the bridge test proves them equal to `core.api.analyze_rna` for both sources |

### Large fields replaced in the view

Lists, as `{"total": n, "first": [≤ 500 items]}`, read through `page(result_id, <path>, offset, limit)`:
`gc_profile`, `complexity_profile`, `homopolymers`, `poly_a`, `poly_u`, `structure.hairpins`,
`structure.homopolymers`, `start_stop.starts`, `start_stop.stops`, `ambiguity.ambiguous_positions`,
`quality.invalid_positions`, `codon_usage.ambiguous_codons`, `translation_frames.frames.<i>.codons`,
`translation_frames.best_frame.codons`.

Texts, as `{"total": n, "first": [≤ 500 characters], "preview"?}`, read through
`text_window(result_id, <path>, start, length)`: `rna`, `complement`, `reverse_complement` (with `preview` =
`create_rna_preview`, the terminal's 30 … 30 form), `translation_frames.frames.<i>.protein`,
`translation_frames.best_frame.protein`.

### 1 RNA Overview (`print_rna_overview`, line 758)

| Value shown | Source | Action |
|---|---|---|
| Source | `pipeline_input.source` | none: `source_label` |
| ORF, ORF length, Strand, Reading frame, ORF status | `pipeline_input.selected_orf` (rank formatted `ORF-%03d`), `pipeline_input.dna_length` | none: `selected_orf`, `length` |
| Sequence length, "Selected ORF: None", Analysis scope | `pipeline_input.dna_length`; fixed text by mode | none: `length`, `source_label` |
| RNA length, GC content, AU content, Complexity | `summary.length`, `summary.gc_content`, `summary.au_content`, `summary.complexity` | none |
| Ambiguous bases, Invalid symbols | `summary.ambiguous_count`, `summary.invalid_count` | none |
| Status (INVALID / VALID - IUPAC ambiguity / VALID - Unambiguous) | `ui/rna_menu.py` 826–835 from `quality.invalid_count`, `quality.ambiguous_count` | none: the engine's booleans decide it (`quality.valid` = invalid_count == 0, `quality.unambiguous` = no ambiguous and no invalid symbol); the view only picks the label |
| AUG starts, Stop codons | `summary.start_count`, `summary.stop_count` | none |
| Feature score, Classification | `feature_score.score`, `feature_score.classification` | none |

### 2 Translation & Codon Analysis (`print_rna_translation_report`, line 19)

| Value shown | Source | Action |
|---|---|---|
| Per frame +1..+3: Codons, Protein length, Stop detected, Stop position, Protein preview (first 60) | the terminal recomputes `analyze_rna_three_frames(rna, genetic_code=genetic_code)`; equal to `translation_frames.frames[i].codon_count`, `.protein_length`, `.complete`, `.stop_position`, `.protein` (bridge test) | none |
| Longest/complete frame by heuristic | `translation_frames.best_frame.frame` | none |

### 3 RNA Features (`print_rna_feature_report`, line 64)

| Value shown | Source | Action |
|---|---|---|
| Screening score, Screening band, interpretation lines | `feature_score.score`, `.classification`, `.reasons` | none |
| Complexity | `complexity` | none |
| Homopolymers, Poly-A regions, Poly-U regions | `len(homopolymers)`, `len(poly_a)`, `len(poly_u)` | none: `total` of the reshaped lists (also `summary.homopolymer_count`) |
| Hairpin candidates | `structure.hairpin_count` | none |
| AUG starts, Stop codons | `start_stop.start_count`, `start_stop.stop_count` | none |

### 4 Complete RNA Report (`print_rna_report`, line 114)

| Value shown | Source | Action |
|---|---|---|
| Input context and transcription block (source, ORF fields, lengths, scope) | `pipeline_input.*` as in the overview | none: `source_label`, `selected_orf`, `length` |
| RNA length; GC/AU content or GC/AU ranges; GC skew, AU skew | `length`; `content_ranges.ambiguous` chooses `gc_content`/`au_content` or `content_ranges.gc_min/gc_max/au_min/au_max`; `gc_skew`, `au_skew` | none |
| Base composition A, U, C, G (count, %) | `base_counts`, `base_percentages` | none |
| Estimated ssRNA MW (value or range) | `molecular_weight.min/max/ambiguous` | none |
| Normalized entropy | `complexity` | none |
| Resolved codons, Unique codons, Codon diversity, GC3 | `codon_usage.total_codons`, `.unique_codons`, `codon_diversity`, `codon_usage.gc3_content` | none |
| Kozak context, score, classification | `kozak.available/context/score/classification` | none |
| Shine-Dalgarno, SD distance | `shine_dalgarno.detected/motif/distance_to_start` | none |
| Homopolymer regions (base, length, start-end) | `homopolymers[]` | none (paged) |
| Poly-A / Poly-U region counts | `len(poly_a)`, `len(poly_u)` | none (`total`) |
| Potential hairpins, including G-U pairs, first 5 hairpins | `structure.hairpin_count`, `.hairpin_count_with_gu`, `structure.hairpins[:5]` | none (paged) |
| Standard / ambiguous / invalid counts, ambiguous %, Status | `quality.*`; status from `quality.valid` and `quality.ambiguous_count` (`ui/rna_menu.py` 451–461) | none: label from engine booleans as in the overview |
| IUPAC ambiguous base composition with meanings | `ambiguity.ambiguous_counts`, meanings `analyses.rna.RNA_AMBIGUOUS_CODES` (engine constant) | none: bridge `iupac_meanings` for the codes present |
| Ambiguous positions, invalid symbols | `ambiguity.ambiguous_positions[]`, `quality.invalid_positions[]` | none (paged) |
| Complement, reverse complement previews | `create_rna_preview(complement)`, `create_rna_preview(reverse_complement)` (`analyses`) | none: `preview` of the reshaped texts |
| DNA / RNA preview | `create_rna_preview(dna)`, `create_rna_preview(rna)` | none: `dna_preview`, `rna.preview`. Finding: the terminal passes `analysis.get("dna", "")` (line 1039), a key `analyze_rna` does not set, so its DNA preview line is empty; the terminal is left unchanged |
| AUG start / stop counts and first 20 positions | `start_stop.start_count/stop_count`, `start_stop.starts/stops[:20].position_1_based` | none (paged) |
| Three-frame translation preview | `translation_frames.frames[i].protein[:60]` | none |
| Screening score, band | `feature_score` | none |
| RNA summary block | `summary.*` | none |

### 5 RNA Sequence (`print_rna_sequence_view`, line 854)

| Value shown | Source | Action |
|---|---|---|
| Length; the RNA in lines of 60 with 1-based ranges | `rna` (`len`, slices) | none: `rna.total`, windows through `text_window` |

### 6 Secondary Structure (`print_rna_secondary_structure`, line 895)

| Value shown | Source | Action |
|---|---|---|
| Tool and version, energy model, temperature, length, reason when unavailable | `analyses.rna_structure.predict_secondary_structure(rna, hairpin_candidates=structure.hairpins)` fields `version`, `energy_model`, `temperature_c`, `length`, `available`, `reason` | none: bridge `rna_structure` calls `core.api.rna_secondary_structure(source, include_hairpin_screen=False)` on the same source (equal data apart from the candidate fields, bridge test) |
| MFE, paired positions, MFE hairpins, structure lines | `mfe_kcal_per_mol`, `paired_fraction`, `mfe_hairpins`, `structure` (only with ViennaRNA) | none |
| Screen candidates, favorable alone, supported by MFE | `len(hairpin_candidates)`, `candidates_favorable`, `candidates_in_mfe` (the RNA analysis' candidates annotated; only with ViennaRNA) | not in the web app: ViennaRNA is not shipped, and the structure result keeps no second copy of the candidates |
| Warnings, limitations | `warnings`, `limitations` | none |
| Hairpin screen | the terminal reuses the RNA analysis' `structure.hairpins` (it computes no screen of its own) | none: the structure tab pages the current RNA result's own `structure.hairpins` (`page(<rna result id>, "structure.hairpins", …)`, read-only, only while `hasCurrent("rna")`); the structure path never runs `rna`, and neither result ever replaces the other's id |

### Web deviations and the base of every position field (audited against the engine source)

- Tab 6 is named "Secondary Structure (ViennaRNA)" in the web app; the terminal's "(ViennaRNA, optional)" refers to
  installing the package, which the browser version does not offer. The tab is reachable whatever the RNA run's
  status is; only its hairpin-screen part needs the current RNA result.
- Translation tab, also engine fields: `codon_usage.total_codons`, `.unique_codons`, `.codon_counts` (table),
  `.gc3_content`, `codon_diversity` and `genetic_code` (the terminal shows these in the report's codon statistics).
- Fragment ends (web view, R18): the fragment table also names each fragment's left and right end. The page matches the
  engine's `fragments[].cut_events` (enzyme, `position_1based`) to the fragment's own `start_0based` / `end_0based_exclusive`
  (same boundary), then looks up that cut in the engine's site data: `restriction_map[]` (`overhang_sequence`, by enzyme and
  `top_cut`), digest `cuts[].cut_info.overhang` (Type IIS) and the enzyme database (`overhang_type`, `is_blunt`). A field the
  engine does not give is shown as "not reported", never derived; a molecule's own end is "Sequence start" / "Sequence end".
  End compatibility between fragments: reported by the engine only in cloning (see Cloning Analysis, Task 9); the fragment
  table carries a one-line hint to that tab.
- Position fields, as shown (no conversion unless stated):
  - `structure.hairpins[].start/end`: 1-based inclusive (`_rna/structure.py` 163-167); shown as they are.
  - `homopolymers[]`, `poly_a[]`, `poly_u[]` `.start/.end`: 1-based inclusive (`_rna/composition.py` 647-651, 694-698, 716-720); shown as they are.
  - `mfe_hairpins[].start/end`: 1-based inclusive (`rna_structure.py` 83-84); shown as they are.
  - `gc_profile[]` / `complexity_profile[]`: `start_1_based`/`end_1_based` shown (the plain `start`/`end` are 0-based, unused).
  - `start_stop.starts[]` / `.stops[]`: `position_1_based` shown (`position` is 0-based, unused).
  - `translation_frames.frames[].stop_position`: 1-based (`_rna/coding.py` 352); shown as it is.
  - `ambiguity.ambiguous_positions[]`, `quality.invalid_positions[]`: `position_1_based` shown.
  - Selected ORF `start`/`stop` (session): 0-based, converted with `displayRange` for the source line.

Result of the inventory: no RNA value the web views need is computed only in `ui/`; nothing is moved, `ui/` and
`analyses/` are unchanged.

## Protein

Terminal entries (`synapse_gen/app.py`): a protein record calls `ui/protein_menu.py`
`run_protein_analysis_from_record(record.sequence, name=record.identifier, pipeline=...)` (line 1070); a DNA/RNA
record with a selected ORF calls `run_protein_step` → `run_protein_analysis_from_orf(orf["sequence"], orf_id="ORF-%03d",
strand, reading_frame=orf["frame"], orf_status, genetic_code=orf["genetic_code"])` (line 1111); without a selected ORF
`show_protein_requires_orf` prints three NOTEs. Both entries open `protein_analysis_menu` (menu at line 909) with five
views. The bridge (`web/engine/synapse_bridge/modules_protein.py`, `run_protein`) calls `core.api.analyze_protein(record)`
for a protein record and `core.api.analyze_protein_from_cds(<the pipeline's selected ORF>, sequence_type="DNA")` for a
DNA/RNA record (the ORF's own genetic code; first codon read as the initiator Met unless the ORF is 5'-partial, the same
rule as the terminal's `orf_status` test, `analyses._orf.finder.orf_has_start_codon`). Without a selected ORF the input
error is the terminal's three NOTE lines, joined by line breaks, with line 2 naming the web app's sidebar entry (see
"Web deviations"): "No ORF has been selected." / "Please run ORFs first and select an ORF." / "Protein Analysis will
not use the full DNA sequence as a fallback."; the view shows the same text as a NOTE without calling the bridge
(`proteinFormat.ts` `NO_ORF_SELECTED`, built with `labelOf("orfs")`; its unit test checks it against the bridge's own
message, recorded in the engine-generated fixture).

### What the terminal's menu adds to the engine's data

| Added value | Source | Needed by the web views | Action |
|---|---|---|---|
| The analysis shown (`analyze_complete_protein(protein)` + `calculate_protein_molecular_weight(protein, translation)` + `translation`) | `protein_analysis_menu` 939–1002 | yes | none: equal to the api data and to what the terminal stores in its pipeline (`context.store_protein_analysis`), field for field, for both entries (bridge tests `test_terminal_computation_agrees_with_api`, driven through `run_protein_step` and `run_protein_analysis_from_record`) |
| `translation.reading_frame` set to the ORF's frame (−3 for pUC19 ORF 1) | `protein_analysis_menu` 948–951 | yes (Reading frame lines) | none: the only shown field that differs from the api data ("+1": the CDS is translated in its own frame +1; the terminal stores "+1" too). It is the selected ORF's `frame`, a label of the input; the bridge carries `selected_orf` (session `_selected_orf_view`) and the views show `selected_orf.frame` |
| Source, ORF id, ORF length, strand, ORF status | keyword arguments of `run_protein_analysis_from_orf` | yes (Input blocks) | none: `source_label` ("Selected ORF" / "Protein record") and `selected_orf` (rank → `ORF-%03d`, `length`, `strand`, `status`) |
| ORF id of a protein record (`orf_id=name`, the record identifier, printed as "ORF") | `run_protein_analysis_from_record` | yes | none: the record's identifier from the page's record info; the web labels it "Record" |

### Values computed in `ui/protein_menu.py` (moved, design §6.3a)

Moved into `analyses/_protein/interpretation.py` (exported by `analyses.protein`) with the terminal's thresholds,
labels and arithmetic. Changed in the move: `charge_interpretation` and `stability_interpretation` take the values
they need (`charges`, the instability index) instead of the whole analysis; `charge_interpretation` treats
`charges=None` like an empty dict; the most-abundant and flexibility-range expressions became functions. The
terminal's helpers now call them with the same values, and the bridge adds `interpretation = interpret_protein(<whole result>)`. The terminal's rendered five
views for eleven scenarios (nine protein records reaching every branch, pUC19 ORF 1, a 5'-partial ORF) were recorded
before the move in `tests/fixtures/terminal/protein_views.json`; `tests/test_rendered_menus.py`
(`ProteinViewSnapshotTests`) proves them identical after the move. Native tests: `tests/test_protein_interpretation.py`.

| Value shown | Was | Now |
|---|---|---|
| Applicability level and reason (length < 15 LOW, < 30 MODERATE, else STANDARD) | `_sequence_applicability` | `sequence_applicability` → `interpretation.applicability` |
| Hydropathy label from GRAVY (±1.0, ±0.3) | `_hydropathy_interpretation` | `hydropathy_interpretation` → `interpretation.hydropathy` |
| Charge label from the net charge at pH 7.4 (else 7.0), ±1 | `_charge_interpretation` | `charge_interpretation` → `interpretation.charge` |
| Stability label from the instability index (40) | `_stability_interpretation` | `stability_interpretation` → `interpretation.stability` |
| Most abundant residue and its count (first of equal counts) | `max(counts.items())` in views 3 and 5 | `most_abundant_residue` → `interpretation.most_abundant` |
| Flexibility average, minimum, maximum | `sum/min/max` of `flexibility[].score` in view 4 | `flexibility_summary` → `interpretation.flexibility` (None when the protein is shorter than the window) |

Not moved (display only): the status label from `quality.valid` / `quality.fully_resolved` (the engine's booleans
decide it, the view picks the words); the extra overview sentence for a length < 30 (shown when the engine's
applicability level is not STANDARD, the same condition); the codon result text (STOP / amino acid / possibilities
joined by "/" / "?") from `codon_records[].status/amino_acid/possibilities`; the composition order (count down, then
code); the amino-acid names, three-letter codes and classes (engine table `data.amino_acids.AMINO_ACIDS`, carried by
the bridge as `amino_acids` for the residues present).

### Large fields replaced in the view

Lists, as `{"total": n, "first": [≤ 500 items]}`, read through `page(result_id, <path>, offset, limit)`:
`translation.codon_records`, `hydropathy`, `flexibility`, `hydrophobic_regions`, `transmembrane_domains`,
`quality.invalid_positions`. Texts, as `{"total": n, "first": ≤ 500 characters}`, read through `text_window`:
`protein`, `translation.rna`, `translation.protein`.

### 1 Protein Overview (`_print_protein_overview`, line 310)

| Value shown | Source | Action |
|---|---|---|
| Input: source, ORF, ORF length, strand, reading frame, ORF status, protein length | see "What the menu adds"; `length` | none |
| Length, Sequence, Translation Complete/Partial | `length`, `protein`, `translation.stop_found` | none (`protein` beyond 500 aa: the first 500 and a pointer to view 2) |
| Standard, Sec/Pyl (U, O), ambiguous, invalid residues, Status | `quality.standard_residues/nonstandard_residues/ambiguous_residues/invalid_residues`; status from `quality.valid/fully_resolved` | none |
| Molecular weight (value or range), pI, GRAVY, instability index, aliphatic index, aromaticity | `molecular_weight.min/max/ambiguous`, `pI`, `gravy`, `instability_index`, `aliphatic_index`, `aromaticity` | none; the guide's "What the numbers mean" sentences beside MW, pI, GRAVY, II |
| Composition groups | `properties.*_percentage` | none |
| Applicability level, reason | `interpretation.applicability` | moved (above) |

### 2 Translation & Sequence (`_print_translation_and_sequence`, line 383)

| Value shown | Source | Action |
|---|---|---|
| "Translation context: Not supplied." (protein record) | `translation` is None | none |
| Reading frame, first codon, AUG at start, codons processed | `selected_orf.frame` (see above), `translation.start_codon/starts_with_aug/codons_processed` | none |
| Start codon/detected, stop codon, complete endpoint, trailing nucleotides, translation status | `translation.start_codon/stop_codon/stop_found/trailing_nucleotides` | none |
| Codon translation (number: codon → result) | `translation.codon_records[]` | none (paged) |
| Protein sequence in lines of 60 with 1-based ranges, length | `protein` | none: windows through `text_window`; the page writes the line ranges (0-based slice → 1-based inclusive) |
| Applicability block | `interpretation.applicability` | moved |

### 3 Amino Acid Composition (`_print_amino_acid_composition`, line 481)

| Value shown | Source | Action |
|---|---|---|
| AA, 3L, name, type, count, percent | `composition.counts`, `percentages`, `AMINO_ACIDS` | none: `amino_acids` from the bridge |
| Resolved / unresolved residues | `composition.resolved_length`, `composition.ambiguous_count` | none |
| Composition groups | `properties` | none |
| Most abundant residue, occurrences / resolved, relative abundance | `interpretation.most_abundant`, `composition.resolved_length`, `percentages[residue]` | moved (residue and count) |

### 4 Physicochemical & Structural Properties (`_print_physicochemical_structural`, line 564)

| Value shown | Source | Action |
|---|---|---|
| Key properties | as in view 1 | none |
| Hydropathy, charge, stability labels | `interpretation.hydropathy/charge/stability` | moved |
| Net charge at pH 5.0, 7.0, 7.4, 9.0 | `charges` | none |
| Extinction: wavelength, Trp, Tyr, Cys, all Cys reduced, max. disulfide form, disulfide pairs, unpaired Cys | `extinction_coefficient.wavelength_nm/tryptophan/tyrosine/cysteine/reduced_cysteine/oxidized_cysteine/disulfide_pairs/unpaired_cysteine` (the terminal's `_safe_extinction_values` only falls back between key names) | none; the guide's sentence beside the coefficient |
| Helix, turn, sheet propensity | `secondary_structure.helix/turn/sheet` | none |
| Hydrophobic regions, TM regions (start-end, hydropathy) | `hydrophobic_regions[]`, `transmembrane_domains[]` | none (paged) |
| Signal peptide prediction, evidence | `signal_peptide.predicted/evidence` | none |
| Flexibility average, minimum, maximum | `interpretation.flexibility` | moved |

### 5 Complete Protein Report (`_print_complete_protein_report`, line 732)

| Value shown | Source | Action |
|---|---|---|
| 1 Input … 8 Interpretation | the fields of views 1–4; TM-like region count = `transmembrane_domains.total` | none / moved as above |

### Web deviations and the base of every position field (audited against the engine source)

- The selected ORF and the protein record are the only sources, as in the terminal; there is no whole-DNA fallback.
- A protein containing X has an undetermined molecular weight (`molecular_weight.min` None, `undetermined` True); the
  terminal stops with a TypeError in `_protein_key_properties` (left unchanged, noted in the snapshot test). The web
  shows "Undetermined (known residues: N Da)" from `known_mass`.
- The protein record's identifier is labeled "Record" (the terminal prints it as "ORF").
- The no-ORF note: lines 1 and 3 are the terminal's word for word; line 2 reads "Please run ORFs first and select an
  ORF." (the web sidebar's entry, `labelOf("orfs")`) instead of the terminal's "Please run [2] ORF Analysis first and
  select an ORF.", which names a terminal menu number the browser does not have. The bridge's input error carries the
  same web text (`modules_protein.NO_ORF_SELECTED`); the bridge test checks lines 1 and 3 against the terminal's own
  `show_protein_requires_orf` output.
- Position fields, as shown (no conversion unless stated):
  - `translation.codon_records[].number`: 1-based (`_protein/translation.py`, `codon_index + 1`); shown as it is.
    (`.start`/`.end` are 1-based inclusive, `start + 1` / `start + 3`; not shown, as in the terminal.)
  - `translation.stop_position`: 1-based (`start + 1`); not shown, as in the terminal.
  - `hydrophobic_regions[]`, `transmembrane_domains[]` `.start/.end`: 1-based inclusive (`_protein/profiles.py`,
    `start + 1` / `start + window`, merged intervals keep them); shown as they are.
  - `hydropathy[]`, `flexibility[]` `.start/.end`: 1-based inclusive; not shown (only the flexibility range).
  - `signal_peptide.hydrophobic_core.start/end` (1-based inclusive) and `.cleavage_site` (1-based position of the −1
    residue): not shown, as in the terminal.
  - `quality.invalid_positions[]`: `position_1_based` (the plain `position` is 0-based); not shown, as in the terminal.
  - Protein sequence lines: the page converts 0-based window offsets to 1-based inclusive ranges.
  - Selected ORF `start`/`stop` (session): 0-based, converted with `displayRange` for the source line.

Result of the inventory: six values were computed only in `ui/` and are moved (`analyses/_protein/interpretation.py`);
`ui/protein_menu.py` calls them and prints what it printed before.

## Restriction & cloning

Terminal entries (`synapse_gen/app.py` 463–466, `ui/restriction_menu.py` `run_restriction_cloning_ui`, line 521): the
selected record (an RNA record read in the DNA alphabet) with its topology goes to `run_restriction_analysis_ui`
(line 469, four views) or `ui/cloning_menu.py` `run_cloning_analysis_ui` (line 961, three analyses, the insert chosen
from the records of the same file). The bridge (`web/engine/synapse_bridge/modules_restriction.py`) calls the
`core.api` wrappers added for this module, each a thin call of the engine function the terminal calls (native tests:
`tests/test_api_restriction_cloning.py`; every result equals the direct engine call):

| Bridge function (store run id) | `core.api` | Engine call the terminal makes | Terminal view |
|---|---|---|---|
| `enzymes()` | none (engine database) | `RESTRICTION_ENZYMES`, `TYPE_IIS_ENZYMES` | enzyme lists (`_synapse_ui_select_enzymes`, line 167) |
| `run_restriction_analysis` ("restriction_analysis") | `restriction_analysis` | `analyze_restriction(dna, enzymes, topology)` (lines 273, 446) | Restriction Overview, Restriction Map, Complete Restriction Report |
| `run_digest` ("restriction", alias `run_restriction`) | `restriction_digest` + the bridge's `get_gel_band_prediction(digest)` | `get_digest_prediction` = `perform_digest`, `get_gel_band_prediction` (lines 360–365) | Digest & Gel Analysis |
| `run_cloning` ("cloning") | `plan_cloning(top_n)` | `automatic_cloning_planner(v, i, top_n=1 or n, vector_topology, insert_topology)` (cloning_menu 739) | Find best strategy, Show top strategies |
| `run_cloning_design` ("cloning_design") | `design_cloning` | `analyze_cloning(v, i, E, E, ...)` (797) | Single-Enzyme Analysis, "Select enzyme" |
| `run_cloning_evaluation` ("cloning_evaluation") | `evaluate_cloning` | `evaluate_cloning_strategy(v, i, vl, vr, il, ir, ...)` (936) | Two-Enzyme Strategy Analysis |

`api.restriction_digest(...).data` and the terminal's digest are equal (bridge test); the overview's `digest` equals the
digest of the same enzymes; `plan_cloning(top_n=n)` equals `automatic_cloning_planner(top_n=n)`, and the best of
`top_n=1` equals the best of `top_n=5`. `plan_cloning(enzymes=[E])` is not the single-enzyme analysis (it searches
two-end architectures only and reports "NO STRATEGY COULD BE EVALUATED" for one enzyme), so "Select enzyme" has its own
wrapper. Restriction and cloning share no ORF input: the five run ids are not ORF-dependent. The overview analysis
(`restriction_analysis`) is its own cancelable run, separate from the fast digest, with no size limit (the engine takes
minutes on a bacterial genome); a cancel restarts the engine and the store drops the five results (R6).

### What the terminal adds to the engine's data

| Added value | Source | Action |
|---|---|---|
| Gel bands | `get_gel_band_prediction(digest)` (`analyses/_restriction/digest.py:calculate_gel_bands`) | none: the bridge calls it on the api's digest, as the terminal does (`gel_bands`, equal to the overview's own `gel_bands` for the same enzymes) |
| Methylation note per chosen enzyme (digest view) | `get_restriction_enzyme(name)["methylation_note"]` | none: bridge `methylation_notes` {enzyme: note} for the chosen Type II enzymes that have one |
| Type IIS cut table (digest view) | the digest's `cuts` that carry a `strand` | none: bridge `type_iis_cuts` (same cut records, first 500; all cuts page from `cuts`) |
| Design reasons (planner best, two-enzyme report) | `get_design_reasons(analysis)` (`analyses/_cloning/summary.py`: `score.reasons` and `warnings`) | none: bridge `design_reasons` {positive, warnings}; `None` without a best strategy |
| Vector and insert context lines (name, length, topology) | `_cloning_ui_print_sequence_context`, the record | none: bridge `vector_record`, `insert_record` {index, identifier, length, topology} |
| Source line of the restriction views (header, length, topology) | the record | none: the page's record info; `topology` of the run is in `parameters` |

### Values computed in `ui/restriction_menu.py` (moved, design §6.3a)

One: the Type IIS cut notation "(n/m)" printed after the recognition site in the digest's enzyme list
(`cut_top - size`, `cut_bottom - size`). Moved into `analyses/_restriction/sites.py` as `type_iis_cut_offsets(enzyme)`
(exported by `analyses.restriction`); the terminal calls it and `enzymes()` carries it as `cut_offsets`. The terminal's
two enzyme lists were recorded before the move in `tests/fixtures/terminal/restriction_enzyme_lists.json`;
`tests/test_rendered_menus.py` (`RestrictionEnzymeListSnapshotTests`) proves them identical after it. Native test:
`tests/test_restriction_cut_offsets.py`. Nothing in `ui/cloning_menu.py` computes a value (the report printers read
engine fields; the architecture drawing prints the left/right enzymes and the orientation).

### Large fields replaced in the view

Lists, as `{"total": n, "first": [≤ 500 items]}`, read through `page(result_id, <path>, offset, limit)`:
- overview/map/report: `restriction_map`, `enzyme_results.<enzyme>.sites`, `digest.cuts`, `digest.cut_positions`,
  `digest.fragments`, `digest.possible_cuts`, `gel_bands`, `internal_sites.<i>.positions`,
  `sequence_status.ambiguous_positions`, `sequence_status.invalid_positions`;
- digest: `cuts`, `cut_positions`, `fragments`, `possible_cuts`, plus the bridge's `gel_bands` (largest first) and
  `type_iis_cuts`; the engine's result has no such fields, so the bridge keeps both lists beside the stored result
  (`session.extras`, dropped with their result) and `page(result_id, "gel_bands" | "type_iis_cuts", ...)` reads them;
- planner: `strategies`, `valid_strategies`, and in `best`, `strategies.<i>` and `valid_strategies.<i>` the
  `{vector,insert}_definition.{left,right}_analysis.{sites,possible_sites,site_matches}`,
  `{vector,insert}_internal_sites.additional_sites`, `digest.{vector,insert}.{cuts,unique_cut_positions,fragments}`;
  `{vector,insert}_validation.{invalid_positions,invalid_symbols,ambiguous_symbols}`;
  `diagnostics.{vector,insert}.enzyme_diagnostics.<i>.{sites,possible_sites}`;
- single-enzyme analysis: `{vector,insert}.{sites,possible_sites,site_matches}`, the validation lists;
- two-enzyme analysis: the strategy lists of the planner record, the validation lists.

Texts, as `{"total": n, "first": ≤ 500 characters}`, read through `text_window`: `sequence_status.sequence`,
`{vector,insert}_validation.sequence`. Enzyme-sized lists (`enzymes`, `unique_cutters`, `non_cutters`,
`recommended_pairs` ≤ 5) stay whole.

### 1 Restriction Overview and 4 Complete Restriction Report (`print_restriction_report`, line 20)

Both views call the same printer (enzymes: Type II only or "ALL"; topology asked, default the record's).

| Value shown | Source | Action |
|---|---|---|
| Length, topology, enzymes analyzed | `sequence_length`, `topology`, `enzymes` (count) | none |
| IUPAC ambiguous bases (count, first 20 positions) | `sequence_status.ambiguous_positions` (1-based) | none: shown as they are |
| Enzyme table: enzyme, recognition, sites, confirmed, possible, type | `enzyme_results.<e>.recognition_sequence/site_count/confirmed_site_count/possible_site_count/cut_type` | none |
| Restriction map rows: enzyme, site, cut top/bottom, cut type, overhang type, overhang, status | `restriction_map[].enzyme/site_position/top_cut/bottom_cut/cut_type/overhang_type/overhang_sequence/match_status` | none |
| Digest: cut events, physical boundaries, expected fragments, fragments (number, length, "Cut by") | `digest.cut_count/unique_cut_count/fragment_count`, `digest.fragments[].fragment/length/enzymes` | none |
| Predicted gel bands (size, copies) | `gel_bands[].size/copies` | none |
| Unique cutters, non-cutting enzymes | `unique_cutters`, `non_cutters` | none |
| Multiple-site warnings (enzyme, count, positions) | `internal_sites[].enzyme/site_count/positions` | none (`positions` 1-based) |
| Recommended pairs: pair, score/maximum, reasons, warnings | `recommended_pairs[]` | none |
| Interpretation sentence | `digest.cut_count == 0`, else `topology` (words chosen by the page from these two engine values) | none |
| Site events: total, confirmed, possible | `site_statistics.total_site_events/confirmed_site_events/possible_site_events` | none |

### 2 Restriction Map (`_restriction_map_ui`, line 296)

| Value shown | Source | Action |
|---|---|---|
| Enzyme, site, top cut / bottom cut, cut type, overhang (`-` when none) | `restriction_map[].enzyme/site_position/top_cut/bottom_cut/cut_type/overhang_sequence` | none: the same entries as in view 1 (the engine's `create_restriction_map`, equal to `get_restriction_map`, bridge test) |

### 3 Digest & Gel Analysis (`_restriction_digest_gel_ui`, line 344)

| Value shown | Source | Action |
|---|---|---|
| Topology, enzymes, cut events, cut boundaries, fragments | `topology`, `enzymes`, `cut_count`, `unique_cut_count`, `fragment_count` | none |
| Ambiguity-dependent sites NOT counted | `possible_cuts` (total) | none |
| Methylation notes | `methylation_notes` | none |
| Type IIS cuts: enzyme, strand, site, top cut "after N", bottom cut "after N", overhang | `type_iis_cuts[].enzyme/strand/site_position_1based/top_cut_0based/bottom_cut_0based/cut_info.overhang` | none |
| Fragments (number, length) | `fragments[].fragment/length` | none |
| Gel bands (size, copies) | `gel_bands[].size/copies` (bridge, from `get_gel_band_prediction`) | none; the page draws the gel from them (never computes a band) |
| Enzyme list with Type IIS "(n/m)" | `enzymes()` | moved (above) |

### 5 Cloning: Automatic Cloning Planner (`print_planner_report`, line 335)

| Value shown | Source | Action |
|---|---|---|
| Vector/insert name, length, topology | `vector_record`, `insert_record` | none |
| Status, evaluated, valid, rejected | `status`, `evaluated_count`, `valid_count`, `rejected_count` | none |
| No strategy: primary reason, recommendations, per-enzyme diagnostics (enzyme, site count, status, sites) | `diagnostics.primary_reason/recommendations`, `diagnostics.<role>.enzyme_diagnostics[].enzyme/site_count/status/sites` | none (`sites` 1-based) |
| Best strategy: vector and insert enzyme pairs, score/maximum, category, orientation, directional, valid | `best.vector/insert.left/right.enzyme`, `best.score.score/maximum/category`, `best.strategy.orientation/directional`, `best.validity.valid` | none |
| Junctions: side, vector enzyme (overhang) -> insert enzyme (overhang), status, mechanism | `best.junctions.left/right.*` | none |
| Orientation check: intended, reverse | `best.validity.junctions_compatible`, `best.validity.reverse_orientation_compatible` | none |
| Validation (required sites, vector/insert architecture, junctions, no internal sites, overall) | `best.validity.*` | none |
| Design evaluation (+ reasons, ! warnings) | `design_reasons.positive/warnings` | none |
| Ranked strategies: rank, vector pair, insert pair, score/100, DIR/NON-DIR, VALID/REJECTED | `strategies[].vector/insert.left/right.enzyme`, `.score.score`, `.strategy.directional`, `.validity.valid` | none (paged beyond 500) |

### 6 Cloning: Single-Enzyme Analysis (`_print_single_enzyme_report`, line 146)

| Value shown | Source | Action |
|---|---|---|
| Vector and insert: enzyme, sites found, first site position, recognition, overhang (type) | `vector_site/insert_site.enzyme/position/recognition_sequence/overhang/overhang_type`, `vector/insert.site_count` | none (`position` 1-based, `None` when absent) |
| Cloning junction: status, ends, mechanism | `compatibility.status/vector_end/insert_end/mechanism` | none |
| Orientation: strategy, orientation, directional, self-ligation risk | `strategy.strategy/orientation/directional/self_ligation_risk` | none |
| Design score, category, reasons | `score.score/maximum/category/reasons` | none |
| Validation: required sites, vector/insert site unique, junction, overall | `validity.all_required_sites/vector_unique/insert_unique/junctions_compatible/valid` | none |
| Warnings, interpretation | `warnings`, `validity.valid` | none |

### 7 Cloning: Two-Enzyme Strategy Analysis (`_print_single_strategy_report`, line 213)

| Value shown | Source | Action |
|---|---|---|
| Vector and insert left/right: enzyme, position, recognition, overhang | `vector/insert.left/right.enzyme/position/recognition_sequence/overhang` | none (`position` 1-based start of the site; "left" is the site first in coordinate order, as the engine orders them) |
| Junctions (left, right) | `junctions.left/right.*` | none |
| Orientation: intended, reverse, directional, self-ligation risk | `validity.junctions_compatible`, `validity.reverse_orientation_compatible`, `strategy.directional/self_ligation_risk` | none |
| Design score, category, component points | `score.score/maximum/category/components` | none |
| Validation | `validity.*` | none |
| Design evaluation | `design_reasons` | none |
| Cloning architecture drawing (enzymes, orientation) | `vector/insert.left/right.enzyme`, `strategy.orientation` | none |
| Invalid architecture (status, reason) | `status`, `reason` | none: the engine's words |

### Web deviations and the base of every position field (audited against the engine source)

- RNA records are refused by every restriction and cloning call, as `core.api` does (restriction enzymes cut DNA); the
  terminal reads an RNA record in the DNA alphabet. The bridge returns the engine's input error. (R15)
- The insert may be any loaded record of any file (bridge record index, 0-based, another record than the vector); the
  terminal offers the records of the same file. The vector is not forced to be the selected record.
- The overview, map and report accept Type II enzymes only (the engine refuses a Type IIS name as unknown); the digest
  accepts Type IIS but, as in the terminal, needs at least one enzyme ("Please select at least 1 enzyme(s).").
- The terminal asks for two different enzymes per molecule in the two-enzyme dialog; the web page may offer the same
  choice, the engine reports an invalid architecture otherwise (not a bridge error).
- `plan_cloning` does not raise for names it does not know (status `NO_ENZYMES_AVAILABLE`); the single-enzyme and
  two-enzyme analyses raise "Unknown restriction enzyme: X".
- The five run kinds share two pipeline slots, as in the terminal: the overview analysis and the digest both store
  under module "restriction", the planner, single-enzyme and two-enzyme analyses under "cloning". The pipeline (and a
  report built from it) holds the newest result of each module only; the session keeps the latest result of each run
  kind for its own view (bridge test `PipelineSlotTests`).
- Currency in the store: a restriction or cloning result is current (`hasCurrent(module, params)`, `currentFor`) only for
  the exact settings it ran with and the SHA-256 of every record it read (the selected record for restriction, the vector
  and the insert for cloning), not for the selected record.
- Position fields, as shown (no conversion unless stated):
  - `restriction_map[]` / `enzyme_results.<e>.sites[]`: `site_position` 1-based start of the recognition site
    (`site_position_0based` 0-based); `site_end`/`site_end_1based` 1-based inclusive end; `top_cut`/`bottom_cut` 1-based
    position of the first base after the cut (`*_0based`: the bases before the cut); a circular site spanning the origin
    has its end and cuts modulo the length (`wraps_origin`). Shown: `site_position`, `top_cut`, `bottom_cut`.
  - `digest.cuts[]`: `position`/`position_0based` the cut boundary (bases before the cut), `position_1based` the first
    base after it; `site_position`/`site_position_1based` 1-based, `site_position_0based` 0-based; `top_cut_0based`
    and `bottom_cut_0based` the boundaries, `top_cut`/`*_1based` the first base after. The Type IIS table shows
    `site_position_1based` and "after `top_cut_0based`" / "after `bottom_cut_0based`" (the terminal's wording: a cut lies
    after the base given).
  - `fragments[]`: `start` 1-based, `end` 1-based inclusive, `start_0based`, `end_0based_exclusive`, `length`; only
    `fragment` and `length` are shown, as in the terminal. `cut_positions[]` are 0-based boundaries (not shown);
    `cut_events[].position_1based` 1-based (not shown).
  - `internal_sites[].positions[]`, `sequence_status.ambiguous_positions[]`, `invalid_positions[]`: 1-based; shown as they
    are.
  - Cloning `sites[]`, `possible_sites[]`, `*_site.position`, `left/right.position`,
    `junctions.*.vector_position/insert_position`, `diagnostics...sites[]`: 1-based start of the site; shown as they are.
    `site_matches[].position` is 0-based (`position_1based` beside it); not shown. `*_validation.invalid_positions[]`:
    1-based.
- The web caps "top strategies" at 100 ("Please enter a number from 1 to 100."); the terminal has no limit and takes
  any positive integer (ruling R19). The cap is the page's (the planner's own input check, "Please enter a positive
  integer.", stays in the bridge, as in the terminal).
- Never add 1 to a 1-based field; the only conversions are the 0-based fields of the session (record indexes).

Result of the inventory: one value was computed only in `ui/` and is moved (`type_iis_cut_offsets`); three thin
`core.api` wrappers (`restriction_analysis`, `design_cloning`, `evaluate_cloning`) expose the engine calls the terminal
makes for the overview and the two cloning analyses; `ui/` calls what it called before and prints what it printed before.

## Primer

Terminal entries (`synapse_gen/app.py` → `ui/primer_menu.py` `run_primer_analysis_ui`, line 346; menu at line 298): the
selected record (an RNA record read in the DNA alphabet) opens three entries, **Design Primers** (`_primer_ui_read_target`
line 90 → `_primer_ui_design` line 366 → `print_professional_primer_report` line 250), **Design Primers Around a
Restriction Site** (`_primer_ui_restriction_site_design` line 404 → `print_restriction_site_design` line 466) and
**Single Primer Analysis** (`_primer_ui_single_analysis` line 166; it needs no record). The bridge
(`web/engine/synapse_bridge/modules_primer.py`) calls the `core.api` wrappers, each a thin call of the engine function the
terminal calls (native tests: `tests/test_api_primer_single.py`; web/engine tests: `web/engine/tests/test_primer_module.py`;
every result equals the direct engine call and the terminal's own dialog driven with scripted answers):

| Bridge function (store run id) | `core.api` | Engine call the terminal makes | Terminal view |
|---|---|---|---|
| `primer_config_defaults()` | none (engine dataclasses) | `ThermodynamicConfig`, `PrimerDesignConfig`, `ProfessionalPrimerConfig`, `NN_PARAMETER_SETS`, `SALT_MODELS`, the flank default of `design_primers_for_restriction_site` | the prompts' defaults (`_primer_ui_read_conditions`, flank prompt) |
| `run_primers(target_start, target_end, config)` ("primer", alias `run_primer`) | `design_primers` | `design_primers_professional(sequence, start, end, config=ProfessionalPrimerConfig(thermodynamics=conditions, tm_method=...))` (line 387) | Design Primers |
| `primer_sites(enzyme)` | none (engine function) | `restriction_site_choices(sequence, enzyme)` (line 416) | the site menu of "Around a Restriction Site" |
| `run_primers_site(enzyme, site_start, flank, config)` ("primer_site", alias `run_primer_site`) | `design_primers_for_restriction_site` | `design_primers_for_restriction_site(sequence, enzyme, site_start, flank=, config=)` (line 452) | Design Primers Around a Restriction Site |
| `analyze_primer(sequence, config)` ("primer_single", alias `run_primer_single`) | `analyze_primer` (new) | `analyze_primer_professional(primer, conditions=conditions)` (line 193) | Single Primer Analysis |
| `primer_binding_sites(result_id, top_n=5)` | `binding_features` (existing) | none: the terminal's variant check calls `binding_features(module, data, top_n=)` (`ui/variant_check.py`); the page draws the same sites on a sequence strip | the binding-site strip under the ranked pairs (web only) |

The new wrapper `core.api.analyze_primer(primer, *, config=None)` (module `"primer_single"`) returns exactly
`analyze_primer_professional(normalize_dna_sequence(primer), conditions=...)`; `config` is a `ThermodynamicConfig` (or a
`ProfessionalPrimerConfig`, whose `thermodynamics` are used); an empty primer raises the terminal's "Primer sequence is
empty."; the conditions are validated first, as `_primer_ui_read_conditions` does. The terminal calls this function for
its nearest-neighbor choice only; for **Wallace** and **salt-adjusted** it calls the older `analyze_primer(primer,
tm_method=, salt_mM=, mg_mM=, dntp_mM=, primer_concentration_nM=)` (line 219), which prints one `tm`. That `tm` is the
`wallace_tm` / `salt_adjusted_tm` field of the nearest-neighbor result for the same conditions (`round(calculate_tm_*(...),
2)` in both; the other printed fields are equal too), proven field by field for three condition sets in
`tests/test_api_primer_single.py`; the web therefore shows the one result with all three Tm values and offers no Tm model
choice for a single primer.

Settings are plain dicts validated against the engine's configuration fields: the design settings are the fields of
`ProfessionalPrimerConfig` (`tm_method`, `terminal_window`, `require_thermodynamic_tm`, `top_pairs`,
`max_pair_candidates`) with `thermodynamics` (the fields of `ThermodynamicConfig`) and `primer` (the fields of
`PrimerDesignConfig`) as nested dicts; the single-primer settings are the fields of `ThermodynamicConfig`. A key that is
not a field is an input error naming it ("Unknown primer setting: thermodynamics.sodium."), a value of the wrong type
too ("thermodynamics.sodium_mM must be a number."); the engine's own validation (`ThermodynamicConfig.validate`,
`ProfessionalPrimerConfig.validate`) keeps its words. Defaults are read from the engine, never typed:
`primer_config_defaults()` returns `thermodynamics`, `primer`, `design`, `flank`, `salt_models` (id, note),
`nn_parameter_sets` (id, reference) and `tm_methods` (the three the terminal's menu offers; a test drives the menu and
checks each against the engine's validation). The terminal's own prompts show the same numbers (Na+ 50, Mg2+ 1.5, dNTPs
0.2, primer 250, flank 300; test `test_the_terminals_defaults_are_the_engines`).

Target convention (the terminal's): the user types 1-based, inclusive positions (empty start = 1, empty end = the length
of the sequence); the design functions take the 0-based, half-open interval `(first - 1, last)`. `run_primers` takes the
user's numbers and converts them with the moved `target_interval`; the Sequence viewer's `session.primerTarget`
(`{start0, end0Inclusive}`) is passed as `target_start = start0 + 1`, `target_end = end0Inclusive + 1` (a 0-based → 1-based
display conversion on the page; the bridge does the rest). `site_start` of `run_primers_site` is the engine's 0-based start
of a site exactly as `primer_sites` returns it (the terminal passes `chosen["site_start"]`); it is never typed by the user.

The pipeline slot is shared as in the terminal: Design Primers and Around a Restriction Site both store under module
`"primer"` (the terminal's `store_primer_analysis`); the bridge keeps the newest in the pipeline and the latest of each run
kind in the session (bridge test `test_pipeline_slot_is_shared_with_the_design_and_the_session_keeps_both`). The
terminal's Single Primer Analysis never reaches the pipeline, so the bridge's does not either (the session keeps its
latest result for the view; `test_it_is_kept_beside_the_designs_and_not_stored_in_the_pipeline_like_the_terminal`). The
three results are current in the store (`hasCurrent(module, params)`, `currentFor`) only for the exact settings they ran
with: Design Primers and Around a Restriction Site also for the SHA-256 of the record they read (the selected record);
the single-primer analysis reads no record, so its parameters are everything (R16). A cancel drops all three (R6).

### What the terminal adds to the engine's data

| Added value | Source | Action |
|---|---|---|
| Effective salt in THERMODYNAMIC CONDITIONS | `calculate_effective_ionic_strength(sodium_mM, magnesium_mM, dntp_mM, salt_model)` of the report's conditions | none: engine function; bridge `thermodynamic_notes.effective_salt_mM` |
| Salt model citation "(von Ahsen et al. 2001: Na + 120*sqrt(Mg - dNTP))" | typed in `_print_thermodynamic_conditions` | moved (below); bridge `thermodynamic_notes.salt_model_note` ("" when the model has none) |
| Nearest-neighbor parameter set and its reference | `NN_PARAMETER_SETS[nn_parameter_set]["reference"]` | none: engine table; bridge `thermodynamic_notes.nn_reference` |
| Variants in binding sites (after a design) | `print_variant_check` (VCF contig mapped by the variant dialog) | none: the web has no VCF dialog, so no variants are mapped and the terminal prints nothing here either (it prints nothing when no variants are mapped) |
| Stored result | `_primer_ui_store_result` → `store_primer_analysis(report)` | none: the bridge stores the api's `AnalysisResult` (same data, `parameters` of the api) |

### Values computed in `ui/primer_menu.py` (moved, design §6.3a)

Three, each into a UI-free function of `analyses/_primer` (exported by `analyses.primer`); the terminal calls them and
prints what it printed before. The terminal's rendered dialogs for 38 scenarios (the target region with defaults, ranges,
single bases and every refusal; the enzyme answer in any case, Type IIS, unknown, empty, without a site; the whole design,
site and single-primer dialogs with each Tm model; the conditions block for every salt model and nearest-neighbor set)
were recorded before the move in `tests/fixtures/terminal/primer_views.json`; `tests/test_rendered_menus.py`
(`PrimerViewSnapshotTests`) proves them identical after it. Native tests: `tests/test_api_primer_single.py`.

| Value | Was | Now |
|---|---|---|
| Target interval from 1-based inclusive positions, with the refusal "Positions must satisfy 1 <= start <= end <= N." | `_primer_ui_read_target` | `target_interval(sequence_length, first, last)` → `(first - 1, last)` (`analyses/_primer/sequence.py`) |
| Enzyme name in any case over both databases, with the refusal "Unknown restriction enzyme: X." ("(none)" when empty) | `known = {name.upper(): name ...}` in `_primer_ui_restriction_site_design` | `resolve_enzyme_name(answer)` (`analyses/_primer/workflow.py`) |
| Salt model citation | conditional string in `_print_thermodynamic_conditions` | `salt_model_description(salt_model)` (`analyses/_primer/thermodynamics.py`) |

Not moved (display only): "Target region" `target_start + 1`–`target_end`, "Position" `start + 1`–`end`, the site menu
text "Position {site_start + 1}-{site_end}  {site_sequence}  (cut after {top_cut})", the amplicon table's
`" + ".join(fragment_lengths)`, the specificity label (below), the fixed SCREENING POLICY text. The prompts' defaults typed in
the terminal (50.0, 1.5, 0.2, 250, 300) equal the engine's; the web reads the engine's.

### Large fields replaced in the view

Lists and texts, as `{"total": n, "first": [≤ 500 items]}` (a text: `first` ≤ 500 characters), read through
`page(result_id, <path>, offset, limit)` and `text_window`; a nested path is replaced before the list that holds it:
- design: `ranked_pairs.<i>.pair.amplicon_sequence` (as long as the amplicon, up to the configured maximum, 1,000 by default),
  `ranked_pairs` (at most `top_pairs`, 10 by default; the settings accept more);
- around a site: `report.ranked_pairs.<i>.pair.amplicon_sequence`, `report.ranked_pairs`,
  `amplicon_digests.<i>.fragment_lengths`, `amplicon_digests`;
- single primer: none (a primer is short; its fields are scalars and two small records).

### 1 Design Primers (`print_professional_primer_report`, line 250)

| Value shown | Source | Action |
|---|---|---|
| Sequence length | `sequence_length` | none |
| Target region "a-b (1-based; n bp)" | `target_start` (0-based), `target_end` (0-based exclusive = 1-based inclusive end), `target_length` | page shows `target_start + 1`–`target_end` |
| Tm method | `tm_method` | none |
| Conditions: Na+, Mg2+, dNTPs, primer concentration, concentration mode, salt model, NN parameters | `thermodynamic_conditions.sodium_mM/magnesium_mM/dntp_mM/primer_nM/dna_concentration_mode/salt_model/nn_parameter_set` | none |
| Effective salt, salt model citation, NN reference | `thermodynamic_notes.*` | none / moved (above) |
| Candidates: forward and reverse evaluated and selected | `forward_candidates_evaluated`, `forward_candidates_accepted`, `reverse_candidates_evaluated`, `reverse_candidates_accepted` | none |
| Pairs evaluated, accepted/ranked | `pairs_evaluated`, `pairs_accepted` | none |
| No pair: WARNING "No acceptable primer pair was found." and the limiting factors | `ranked_pairs.total == 0`, `failure_reasons` | none |
| Warnings and diagnostics | `warnings` | none |
| Pair rank, score "/100", category | list position, `ranked_pairs[].pair.score/category` | none |
| Forward and reverse: sequence, position "a-b (1-based)", length, GC, 3' GC clamp | `pair.forward/reverse.sequence/start/end/length/gc_percent/gc_clamp` | page shows `start + 1`–`end` (the reverse primer's coordinates are template coordinates too) |
| Forward and reverse: Tm, ΔH, ΔS, ΔG at 25 °C, effective salt | `ranked_pairs[].forward_thermodynamics/reverse_thermodynamics.tm_C/delta_h_kcal_mol/delta_s_cal_mol_k/delta_g_kcal_mol/effective_salt_mM` | none |
| Forward and reverse: hairpin and self-dimer stem and severity | `pair.forward/reverse.hairpin/self_dimer.max_stem/severity` | none |
| Pair: amplicon, amplicon length | `pair.amplicon_start` (0-based), `pair.amplicon_end` (exclusive), `pair.amplicon_length` | page shows `amplicon_start + 1`–`amplicon_end` (see "Web deviations") |
| Pair: ΔTm, thermodynamic score "/15", heterodimer stem and severity | `thermodynamic_tm_delta`, `thermodynamic_pair_score`, `pair.heterodimer.max_stem/severity` | none |
| Pair: specificity screening | `specificity_screened` (False without reference sequences, always so in the app) and `pair.specificity_hits` (count) | none: the page picks the terminal's three words from these (NOT SCREENED / N HIT(S) / SCREENED — NO SIGNIFICANT HITS); the label text itself is built inside the engine's `summarize_professional_primer_pair` |

### 2 Design Primers Around a Restriction Site (`print_restriction_site_design`, line 466)

The same report (view 1) for the search regions, then:

| Value shown | Source | Action |
|---|---|---|
| Site menu: number, position, site sequence, "cut after" | `primer_sites(...).sites[].site_start/site_end/site_sequence/top_cut` | page shows `site_start + 1`–`site_end`; "cut after" `top_cut` as it is (the engine's boundary counts the bases before the cut, so it reads as the 1-based position of the last base before it, as the terminal prints it) |
| Enzyme | `enzyme` | none |
| Site "a-b (1-based)" | `site_start` (0-based), `site_end` (exclusive) | page shows `site_start + 1`–`site_end` |
| Forward and reverse primers searched in | `forward_region`, `reverse_region` (0-based half-open pairs) | page shows `region[0] + 1`–`region[1]` |
| Amplicon table: rank, amplicon "a-b", length, sites, fragments | `amplicon_digests[].rank/amplicon_start/amplicon_end/amplicon_length/sites_in_amplicon/fragment_lengths` | page shows `amplicon_start + 1`–`amplicon_end`; fragments joined by " + " |
| Warnings | `warnings` (and `report.warnings` in the report) | none |

`protected_start`/`protected_end` (the site and both cuts), `flank` and `site_offset` are engine fields the terminal does
not print; not shown.

### 3 Single Primer Analysis (`_primer_ui_single_analysis`, line 166)

| Value shown | Source | Action |
|---|---|---|
| Sequence (normalized), length, GC content | `sequence`, `length`, `gc_percent` | none |
| Nearest-neighbor, Wallace, salt-adjusted Tm | `nearest_neighbor_tm`, `wallace_tm`, `salt_adjusted_tm` | none (the terminal's Wallace and salt-adjusted choices print `tm` = the matching field) |
| ΔH, ΔS, ΔG at 25 °C, effective salt | `delta_h_kcal_mol`, `delta_s_cal_mol_k`, `delta_g_kcal_mol`, `effective_salt_mM` | none |
| 3' GC clamp, longest homopolymer, longest tandem repeat | `gc_clamp`, `max_homopolymer`, `max_tandem_repeat_copies` | none |
| Hairpin stem, self-dimer stem and severity | `hairpin.max_stem/severity`, `self_dimer.max_stem/severity` | none |

`terminal_stability`, `hairpin.three_prime_stem/best_position` and `self_dimer.three_prime_stem/best_position` are engine
fields the terminal does not print; not shown. The primer typed in is normalized by the engine (`normalize_dna_sequence`:
whitespace removed, upper case, U read as T); the empty-input and invalid-character errors are the terminal's.

### Web deviations and the base of every position field (audited against the engine source)

- The web design pages run on the selected record, as the terminal does; the single-primer page needs no record.
  A protein record is refused by `core.api` (the engine's `SequenceTypeError` words); an RNA record is designed on in the
  DNA alphabet (its cDNA), with the api's WARNING (R15 style), as the terminal reads it.
- The site list is the terminal's own (`primer_sites` = `restriction_site_choices`: confirmed sites on the linear template,
  none that wrap the origin), not the digest's `cuts` (which include wrapping sites on a circular record; they carry the
  same 0-based `site_position_0based`, and for pUC19's EcoRI the two lists give the same start, tested).
- The amplicon is shown as `amplicon_start + 1`–`amplicon_end`. The terminal prints `amplicon_start`–`amplicon_end` raw
  (a 0-based start with a 1-based end, one less than the forward primer's own "Position"); the web follows its rule that
  every number on screen is 1-based inclusive. The terminal's line is unchanged (its engine text is not touched).
- A single primer shows all three Tm values for every analysis (the terminal's Wallace and salt-adjusted choices print one
  of them); the web has no Tm model choice there. The design pages keep the choice (`tm_method`).
- There is no "VARIANTS IN BINDING SITES" section: the web has no VCF dialog, so no variants are mapped.
- The guide's example target 396 to 447 of pUC19 (the multiple cloning site) is a 52 bp region; the engine places the
  primers inside the target and its amplicon limits start at 80 bp, so the engine finds no pair for it (0 pairs, "No primer
  pair satisfies the configured amplicon and compatibility constraints."; the terminal prints the same). The web shows the
  engine's result and does not change it. The guide's sentence "searches forward and reverse primers around it" does not
  match the engine for a target shorter than the amplicon limit (a documentation point for the owner; the bridge test
  asserts the engine's own result for 396–447, 0 pairs, equal to the terminal's).
- Enzyme names are accepted in any case, as in the terminal; the page offers the names of `enzymes()` (Type II and Type
  IIS). Flank: a whole number (the terminal's refusal "The flank must be a whole number of bases."), at least the minimum
  primer length (the engine's refusal).
- Position fields, as shown (no conversion unless stated):
  - `target_start` 0-based, `target_end` 0-based exclusive (= the 1-based inclusive end): shown as `target_start + 1`–`target_end`.
  - `PrimerCandidate.start`/`end` (forward and reverse): template coordinates, 0-based half-open: `start + 1`–`end`.
    `AdvancedPrimerPair.pair.amplicon_start` 0-based (= the forward primer's `start`), `amplicon_end` exclusive (= the reverse
    primer's `end`): `amplicon_start + 1`–`amplicon_end`.
  - `site_start`/`site_end`, `forward_region`, `reverse_region`, `protected_start`/`protected_end`,
    `amplicon_digests[].amplicon_start/end`, `site_offset`: 0-based half-open (`site_offset` counts bases from the
    amplicon's start); `top_cut`/`bottom_cut`: cut boundaries (the bases before the cut). Shown: `+ 1` on starts, ends as
    they are, `top_cut` as it is.
  - The user's `target_start`/`target_end` and the Sequence viewer's target: 1-based inclusive in the bridge call; the
    viewer's `primerTarget` is 0-based (`start0`, `end0Inclusive`): `start0 + 1`, `end0Inclusive + 1`.
  - `primer_sites().sites[].site_start`, the `site_start` argument of `run_primers_site`: 0-based, as returned.
- Never add 1 to a 1-based field; the fields above not marked 0-based are counts or labels.

Result of the inventory: three values were computed only in `ui/` and are moved (`target_interval`, `resolve_enzyme_name`,
`salt_model_description`); one thin `core.api` wrapper (`analyze_primer`) exposes the single-primer call the terminal
makes; `ui/` calls what it called before and prints what it printed before.
