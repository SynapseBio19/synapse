// SPDX-License-Identifier: AGPL-3.0-or-later
// Every number the site states about validation, with the sentence it was taken from and a caveat that says what was
// compared, how much of it, and the most important limit. `quote` and `caveat.quote` are copied verbatim from their
// source (runs of whitespace count as one space). Unit tests find them there, check that the numbers of `value` are in
// the quote and that every number of the caveat text is in one of the two quotes, so a changed benchmark fails a test
// that names the claim. The pages show the caveat next to the number.

export type ClaimSource = "docs/BENCHMARKS.md" | "docs/METHODS.md" | "docs/RELEASE_NOTES.md";

export interface Caveat {
  /** One or two plain sentences. */
  text: string;
  source: ClaimSource;
  quote: string;
  /** More sentences of the same source that the text also states (each is found and its numbers are counted). */
  extraQuotes?: string[];
}

export interface Claim {
  /** Names the reference and the quantity. */
  label: string;
  value: string;
  source: ClaimSource;
  quote: string;
  caveat: Caveat;
}

export const VALIDATION: Claim[] = [
  {
    label: "NCBI ORFfinder: ORFs that Synapse also reports (pUC19)",
    value: "69/69",
    source: "docs/METHODS.md",
    quote:
      "pUC19 L09137.2 entered as an accession, genetic code 11, four settings (ATG only at 300, 150 and 75 nt; ATG and the table-11 alternative starts at 75 nt). All 69 ORFs ORFfinder reports are reported by Synapse with the same strand, start, stop, length and partial status",
    caveat: {
      text: "One plasmid (pUC19) and four ORFfinder settings. The two sets are identical only when Synapse's minimum length is set 3 nt higher; otherwise Synapse adds ORFs of exactly the minimum length.",
      source: "docs/METHODS.md",
      quote: "With `min_length = L + 3` the sets are identical; with `min_length = L` Synapse adds only ORFs of exactly L nt (the counting difference above).",
    },
  },
  {
    label: "E. coli K-12 RefSeq CDS of at least 90 nt with an ORF that ends at their stop codon",
    value: "4,250 of 4,250",
    source: "docs/BENCHMARKS.md",
    quote:
      "Regular CDS found at their stop codon | 4,250 of 4,294 (98.98 %) | | Missed, all shorter than the 90-nt minimum | 44 | | CDS of at least 90 nt found | 4,250 of 4,250 (100 %)",
    caveat: {
      text: "Counted are the 4,294 single-segment CDS that are not pseudogenes; a CDS is found when an ORF ends at its annotated stop codon. Only sensitivity is measured, and the ORF starts at the annotated start for 1,470 of the 4,250 found CDS.",
      source: "docs/METHODS.md",
      quote:
        "Of 4,294 single-segment, non-pseudo CDS, 4,250 (98.98 %) are found at their stop codon; all 44 misses are shorter than 90 nt, so every annotated CDS of at least 90 nt is found. The ORF starts at the annotated start for 1,470 CDS and upstream of it for 2,780 (the outermost in-frame start), never downstream. The three selenoprotein genes end at the internal UGA, as a plain ORF search must. This measures sensitivity; an ORF search is not a gene predictor, and precision against an annotation is not a meaningful measure for it.",
    },
  },
  {
    label: "Primer3 (primer3-py): largest melting-temperature difference to Synapse",
    value: "0.0032 °C over 2,916 comparisons",
    source: "docs/METHODS.md",
    quote:
      "primer3-py 2.4.0, which wraps the Primer3 C library and shares no code with Synapse, with `tm_method=\"santalucia\"` and `salt_corrections_method=\"santalucia\"`. 81 primers (the manual example and 18-25-nt windows of a fixed test sequence) x 36 conditions (Na⁺ 50 and 100 mM; Mg²⁺ 0, 1.5 and 3 mM; dNTP 0, 0.2 and 0.8 mM; oligo 50 and 250 nM): 2,916 comparisons, max |ΔTm| 0.0032 °C",
    caveat: {
      text: "Compared with primer3-py 2.4.0 on 81 primers in 36 buffer conditions. It shows that the published model is implemented, not that the model predicts a laboratory's melting curve.",
      source: "docs/BENCHMARKS.md",
      quote: "which shows that the published model is implemented, not that the model predicts a particular laboratory's melting curve.",
    },
  },
  {
    label: "bcftools norm: alleles identical to its published test output (split, then normalized)",
    value: "29 of 29",
    source: "docs/METHODS.md",
    quote: "Split-then-normalize (`-m-`, the like-for-like case, since Synapse always splits): 29 of 29 alleles identical",
    caveat: {
      text: "The reference is the published expected output of the bcftools 1.25 test suite; bcftools itself was not run. Synapse always splits multi-allelic records, and bcftools keeps one reference-only record that Synapse does not count as a variant.",
      source: "docs/METHODS.md",
      quote:
        "the input, reference and expected-output files of the bcftools 1.25 test suite (`tests/fixtures/bcftools_norm/SOURCE.md`). bcftools itself was not run (no native Windows build); its published outputs are the reference. Split-then-normalize (`-m-`, the like-for-like case, since Synapse always splits): 29 of 29 alleles identical, covering homopolymer and dinucleotide repeats, MNP trimming, an insertion at position 1 and a 200-nt deletion; the telomeric N repeat and already left-aligned records identical; the one record `-cx` excludes for a REF mismatch is the one Synapse flags `REF_MISMATCH`. The only difference: bcftools keeps the reference-only record `20:59 AG>.`, which Synapse does not count as a variant.",
    },
  },
  {
    label: "Mutalyzer: HGVS c. descriptions identical to Synapse's (synthetic sequence pairs)",
    value: "11 of 11",
    source: "docs/METHODS.md",
    quote:
      "Checked against Mutalyzer 3 (`description_extract`, Mutalyzer 3.2.0.dev0, API 2.2, 2026-11-13) on 11 synthetic sequence pairs (substitution, deletions in and outside repeats, five duplications, adjacent substitutions, unequal replacement): 11 of 11 identical",
    caveat: {
      text: "The 11 sequence pairs are synthetic; descriptions against real RefSeq transcripts were not checked. Mutalyzer writes one duplication as the repeat 9_10T[4], which describes the same sequence as Synapse's 9_10dup.",
      source: "docs/METHODS.md",
      quote:
        "Mutalyzer writes the duplicated pair TT as the repeat `9_10T[4]`, which describes the same sequence as Synapse's `9_10dup` (`tests/test_hgvs_mutalyzer_reference.py`). The protein forms below were parsed by Mutalyzer's `description_to_model` without error and flagged as predicted. Not checked: descriptions against real RefSeq transcripts (Synapse numbers the supplied sequence).",
    },
  },
  {
    label: "ClinVar: c. descriptions identical or equivalent to ClinVar's",
    value: "1,489 identical and 11 equivalent of 1,500",
    source: "docs/BENCHMARKS.md",
    quote:
      "c. description identical to ClinVar | 1,489 of 1,500 | | c. description equivalent, written as several changes | 11 (deletion-insertions split by the alignment)",
    caveat: {
      text: "1,500 ClinVar variants on six transcripts (250 each, exonic coding changes). For each, the changed sequence is rebuilt from ClinVar's own c. name and compared with the reference; the 11 equivalent ones are deletion-insertions that Synapse writes as several changes.",
      source: "docs/METHODS.md",
      quote:
        "1,500 ClinVar variant names on six RefSeq transcripts (HBB, KRAS, VHL, TP53, PTEN, MECP2; 250 each, exonic coding changes). For each, the observed CDS is rebuilt from ClinVar's c. name and compared with the reference as a user would.",
    },
  },
  {
    label: "ClinVar: protein changes of codon substitutions identical to ClinVar's",
    value: "1,186 of 1,186",
    source: "docs/BENCHMARKS.md",
    quote: "Protein change of codon substitutions identical | 1,186 of 1,186",
    caveat: {
      text: "Only codon substitutions are compared. ClinVar's p.Met1Arg and p.Ter214Leu are mapped to the HGVS forms p.(M1?) and p.(*214Lext*?) that Synapse writes, and frameshift protein notation is not covered.",
      source: "docs/METHODS.md",
      quote:
        "p.: all 1,186 codon substitutions agree; ClinVar's `p.Met1Arg` and `p.Ter214Leu` are the HGVS forms `p.(M1?)` and `p.(*214Lext*?)` that Synapse writes. Not covered: intronic and UTR positions, and frameshift protein notation (Synapse writes none).",
    },
  },
  {
    label: "ExPASy ProtParam: dipeptide instability weights equal to Synapse's table",
    value: "399 of 400",
    source: "docs/METHODS.md",
    quote: "399 of 400 agree with Synapse's table.",
    caveat: {
      text: "ProtParam's weights were inferred from queries with 420 synthetic probes, so none of its table is copied. The one difference is KQ (ProtParam 24.68, Synapse 24.64, the value Biopython also carries); one KQ shifts the index of a 100-residue protein by 0.004.",
      source: "docs/METHODS.md",
      quote:
        "ProtParam was queried with 420 synthetic probes (`X*5` and `X*4+Y`); since II = (10/L) * sum of the dipeptide weights, every weight it uses follows from those measurements, so none of its table is copied. 399 of 400 agree with Synapse's table. The one difference is KQ: ProtParam 24.68, Synapse 24.64 (the value Biopython's `DIWV` also carries). Which is the value of the 1990 paper cannot be decided without the paper, so the table is unchanged and the difference is recorded; one KQ shifts the index of a 100-residue protein by 0.004.",
    },
  },
  {
    label: "NCBI gc.prt: genetic-code tables equal to Synapse's",
    value: "27/27",
    source: "docs/RELEASE_NOTES.md",
    quote: "NCBI's genetic-code tables (27/27)",
    caveat: {
      text: "All 27 tables are checked against NCBI's gc.prt, version 4.6, which they are copied from. In codes 27, 28 and 31 some codons are context-dependent; Synapse ends ORFs at them, so ORF predictions in these codes are a conservative reading.",
      source: "docs/METHODS.md",
      quote:
        "Genetic codes: all 27 NCBI codes, copied from NCBI's gc.prt 4.6 (`core/seqtools.py`; checked against the file and Biopython). In codes 27, 28 and 31 some codons are context-dependent: NCBI lists an amino acid (e.g. TGA = Trp in code 27) and marks them as able to terminate. Synapse ends ORFs at them and decodes them as that amino acid inside a sequence; ORF predictions in these codes are therefore a conservative reading",
    },
  },
];

