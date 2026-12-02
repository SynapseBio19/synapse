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

## Variant

Terminal entry: `ui/variant_analysis_menu.py` `run_variant_analysis_ui` (line 162), reached from the mutation menu with
`name = f"Variant Analysis - {header}"` (`ui/mutation_menu.py` line 708). The terminal keeps a working set between its twelve
menu choices; the bridge (`web/engine/synapse_bridge/modules_variant.py`) keeps the same set in `session.variant_set`
(`variants`, `metadata`, `samples`, `filtered`, `log`) and calls the engine in the terminal's order (lines 214-425). Three new
`core.api` wrappers carry the engine calls the terminal makes without one: `analyze_variants` (module `variant`),
`compare_variant_sets` (module `variant_comparison`), `export_variants` (`variants_to_vcf` / `variants_to_tsv`). Filtering
already has `api.filter_variants`. Statistics and cohort are `calculate_variant_statistics` / `calculate_cohort_summary`
called as the terminal calls them (public `analyses.variant_analysis` functions).

Positions: a variant's `position` is the VCF's 1-based position on its contig; `end_position` is 1-based inclusive
(`position + len(reference) - 1`). Both are shown as they are; the page only groups digits.

### Differences from the terminal (intended)

| Terminal | Web | Why |
|---|---|---|
| Reads a path, or pasted lines ended by an empty line (`_load_vcf_text_interactive`). | `variants_load(filename, text, split_multiallelic=True)`: the text is written to a temporary file and read by `parse_vcf_file(path, split_multiallelic=..., skipped=...)` (as `session._load` does for FASTA). A `.gz` name is the input error "Unzip the .vcf.gz file first; the web app reads uncompressed VCF text."; empty text is "No VCF text supplied." | The browser has no file path; a compressed file cannot be opened from text. |
| Prompts for a contig (`_prompt_contig_reference`) with the loaded Synapse sequence. | `variants_normalize(contig)`: the selected record's `pipeline.context.sequence` (RNA records are already in the DNA alphabet there). `None` or empty means "Enter = none". The terminal's two NOTEs are returned in `notes`: no sequence ("No Synapse sequence loaded: variants are trimmed only (no REF check, no repeat shift).") and a contig not in the VCF ("Contig '<c>' is not in the VCF; no mapping used."). | The page has no prompt; the answers are the arguments. |
| Choice 4 asks five questions, then `VariantFilter(...)`. | `variants_filter(criteria)`: a dict of `VariantFilter` fields (a list stands for each set field); an unknown key is an input error naming it; the call is `api.filter_variants`. | All fourteen fields are reachable; the terminal asks five. |
| Choice 7 reads pasted lines and `parse_vcf`. | `variants_compare(filename, text)`: the same parse as the load (`.gz` refused, empty text "No second VCF set supplied."); neither set changes. | As the load. |
| Choices 9 and 10 write `synapse_variants.vcf/.tsv` (or a typed name) to disk. | `variants_export(fmt)` returns `{filename: "synapse_variants.vcf" / ".tsv", text_result_id, text: {total, first}}` (the text stays in the worker; the page reads it through `text_window`, field `text`, and saves it). | Downloads are made in the page from engine text. |
| Choices 6 and 11 print the report to the screen. | The analysis view is what every call returns; `variants_report()` returns the report text of `build_variant_report(result, max_variants=100)` as `{"total", "first"}` + `text_window` (field `report_text`). | Long text stays in the worker. |
| `refresh_result()` runs after a load, an added variant, a normalization, and at choices 6 and 11; it stores `last_result.to_dict()` under "variant". | The analysis runs after a load, an added variant and a normalization, and not again for an unchanged set: when a record switch dropped the result, the same result is registered again (new result id, not stored in the new pipeline). The engine's `AnalysisResult` is stored in the pipeline of the selected record when there is one (the terminal: when it has a pipeline). Choices 6 and 11 return the current analysis; an unchanged set gives the same analysis. | Re-running on an unchanged set would only repeat the engine's in-place annotation (`validation_warnings`). |
| After a record switch a new sequence has no mapped variants. | The workspace belongs to the session and survives a switch; the new pipeline's `mapped_variants` is empty until the set is normalized against it again. | As the terminal's new sequence. |

