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