/** The sentence of CITATION.cff's abstract; the only place where the words "validated" and "not" meet on the site. */
export const NOT_VALIDATED = "Synapse is research and teaching software and is not experimentally or clinically validated.";

/** The address of a source document in the repository. */
export const sourceUrl = (source: ClaimSource): string => `https://github.com/SynapseBio19/synapse/blob/main/${source}`;

// ---------------------------------------------------------------------------------------------------------------------
// Run times (docs/BENCHMARKS.md section 1): the current code on the E. coli K-12 genome or, where the row says so, on a
// part of it, run by the terminal version's engine. Stored and tested like the claims above. Only the "After (Phase 10)"
// column and the peak memory are used; the former times of the table are not repeated.

const VARIATION = "Wall times vary by a few percent between runs.";
const MACHINE_TEXT =
  "Measured on one machine (Intel Core Ultra 7 255HX, 15.4 GB of memory, Windows 11) with CPython 3.14.6, as the terminal version runs. These are not browser times.";
const MACHINE_QUOTE = "| CPU | Intel Core Ultra 7 255HX (20 logical processors) | | Memory | 15.4 GB | | System | Windows 11 (10.0.26200), CPython 3.14.6 |";

const caveat = (extraText: string, ...extraQuotes: string[]): Caveat => ({
  text: `${MACHINE_TEXT} ${VARIATION}${extraText ? ` ${extraText}` : ""}`,
  source: "docs/BENCHMARKS.md",
  quote: MACHINE_QUOTE,
  extraQuotes: [VARIATION, ...extraQuotes],
});

