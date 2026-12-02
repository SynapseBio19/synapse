# Web plan 3: inventory of values shown by the terminal (design §6.3a)

For each terminal view: every value it prints, where it comes from, and what the web app does about it.
Fixed wording (headers, method lines, interpretation sentences) is not listed. One section per task that names it.
Positions: engine data keeps each field's own base, recorded per field; the screen shows 1-based inclusive positions.

## Mutation

Terminal entry: `ui/mutation_menu.py` `run_mutation_analysis_ui` (line 271). The bridge
(`web/engine/synapse_bridge/modules_mutation.py`) calls `core.api.compare_sequences` (choice 1) and the new
`core.api.coding_consequences` (choice 3) over two loaded records of any file, and `analyses.mutation.build_mutation_report`
and `run_mutation_self_test` (choices 4 and 5).

### Differences from the terminal (intended)

| Terminal | Web | Why |
|---|---|---|
| Stores `last_result.to_dict()` under "mutation" in the pipeline (`_store_pipeline_result`). | Stores the engine's `AnalysisResult` from `api.compare_sequences` through `_store` ("mutation"); the coding run is stored as "mutation_coding". | The pipeline's own result type, as every plan-2 module; the dict form has no reader in the web. |
| Choice 3 changes `last_result` in place (coding analysis and statistics). | `api.coding_consequences` works on a deep copy; the comparison stays as run and the coding result holds its changed copy. The report (choice 4) uses the coded copy once a coding run exists for the current comparison, so it prints what the terminal prints. | An analysis result is not changed after the fact. |
| Reference and variant text is read with `normalize_iupac_sequence` (any IUPAC symbol). | The records go through `api.compare_sequences` (`core.alphabets` type check). A record whose type cannot be determined (for example an IUPAC `R` in a pasted record) is refused with the engine's sentence ("... declare the sequence type."); declaring DNA lets it run. | One type check for every module; a protein record is refused in the engine's words. |
| Header = the loaded record's header; the variant is typed or chosen from the loaded records. | Names = the record's description, else its identifier (the pipeline's header); both records are loaded records of any file. | The web has no typing prompt: pasting adds a record. |
| Choice 3 without a comparison runs a comparison first (asks for both sequences). | `run_coding` without a current comparison is the input error "Run a sequence comparison first." (the terminal's NOTE of choices 2 and 4). | The page has no hidden compare step; the Compare tab is the way to run one. |

### Point (a): the statistics

The terminal replaces `last_result.statistics` with `calculate_mutation_statistics(mutations, reference_length=...)`
right after the comparison (line 351). `analyses._mutation.comparison.detect_mutations` computes exactly that call before it
returns, so `api.compare_sequences(...).data.statistics` already equals the terminal's recomputation. `run_mutation`
therefore does not recompute. Proof: `web/engine/tests/test_mutation_module.py`
`test_statistics_need_no_recomputation` (equal for records 1 and 3 of `data/examples/dna.fasta`, and the stored pipeline
result carries the same statistics). After the coding run the terminal recomputes once more; `api.coding_consequences`
does the same on its copy (`tests/test_api_mutation_variant.py`, replay of the terminal's calls).

### Point (b): the report

`print_mutation_report(result, include_alignment=True)` is `print(build_mutation_report(result, include_alignment=True))`;
the web's report text is that string. Proof: `test_is_the_text_the_terminal_prints` (the terminal function's stdout
equals the text plus one line break) and `test_text_equals_the_engines_report_with_the_alignment`.

### Large fields replaced in the view

Lists, as `{"total": n, "first": [≤ 500 items]}`, read through `page(result_id, "mutations", offset, limit)`:
`mutations` (and `comparison.mutations` of the coding result).

Texts, as `{"total": n, "first": [≤ 500 characters]}`, read through `text_window(result_id, <path>, start, length)`:
`aligned_reference`, `aligned_variant` (the two rows of the global alignment; `comparison.` first in the coding result),
and the report's `report_text` (the report result's own id).

### Added to the view (not an engine field)

| Added value | Source | Why |
|---|---|---|
| `data.reference_record`, `data.variant_record` = `{index, identifier, length, sha256}` | the session's records (`record.sequence_sha256`) | The page shows a result only for the exact records it was run for (R16): both hashes, as the cloning view. |
| `mutations[*].hgvs_c`, `mutations[*].hgvs_p`, `data.hgvs_allele` (in the coding result: `data.comparison.*`) | added by the bridge from the engine's public HGVS functions, as `analyses/_mutation/reporting.py` computes them for the report: `mutation_hgvs_c(mutation, reference_sequence)`, `mutation_hgvs_p(mutation)` only when `mutation.effect` is set (else `None`), `hgvs_c_allele(mutations, reference_sequence)` when there are mutations and a reference; `reference_sequence = aligned_reference.replace("-", "") or None`. The items are served from `session.extras`, so `page` carries the keys too | The page shows the engine's own strings; it never parses the report text or builds HGVS itself. |

### 1 Compare Sequences (`print_mutation_report(last_result)`, no alignment)

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| Reference, Variant names | `data.reference_name`, `data.variant_name` | text | none: record description, else identifier |
| Reference length, Variant length | `data.reference_length`, `data.variant_length` | bp | none |
| Alignment identity, Sequence similarity | `data.identity_percent`, `data.sequence_similarity_percent` | percent, 2 decimals on screen | none (format only) |
| Mutations | `len(data.mutations)` = `data.statistics.total_mutations` | count | none |
| Summary: SNPs, Substitutions, Insertions, Deletions, Complex changes, Transitions, Transversions, Inserted bases, Deleted bases | `data.statistics.*` | counts | none |
| Ti/Tv ratio | `data.statistics.transition_transversion_ratio` | ratio; `inf` (JSON: the engine's `to_jsonable` form) and `None` ("N/A") are shown as the terminal shows them | none (format only) |
| Net length | `data.statistics.net_length_change` | bp, signed | none |
| Mutation density | `data.statistics.mutation_density_per_kb` | per kb, 2 decimals on screen | none |
| Coding consequences: Synonymous, Missense, Nonsense, Start-loss, Stop-loss, Frameshifts, In-frame indels | `data.statistics.*` | counts | none; they are filled by the engine's comparison itself, the coding run only recomputes them for its own CDS |
| HGVS allele | `analyses._mutation.hgvs.hgvs_c_allele(mutations, ungapped aligned reference)` | text | `data.hgvs_allele`, added by the bridge; the per-mutation notation is `mutation.notation` |
| Per mutation: `#id`, type, position, HGVS c., effect and HGVS p. | `mutation.mutation_id`, `mutation_type`, `position`, `notation` (and `mutation_hgvs_c` / `mutation_hgvs_p` in the report text) | `position` and `end_position`: 1-based on the reference; an insertion has `end_position = position - 1` (inserted between those two bases) | none (table from the paged mutations; the HGVS text is `hgvs_c` / `hgvs_p`, added by the bridge) |
| Per mutation fields beyond the line | `reference`, `alternative`, `length_change`, `transition`, `region`, `codon_index`, `codon_position`, `reference_codon`, `alternative_codon`, `reference_amino_acid`, `alternative_amino_acid`, `effect`, `consequence`, `frameshift`, `premature_stop`, `notes` | `codon_index`: 1-based codon; `codon_position`: 1-3 | none |
| No mutations detected | `total_mutations == 0` | | none |
| Notes (long-alignment notice) | `data.notes`, copied to `warnings` by `api.compare_sequences` | | none |

### 2 Mutation Statistics (`last_result.statistics`)

All values are fields of `data.statistics` and of the result (`identity_percent`, `sequence_similarity_percent`), listed
above: Total mutations, Alignment identity, Sequence similarity, SNPs, Insertions, Deletions, Transitions, Transversions,
Ti/Tv ratio (`inf` / `N/A` / 3 decimals), Net length change (signed, bp), Mutation density (2 decimals, per kb),
Synonymous, Missense, Nonsense, Frameshifts, In-frame indels. Action: none (the page reads them from the comparison
result; no second call).

### 3 Coding Consequence Analysis (`api.coding_consequences`)

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| CDS from <ORF text> | `data.cds_source` = third value of `analyses.mutation.orf_reference_cds` (`None` without an ORF) | text; the ORF's 1-based inclusive span on the reference and its strand | none |
| "Variant length differs ... enter the variant CDS explicitly" | input error of the wrapper when the ORF gives no variant CDS and none is entered | | none |
| Reference protein, Variant protein | `data.coding.reference_protein`, `alternative_protein` | text, `*` for a stop | as long as the CDS / 3 (at most the recommended alignment length / 3); not reshaped |
| Synonymous, Missense, Nonsense, Start-loss, Stop-loss | `data.coding.synonymous_count`, `missense_count`, `nonsense_count`, `start_loss_count`, `stop_loss_count` | counts | none |
| Frameshift (YES / NO) | `data.coding.frameshift` | | none |
| Frameshift position | `data.coding.frameshift_position` | codon number (1-based) | none |
| Premature stop | `data.coding.premature_stop_position` | codon number (1-based) | none |
| Coding frame assumption warnings | `data.frame_warnings` = `assess_coding_frame(reference CDS)`; also `warnings` ("Coding frame assumption: ...") | text | none |
| Notes | `data.coding.notes` (the frame assumption sentence and "Reference CDS: ..." lines) | text | none |
| Affected codons, protein length change, coding lengths | `data.coding.affected_codons` (1-based codon numbers), `protein_length_change`, `reference_coding_length`, `alternative_coding_length` | | none |
| Recomputed statistics | `data.comparison.statistics` | counts | none |

The ORF is used only when the reference is the selected record (the terminal: the loaded `dna`) and an ORF is selected;
`use_selected_orf = false` is the terminal's answer "no" to "Use the selected pipeline ORF as CDS?". A CDS typed in the
terminal (the two prompts) is `reference_cds` / `variant_cds`; an empty answer is the ungapped aligned sequence.

### 4 Mutation Report (`print_mutation_report(last_result, include_alignment=True)`)

Everything of choice 1, plus the CODING ANALYSIS block when the coding run exists (Reference protein, Variant protein,
Affected codons = `len(affected_codons)`, Frameshift, Frameshift position, Premature stop) and the GLOBAL ALIGNMENT block
(`aligned_reference`, `aligned_variant`). Action: none; the bridge returns the engine's text
(`{"total", "first"}` + `text_window`).

### 5 Run Mutation Self-Test (`run_mutation_self_test`)

Per test: name and PASS / FAIL, then "<passed>/<total> tests passed." Source: the dict returned by
`analyses.mutation.run_mutation_self_test()` (name -> bool, in the engine's order); the bridge returns
`{"tests": [{name, passed}], "passed", "total"}`. Action: none.
