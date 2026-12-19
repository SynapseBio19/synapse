// SPDX-License-Identifier: AGPL-3.0-or-later
// Every number the site states about validation, with the sentence it was taken from. `quote` is copied verbatim from
// `source` (runs of whitespace count as one space); a unit test finds it there and checks that the numbers of `value`
// are in it, so a changed benchmark fails a test that names the claim.

export type ClaimSource = "docs/BENCHMARKS.md" | "docs/METHODS.md" | "docs/RELEASE_NOTES.md";

export interface Claim {
  label: string;
  value: string;
  source: ClaimSource;
  quote: string;
}

export const VALIDATION: Claim[] = [
  {
    label: "NCBI ORFfinder: ORFs reported identically",
    value: "69/69",
    source: "docs/RELEASE_NOTES.md",
    quote: "NCBI ORFfinder (69/69 ORFs)",
  },
  {
    label: "E. coli K-12 RefSeq CDS of at least 90 nt found",
    value: "4,250 of 4,250",
    source: "docs/BENCHMARKS.md",
    quote: "CDS of at least 90 nt found | 4,250 of 4,250 (100 %)",
  },
  {
    label: "Primer3 melting temperatures: largest difference over all comparisons",
    value: "0.0032 °C over 2,916 comparisons",
    source: "docs/METHODS.md",
    quote: "2,916 comparisons, max |ΔTm| 0.0032 °C",
  },
  {
    label: "bcftools norm: alleles identical",
    value: "29 of 29",
    source: "docs/METHODS.md",
    quote: "29 of 29 alleles identical",
  },
  {
    label: "Mutalyzer 3: sequence pairs identical",
    value: "11 of 11",
    source: "docs/METHODS.md",
    quote: "11 of 11 identical",
  },
  {
    label: "ClinVar: c. descriptions identical",
    value: "1,489 of 1,500",
    source: "docs/BENCHMARKS.md",
    quote: "c. description identical to ClinVar | 1,489 of 1,500",
  },
  {
    label: "ClinVar: c. descriptions equivalent (written as several changes)",
    value: "11",
    source: "docs/BENCHMARKS.md",
    quote: "c. description equivalent, written as several changes | 11",
  },
  {
    label: "ClinVar: protein changes of codon substitutions identical",
    value: "1,186 of 1,186",
    source: "docs/BENCHMARKS.md",
    quote: "Protein change of codon substitutions identical | 1,186 of 1,186",
  },
  {
    label: "ExPASy ProtParam: instability weights in agreement",
    value: "399 of 400",
    source: "docs/METHODS.md",
    quote: "399 of 400 agree with Synapse's table",
  },
  {
    label: "NCBI genetic-code tables",
    value: "27/27",
    source: "docs/RELEASE_NOTES.md",
    quote: "NCBI's genetic-code tables (27/27)",
  },
];

/** The sentence of CITATION.cff's abstract; the only place where the words "validated" and "not" meet on the site. */
export const NOT_VALIDATED = "Synapse is research and teaching software and is not experimentally or clinically validated.";
