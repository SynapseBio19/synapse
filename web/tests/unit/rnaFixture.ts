// SPDX-License-Identifier: AGPL-3.0-or-later
// A reshaped RNA result as the bridge returns it (values of the pUC19 ORF 1 run, lists cut short).
import type { ResultView } from "../../src/app/state/session.svelte";

const list = (first: unknown[], total = first.length) => ({ total, first });

const frame = (n: number, codons: number, protein: string, stop: number, length = protein.length) => ({
  frame: n, frame_offset: n - 1, genetic_code: 11, codons: list(["AUG"], codons), codon_count: codons,
  protein: { total: length, first: protein }, protein_length: length, stop_position: stop, complete: true,
});

export function rnaData(over: Record<string, unknown> = {}): Record<string, unknown> {
  const frames = [
    frame(1, 287, "MSIQHFRVALIPFFAAFCLPVFAHPETLVKVKDAEDQLGARVGYIELDLNSGKILESFRPEERFPMMSTF", 859, 286),
    frame(2, 1, "", 2),
    frame(3, 34, "EYSTFPCRPYSLFCGILPSCFCSPRNAGESKRC", 102),
  ];
  return {
    rna: { total: 861, first: "AUGAGUAUUCAACAUUUCCGUGUCGCCCUUAUUCCCUUUUUUGCGGCAUUUUGCCUUCCU", preview: "AUGAGUAUUCAACAUUUCCGUGUCGCCCUU...AUAGGUGCCUCACUGAUUAAGCAUUGGUAA" },
    length: 861,
    base_counts: { A: 224, U: 214, C: 202, G: 221 },
    base_percentages: { A: 26.01626016260163, U: 24.854819976771196, C: 23.461091753774678, G: 25.667828106852497 },
    gc_content: 49.12891986062718, au_content: 50.87108013937283,
    content_ranges: { gc_min: 49.1, gc_max: 49.1, au_min: 50.8, au_max: 50.8, ambiguous: false, evaluated_length: 861 },
    gc_skew: 0.04491725768321513, au_skew: 0.0228310502283105,
    gc_profile: list([{ start: 0, end: 99, start_1_based: 1, end_1_based: 100, gc_content: 43.0, resolved: true }], 762),
    complexity: 0.9994372556426045,
    complexity_profile: list([{ start: 0, end: 99, start_1_based: 1, end_1_based: 100, complexity: 0.976 }], 762),
    ambiguity: { ambiguous_count: 0, ambiguous_percentage: 0, ambiguous_counts: {}, ambiguous_positions: list([]), unambiguous: true },
    molecular_weight: { min: 277201.1899999991, max: 277201.1899999991, ambiguous: false, evaluated_positions: 861 },
    quality: {
      standard_count: 861, ambiguous_count: 0, invalid_count: 0, standard_percentage: 100, ambiguous_percentage: 0,
      invalid_percentage: 0, invalid_positions: list([]), valid: true, unambiguous: true,
    },
    homopolymers: list([{ base: "U", length: 6, start: 38, end: 43 }, { base: "U", length: 4, start: 50, end: 53 }], 13),
    codon_usage: {
      frame: 0, total_codons: 287, unique_codons: 61, codon_counts: { AUG: 10, UAA: 1 }, ambiguous_codons: list([]),
      ambiguous_codon_count: 0, gc3_content: 44.25087108013937,
    },
    codon_diversity: 0.21254355400696864,
    kozak: { available: false, context: null, score: null, classification: "Unavailable" },
    shine_dalgarno: { available: true, detected: false, motif: null, position: null, distance_to_start: null },
    poly_a: list([{ base: "A", start: 94, end: 97, length: 4 }], 2),
    poly_u: list([{ base: "U", start: 38, end: 43, length: 6 }], 7),
    complement: { total: 861, first: "UAC", preview: "UACUCAUAAGUUGUAAAGGCACAGCGGGAA...UAUCCACGGAGUGACUAAUUCGUAACCAUU" },
    reverse_complement: { total: 861, first: "UUA", preview: "UUACCAAUGCUUAAUCAGUGAGGCACCUAU...AAGGGCGACACGGAAAUGUUGAAUACUCAU" },
    structure: {
      hairpins: list([
        { start: 141, end: 163, stem_length: 6, loop_length: 11, pairing_fraction: 1, wobble_pairs: 0, left_stem: "GGAUCU", right_stem: "AGAUCC" },
        { start: 70, end: 89, stem_length: 5, loop_length: 10, pairing_fraction: 1, wobble_pairs: 0, left_stem: "UCACC", right_stem: "GGUGA" },
      ], 546),
      hairpin_count: 546, hairpin_count_with_gu: 2273,
      homopolymers: list([], 13), homopolymer_count: 13,
    },
    start_stop: {
      starts: list([{ codon: "AUG", position: 0, position_1_based: 1 }, { codon: "AUG", position: 97, position_1_based: 98 }], 19),
      start_count: 19,
      stops: list([{ codon: "UGA", position: 1, position_1_based: 2 }], 43),
      stop_count: 43,
    },
    feature_score: { score: 90, classification: "High", reasons: ["No IUPAC ambiguity detected.", "High sequence complexity."] },
    summary: {
      length: 861, gc_content: 49.12891986062718, au_content: 50.87108013937283, ambiguous_count: 0, ambiguous_percentage: 0,
      invalid_count: 0, start_count: 19, stop_count: 43, complexity: 0.9994372556426045, homopolymer_count: 13,
      hairpin_count: 546, feature_score: 90, feature_classification: "High",
    },
    genetic_code: 11,
    translation_frames: { genetic_code: 11, frames, best_frame: frames[0] },
    source_label: "Selected ORF",
    selected_orf: {
      key: "--3:1625-2485", rank: 1, strand: "-", frame: -3, start: 1625, stop: 2485, length: 861, protein_length: 286,
      genetic_code: 11, status: "Complete",
    },
    iupac_meanings: {},
    dna_preview: "ATGAGTATTCAACATTTCCGTGTCGCCCTT...ATAGGTGCCTCACTGATTAAGCATTGGTAA",
    ...over,
  };
}

export function structureData(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    available: false, tool: "ViennaRNA", version: null,
    energy_model: "Turner 2004 nearest-neighbor parameters (ViennaRNA default)",
    reference: "Lorenz R. et al. (2011)", temperature_c: 37.0, length: 861, warnings: [],
    limitations: ["Not an experimentally determined structure."],
    reason: "ViennaRNA is not available (ModuleNotFoundError: No module named 'RNA').",
    structure: null, mfe_kcal_per_mol: null, paired_fraction: null, mfe_hairpins: [],
    source_label: "Selected ORF",
    ...over,
  };
}

export function view(module: string, id: string, data: Record<string, unknown>): ResultView {
  return {
    result_id: id, module, parameters: { profile_window: 100, profile_step: 1, genetic_code: 11 }, warnings: [],
    limitations: ["A limit of the RNA analysis."], input_sha256: "a".repeat(64), input_description: "pUC19 ORF 1",
    synapse_version: "1.0", python_version: "3.14", created_at: "2026-11-30T10:00:00+00:00", data,
  };
}