### Added to the view (not an engine field)

| Added value | Source | Why |
|---|---|---|
| `variants[*].text` (analysis, filter, comparison) | `format_variant(variant)`, the terminal's one line (`chrom:pos ref>alt [type] QUAL=q`) | The page shows the engine's own string. |
| `failed[*].reasons` (filter) | `VariantFilterResult.reasons[variant.key]` | The terminal prints the reasons under each failed variant. |
| `notes` (load, normalize) | the terminal's NOTE sentences, without the word NOTE | The page shows them as NOTE notices. |

### Large fields replaced in the view

Lists, as `{"total": n, "first": [≤ 500 items]}`, read through `page(result_id, <field>, offset, limit)` (served from
`session.extras`): analysis `variants`, `cohort_summary.variant_prevalence` (as `[key, count]` pairs; the engine's key is
`str((chromosome, position, reference, alternative))`), `cohort_summary.sample_summaries`; filter `passed`, `failed`;
comparison `only_in_left`, `only_in_right`, `shared`. The report text as `{"total", "first": [≤ 500 characters]}` + `text_window`.

### Own fields of each call (beside the analysis view's keys)

`variants_load`: `loaded`, `reference_only`, `notes`. `variants_add`: `added`. `variants_normalize`: `reference_check`
(`{checked, mismatched, not_checked}` of `check_reference_alleles`, or `null`), `with_reference`, `without_reference`,
`mapped_contig`, `notes`. `variants_filter`: `filter` (a ResultView of `variant_filter`). `variants_statistics`: `statistics`.
`variants_cohort`: `cohort`. `variants_compare`: `comparison` (a ResultView of `variant_comparison`). `variants_export`: `filename`,
`text_result_id`, `text` (`{total, first}`). `variants_report`: `report` (`{result_id, text}`). `variants_analyze`: none. `variants_state` (added with the views, Task 4; reads, logs nothing, analyzes nothing new): `filter` (a ResultView of
`variant_filter` served again from the logged criteria of the filter that made the view, or `null`), `criteria` (those criteria, or
`null`), `contigs` (the VCF's contigs, sorted as the terminal lists them), `mapped_contig` (the contig `set_mapped_variants` holds for
the selected record, or `null`), `filter_defaults` (`VariantFilter()` as JSON: the filter form's start values). The page calls it when
it opens the module, after every call that changes the set, and after a cancel, a restore or a record switch, so the ids it holds are
the engine's current ones. With no variants (a VCF without variants)
the view's `result_id` and `data` are `null`; every call but load, add and self-test is the input error "No variants loaded."

### Replay log

`session_state()` adds `"variant_set": {"log": [...]}`: the calls that change the set (`variants_load` with its VCF text,
`variants_add`, `variants_normalize`, `variants_filter`), each `{op, args}` with the original arguments, appended on success.
Calls that only read the set (statistics, cohort, compare, export, report, self-test, analyze) are not logged: replaying them
changes nothing and would store every VCF text of a comparison again. `restore` replays the log after the records, the
selected record and the selected ORF; a step that fails stops the replay with WARNING "The variant set could not be fully
restored (step N: <op>)." (N counts from 1).

The normalize step logs the record it ran against: `{"contig": ..., "record": <selected record index, or null>}`. The live call
uses the selected record's pipeline sequence. A replay uses the logged record's sequence (as `_select_record` builds it: RNA
read as DNA) for the REF check and the normalization, and calls `set_mapped_variants` only when that record is the selected one
(live, a later record switch drops the mapping with the old pipeline, so the replay reproduces the live state). A logged index
that no longer exists makes the step fail with the WARNING above; an older log without `record` replays against the selected
record.

### 1 Load VCF

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| "Loaded N variant(s)." | `len(variants)` after `parse_vcf_file` | count | `loaded` |
| NOTE "N record(s) without an ALT allele ..." | `len(skipped)` of `parse_vcf_file(path, skipped=...)` | count | `reference_only`, `notes` |

### 2 Add Variant Manually

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| Added | `format_variant(variant)` | position 1-based (VCF) | `added` |

Fields (`_prompt_variant`): chromosome/contig, position (whole number), reference allele, alternative allele, quality (empty =
unknown); `filter_status="UNFILTERED"`.

### 3 Normalize Variants

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| "REF check against the loaded sequence: C checked, M mismatch(es), U not checked." | `check_reference_alleles(...)["checked" / "mismatched" / "not_checked"]` | count | `reference_check` |
| "Normalized N variant(s): A with a reference sequence ..., B without one ..." | `len(working) - B`, `B` = count of REFERENCE_CONTIG_NOT_FOUND in `validation_flags` | count | `with_reference`, `without_reference` |
| NOTE "The variants of <contig> are kept for this sequence ..." | `context.set_mapped_variants(contig, working)` | contig name | `mapped_contig`, `notes` |

### 4 Filter Variants

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| Passed, Failed | `len(passed)`, `len(failed)` of `VariantFilterResult` | count | `filter.data.passed.total`, `filter.data.failed.total` |
| FILTER FAILURES: each failed variant, then its reasons | `format_variant(v)`, `reasons[v.key]` | text | `failed[*].text`, `failed[*].reasons` |

### 5 Variant Statistics (`calculate_variant_statistics`)

Total (`total_variants`), Unique, SNVs, MNVs, Insertions, Deletions, Indels, Missing QUAL, Mean QUAL (2 decimals), Mean AF and
Median AF (5 decimals), Rare variants, Genes affected, Chromosomes (`chromosomes_affected`), Transitions, Transversions, Ti/Tv
ratio (3 decimals; `inf` for infinity, `.` for none). Counts are counts; an absent value is `null` (the engine's `None`); infinity
arrives as the text "Infinity" (`to_jsonable`). Action: `statistics`; the page only formats.

### 6 Analyze Variants and 11 Full Variant Report (`build_variant_report(result, max_variants=100)`)

Everything of the report, from `data` of the analysis: Analysis (`name`), Total / Unique variants, VARIANT TYPES (SNVs, MNVs,
Insertions, Deletions, Indels, Complex, Symbolic), QUALITY (PASS = `passed_filters`, Failed filters, Not filtered = `unfiltered`,
Missing QUAL, Mean / Median / Min / Max QUAL), ALLELE FREQUENCY (Mean, Median, Rare), ANNOTATION (Genes affected, Chromosomes),
CONSEQUENCES (`consequence_counts`, by count then name), SUBSTITUTION SPECTRUM (Transitions, Transversions, Ti/Tv), VARIANTS (the
first 100: number, `format_variant`, Gene, Consequence, Protein change; then "... N additional variants omitted."), COHORT
(Samples, Shared, Private) when a cohort exists, NOTES. Source: `data.statistics`, `data.variants`, `data.cohort_summary`,
`data.notes`. Action: the analysis view; the report's own text from `variants_report`.

### 7 Compare Variant Sets (`api.compare_variant_sets`)

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| Left variants, Right variants, Shared variants | `left_count`, `right_count`, `shared_count` | count of distinct (CHROM, POS, REF, ALT) | none |
| Jaccard similarity (4 decimals) | `jaccard_similarity` | 0 to 1 | none |
| Only in current set / only in second set | `only_in_left`, `only_in_right` (and `shared`) | `format_variant` lines | paged lists |

### 8 Cohort / Sample Analysis (`calculate_cohort_summary`)

Samples (`sample_count`), Shared variants, Private variants, then per sample: called (`called_variants`), het
(`heterozygous_calls`), hom_alt (`homozygous_alt_calls`), missing (`missing_calls`), alt_alleles (`allele_count`).
Action: `cohort`.

### 9 Export VCF and 10 Export TSV

Text of `variants_to_vcf(working, metadata=metadata, sample_names=samples)` and `variants_to_tsv(working)`; the file name is the
terminal's default `synapse_variants.vcf` / `.tsv`. The export is of the working set, not of the filter view. Action: `filename`, `text`.

### 12 Run Variant Self-Test (`run_variant_analysis_self_test`)

Per test: name and PASS / FAIL, then "<passed>/<total> tests passed." Source: the dict `name -> bool`, in the engine's order; the
bridge returns `{"tests": [{name, passed}], "passed", "total"}`. Action: none.

## CRISPR (Limited)

Terminal entry: `ui/crispr_menu.py` `crispr_menu` (read only; neither it nor `analyses/crispr.py` nor a CRISPR test is changed). The bridge
(`web/engine/synapse_bridge/modules_crispr.py`) calls only `core.api.design_crispr_guides` and reads the constant
`analyses.crispr.SYSTEM_DEFINITIONS` (the registry that `list_crispr_systems` and menu entry 13 print). It calls no other function of
`analyses.crispr`.

### The thirteen entries of the main menu

| # | Terminal entry | Web |
|---|---|---|
| 1 | Sequence & Region (Select DNA Sequence, Select ORF / Region) | terminal only. The web designs on the selected DNA record: region "Whole record" or "Selected ORF" (the ORF chosen in the ORFs module). A typed sequence and a free region are terminal only. |
| 2 | Batch Analysis | terminal only |
| 3 | CRISPR System (Select CRISPR System, Show System Details) | shown from `api.design_crispr_guides` data: the system select (names and descriptions from `SYSTEM_DEFINITIONS`, bridge `crispr_systems`) and the system's own fields in `data.system` |
| 4 | Target Discovery | shown from `api.design_crispr_guides` data |
| 5 | Guide Analysis & Ranking (Analyze Individual Guide, Rank Guides) | Rank Guides: shown from `api.design_crispr_guides` data (the candidate table, in the engine's rank order). Analyze Individual Guide: terminal only |
| 6 | Mutation / Variant Targeting | terminal only (Task 6 adds a different view: variants in binding sites, from `core.api.cross_check_variants`) |
| 7 | Base Editing | terminal only |
| 8 | Prime Editing | terminal only |
| 9 | Off-Target Analysis (local reference sequences) | terminal only |
| 10 | Specificity Profile | terminal only |
| 11 | Reports & Export (Full Guide Report, Export Guides, Export Batch Summary) | terminal only |
| 12 | CRISPR Self-Test | terminal only |
| 13 | Supported Systems | shown from `SYSTEM_DEFINITIONS` (bridge `crispr_systems`) |

The page lists the terminal-only entries under "In the terminal version" with their terminal names (all of 1, 2, 6, 7, 8, 9, 10, 11, 12,
and "Analyze Individual Guide" of 5).

### Differences from the terminal (intended)

| Terminal | Web | Why |
|---|---|---|
| Choice 4 asks for the minimum and maximum GC and designs with `design_guides(..., config=config, mutations=..., local_reference_sequences=...)`. | `run_crispr` calls `api.design_crispr_guides(record, system=..., selected_orf=...)`: the engine's default configuration (`DesignConfig(system=...)`, GC 30 to 70), no mutations, no local reference sequences. | The brief's one wrapper; GC limits, mutation targets and local references belong to terminal-only entries. |
| Prints the 20 best candidates ("Showing 20 of N"). | The table pages through all candidates (`page(result_id, "candidates", ...)`), 500 first. | Every candidate is a result. |
| The menu starts with the whole sequence, or with the ORF when one was passed in. | The page offers "Whole record" and "Selected ORF"; "Selected ORF" without a selected ORF is an input error (a record that is not DNA gets the engine's own refusal first). | No silent fallback to the whole record. |
| `print_variant_check(pipeline, ...)` after the table. | Task 6. | |

### Fields of `DesignResult` the views show

`to_jsonable(result.data)`; the bridge adds three values and reshapes two (below). Positions are 1-based inclusive on the record's
forward strand, in every field, and the screen shows them as they are (the engine builds them as `region.start + local`, with
`region.start` 1-based; for an ORF run `region.start` is the ORF's 1-based start on the record, and for an ORF without a matching
parent sequence the coordinates are ORF-relative, as `region.name` says).

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| Sequence | `data.sequence_name`, `data.sequence_length` | text, bp | none |
| Target region (name, start-end) | `data.region.name`, `data.region.start`, `data.region.end` | 1-based, inclusive | none |
| Feature type | `data.region.feature_type` ("sequence" or "ORF") | text | none |
| CRISPR system, enzyme family, PAM, guide length, PAM orientation | `data.system.name`, `enzyme_family`, `pam`, `guide_length`, `pam_side` | text, nt | none |
| Cut model, reference | `data.system.cut_model`, `cut_reference` | text | none |
| Candidates found | `data.candidate_count` (added: `len(candidates)`) | count | none |
| Heuristic quality-pass | `data.high_quality_count` (added: the property of `DesignResult`) of `candidate_count` | count | none |
| Ranking method | `data.analysis_metadata.ranking_method` | text | none |
| Warnings (no candidates, short sequence, ambiguous bases) | `data.warnings`, `result.warnings` | text | none |
| Table: #, ID | rank order of `data.candidates`, `candidate_id` | 1-based rank | none |
| Table: Guide, PAM, Strand | `guide`, `pam`, `strand` | text, "+" / "-" | none |
| Table: Guide position | `guide_start`-`guide_end` | 1-based inclusive, forward strand | none |
| Table: PAM position | `pam_start`-`pam_end` | 1-based inclusive, forward strand | none |
| Table: Cut after | `cut_site` (and `cut_site_complementary` when it differs); the break lies between this forward position and the next; 0 = not modeled | 1-based | none |
| Table: GC | `metrics.gc_content` | percent, 1 decimal as the terminal table (`pyFixed`) | none (format only) |
| Table: Rank score | `rank_score` | 0 to 100, 2 decimals as the terminal table (`pyFixed`); a heuristic, not an efficacy | none (format only) |
| Table: Flags | `flags` | text ("None" when empty) | none |
| Method & limits | `result.parameters` (`system`, `orf_restricted`), `result.limitations` | | none |

Not shown (the engine returns them, the terminal prints them only in its per-guide report, a terminal-only entry): `metrics` beyond GC,
`rank_components`, `rank_percentile`, `seed_sequence`, `target_sequence`, `pam_quality`, `context`. The editing, bystander, prime
editing, mutation and local off-target fields are empty in this run (their entries are terminal only). There is no CFD score and no
genome-wide off-target search, and the page shows none.

### Large fields replaced in the view

Lists, as `{"total": n, "first": [at most 500 items]}`, read through `page(result_id, "candidates", offset, limit)`: `candidates` (the
items are served from `session.extras`, converted once). Texts, as `{"total": n, "first": [at most 500 characters]}`:
`region.sequence` (the whole target sequence; not shown).

### Added to the view (not an engine field)

| Added value | Source | Why |
|---|---|---|
| `data.candidate_count`, `data.high_quality_count` | the properties of the `DesignResult` | They are in the terminal's report; `asdict` leaves properties out. |
| `data.selected_orf` | `session._selected_orf_view(key)` when the run used the selected ORF, else `null` | The page shows a result for an ORF only while that ORF is selected (R16, as the Protein module). |

## Reports

Terminal entries: choice "P" of the main menu (`synapse_gen/app.py`: `pipeline.print_status(print_pipeline_status)`; `ui/report.py`
`print_pipeline_status`, drawn from `core.pipeline.PipelineContext.status_report()`) and choice "R" (`export_report_interactive`, which
calls `core.report.export_analysis_report`). The bridge (`web/engine/synapse_bridge/modules_report.py`) calls `status_report()`,
`build_analysis_report` and `report_to_markdown` unchanged; `core/report.py` is not changed.

### Differences from the terminal (intended)

| Terminal | Web | Why |
|---|---|---|
| "R" asks for a path (default `exports/synapse_report_<YYYYMMDD_HHMMSS>.json`) and writes the file. | The page saves a download named `synapse_report_<YYYYMMDD_HHMMSS>.json` or `.md` from the engine's text; the JSON text is exactly `json.dumps(report, indent=2, ensure_ascii=False, sort_keys=False) + "
"` and the Markdown is `report_to_markdown(report)`, as `export_analysis_report` writes them. | A browser writes no path; nothing leaves the page. |
| "R" writes the report of the whole pipeline. | Same, for the selected record's pipeline (a record switch makes a new pipeline, as the terminal's new sequence). | The bridge keeps one pipeline per selected record. |
| No per-result export. | "Download result (JSON)" in every result's method box: `result_json(result_id)` is `build_analysis_report` over a copy of the context that holds only that result (the same input section), file `synapse_<module>_<YYYYMMDD_HHMMSS>.json`. | Brief of task 7; `core/report.py` is not changed. |
| A report too large for memory raises `MemoryError` in the terminal's own process. | The bridge turns `MemoryError` into the input error "The report is too large for this browser's memory; the terminal version can write it." | The browser heap is bounded. |
| Result counts: every stored result counts ("COMPLETED (3 stored)" after three digests). | The bridge keeps only the newest result per module in the pipeline (`_trim_pipeline`, plan 2), so a repeated run reads "COMPLETED (1 stored)". | Bounded wasm heap; the report holds that newest result. |
| The ORF row ("ORF Analysis") counts the one result the terminal stores when an ORF is selected (`pipeline.store("orf", selected_orf, ...)`). | It counts the ORF search (`api.find_orfs`, stored when the search runs), also with no ORF selected. | The web stores the search, which the report and the ORF module read. The tutorial's counts are equal (1). |
| The ORF row's report entry holds the selected ORF dict. | The entry holds the ORF search result (all ORFs; the selected one carries `search_parameters`, as the bridge's `select_orf` sets it). | As above. |

### Fields of `PipelineContext.status_report()` after the tutorial's steps 1 to 6 (terminal versus bridge)

| Field | Terminal | Bridge | Action |
|---|---|---|---|
| `header` | the record's description (`create_pipeline(..., record.description)`) | `record.description or record.identifier` | equal for pUC19 (test) |
| `length`, `topology`, `sequence_sha256` | the pipeline's sequence | same | none |
| `source_path` | `record.source_path` (the path typed at the file prompt) | the loaded file name (`pUC19.fasta`; the bridge sets `record.source_path = name`) | the file name is what a browser has |
| `selected_orf_rank` | `selected_orf["rank"]` | same (the raw ORF, `select_orf`) | none |
| `rna_source` | empty: the terminal's RNA menu (`analyses/_rna/pipeline.py`) stores through `store_rna_analysis`, which records the source in the result's parameters only; `rna_source` is set only by `SynapsePipeline.analyze_rna_from_selected`, which the menu does not call | empty (`None`) | none: as the terminal path |
| `protein_source` | "Selected ORF" or "Protein record": `ui/protein_menu.py` sets `context.protein_source` before `store_protein_analysis` | empty before this task (the bridge stores through `store_result`) | `run_protein` sets `context.protein_source` to its `source_label` before storing; `set_selected_orf` and a record switch clear it, as in the terminal |
| `analyses[*].stored` | `len(context.results[key])` | same, with the newest result per module | see the table above |

### Values shown

| Value shown | Source | Base / unit | Action |
|---|---|---|---|
| Current Sequence: Header, Length, Topology | `status.header` (or "-"), `status.length` ("N bp", en-US grouping), `status.topology` | text, bp | none |
| SHA-256 | first 16 characters of `status.sequence_sha256` and "..." | hex | none |
| Source file, RNA Source, Protein Source | `status.source_path`, `rna_source`, `protein_source`; each row only when set | text | none |
| Selected ORF | `#` and `status.selected_orf_rank` | the ORF's rank, 1-based | none |
| Analysis Status rows | `status.analyses` (`label`, `stored`): "COMPLETED (N stored)" or "NOT RUN" | count | none |
| Export note | the terminal's text, word for word | text | none |
| Markdown preview, disclaimer | `report_to_markdown(report)`; the disclaimer is `core.report.DISCLAIMER` as the engine writes it | text | none |

The web has no value of its own here: the page formats the engine's status and shows the engine's report texts.
In the browser, each report entry's `python_version` is Pyodide's (the e2e comparison with the native report removes it with
`created_at`, `generated_at`, `software.python_version` and `software.platform`).