/** For the comparison row, whose own source cell (84 s and 73 s for unchanged code) contradicts "vary by a few percent". */
const COMPARISON_CAVEAT: Caveat = {
  text: `${MACHINE_TEXT} The same code took 84 s in an earlier run. The module recommends at most 2,000 nt.`,
  source: "docs/BENCHMARKS.md",
  quote: MACHINE_QUOTE,
  extraQuotes: ["| 84 s | 73 s (unchanged code; run-to-run variation) |", "The module recommends at most 2,000 nt."],
};

const row = (label: string, value: string, quote: string, extra: Caveat = caveat("")): Claim => ({ label, value, source: "docs/BENCHMARKS.md", quote, caveat: extra });

export const GENOME_SCALE: Claim[] = [
  row("Load FASTA: the genome record (4.6 Mb)", "0.3 s, 42 MB peak memory", "| Load FASTA | 4.6 Mb record | 0.3 s | 0.3 s | 42 MB |"),
  row(
    "Sequence overview of the whole genome (defaults: 100-nt profiles, step 1)",
    "41 s, 0.64 GB peak memory",
    "| Sequence overview | defaults (100-nt profiles, step 1) | 154 s | 41 s | 0.64 GB (3.5 GB before) |",
  ),
  row(
    "ORF search of the whole genome (defaults: ATG, at least 75 nt, longest per stop)",
    "11.7 s, 0.50 GB peak memory",
    "| ORF search | defaults (ATG, ≥ 75 nt, longest per stop) | 499 s | 11.7 s | 0.50 GB |",
  ),
  row(
    "ORF search of the whole genome (code 11, ATG/GTG/TTG, at least 90 nt, 66,712 ORFs)",
    "87 s",
    "| ORF search | code 11, ATG/GTG/TTG, ≥ 90 nt, 66,712 ORFs | not measured | 87 s | – |",
  ),
  row(
    "RNA analysis of the whole genome as one transcript",
    "137 s, 2.1 GB peak memory",
    "| RNA analysis | whole genome as one transcript | > 600 s (time limit) | 137 s | 2.1 GB |",
    caveat("The RNA module is meant for transcripts; for a genome, analyze the ORFs.", "The RNA module is meant for transcripts; for a genome, analyze the ORFs."),
  ),
  row(
    "Restriction digest of the whole genome (all 22 enzymes, 119,067 cuts, 93,240 fragments)",
    "5.9 s, 0.48 GB peak memory",
    "| Restriction digest | all 22 enzymes, 119,067 cuts, 93,240 fragments | > 900 s (time limit) | 5.9 s | 0.48 GB |",
  ),
  row(
    "Primer design for one target region of the genome (positions 2,000,001-2,000,600)",
    "1.7 s, 65 MB peak memory",
    "| Primer design | target 2,000,001-2,000,600 | 1.6 s | 1.7 s | 65 MB |",
  ),
  row("Protein analysis of one gene, thrA (2,463 nt)", "0.27 s, 42 MB peak memory", "| Protein analysis | thrA (2,463 nt) | 0.35 s | 0.27 s | 42 MB |"),
  row(
    "Sequence comparison of two 2-Mb sequences that differ by one SNP",
    "73 s, 0.45 GB peak memory",
    "| Sequence comparison | 2 Mb against 2 Mb with one SNP | 84 s | 73 s (unchanged code; run-to-run variation) | 0.45 GB |",
    COMPARISON_CAVEAT,
  ),
];

/**
 * The one browser measurement of docs/BENCHMARKS.md. It belongs to the restriction overview analysis
 * (`analyze_restriction`, all 22 Type II enzymes), which is a different analysis from the restriction digest of the table
 * above (5.9 s), so the two numbers are not compared. The like-for-like terminal time is the 25 s of the same section.
 * Nothing is claimed for other analyses in the browser.
 */
export const BROWSER_MEASUREMENT: Claim[] = [
  {
    label: "Restriction overview analysis of the whole genome in the browser (Edge, all 22 Type II enzymes)",
    value: "37 s",
    source: "docs/BENCHMARKS.md",
    quote: "In the browser (Edge, `genome-scale.spec.ts`) the analysis takes 37 s on the genome",
    caveat: {
      text: "This is the overview analysis only, a different analysis from the restriction digest in the table above; nothing is claimed for other analyses. The terminal version took 25 s for the same analysis in the same section. The source names no machine for the browser run.",
      source: "docs/BENCHMARKS.md",
      quote: "| 4.64 Mb genome, linear (119,067 sites) | did not finish within 15 minutes | 25 s | not comparable |",
      extraQuotes: ["`analyze_restriction` with all 22 Type II enzymes on"],
    },
  },
];
