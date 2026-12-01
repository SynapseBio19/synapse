// SPDX-License-Identifier: AGPL-3.0-or-later
// Display helpers of the Protein module: formatting and 0-based -> 1-based conversion only. Every value, label and
// summary comes from the engine (core.api.analyze_protein / analyze_protein_from_cds and
// analyses.protein.interpret_protein, through the bridge's run_protein).
import { displayRange, formatRange, frameLabel } from "../../format/coords";
import { formatFixed, formatInt, formatPercent } from "../../format/numbers";
import { labelOf } from "../../modules";
import { signed } from "../rna/rnaFormat";
import type { Listing, SelectedOrfInfo, TextListing } from "../rna/rnaFormat";

/**
 * The note when a DNA/RNA record has no selected ORF: the terminal's three NOTE lines (synapse_gen/app.py
 * show_protein_requires_orf), lines 1 and 3 word for word; line 2 names the web app's own sidebar entry instead of the
 * terminal's "[2] ORF Analysis". The bridge's input error (modules_protein.NO_ORF_SELECTED) is the source; the unit
 * test checks this text against it (engine-generated fixture).
 */
export const NO_ORF_SELECTED =
  "No ORF has been selected.\n" +
  `Please run ${labelOf("orfs")} first and select an ORF.\n` +
  "Protein Analysis will not use the full DNA sequence as a fallback.";

/** docs/USER_GUIDE.md step 4, "What the numbers mean", word for word: the term (italic there), then the text. */
export const GUIDE_HELP = {
  molecular_weight: { term: "Molecular weight", text: ": the average mass of the chain." },
  pI: {
    term: "Isoelectric point (pI)",
    text: ": the pH at which the protein carries no net charge. It is computed from the sequence; modifications and folding shift the real value.",
  },
  gravy: {
    term: "GRAVY",
    text: ": the average Kyte-Doolittle hydropathy; positive values suggest a hydrophobic, possibly membrane-associated protein.",
  },
  instability_index: {
    term: "Instability index",
    text: " (Guruprasad et al. 1990): above 40 a protein is predicted to be unstable in a test tube. It is an empirical rule from 1990 data, not a measurement.",
  },
  extinction_coefficient: {
    term: "Extinction coefficient",
    text: ": absorbance at 280 nm, used to measure protein concentration; it assumes the protein in water.",
  },
} as const;

export type HelpKey = keyof typeof GUIDE_HELP;

export interface MolecularWeight {
  min: number | null;
  max: number | null;
  ambiguous: boolean;
  undetermined: boolean;
  known_mass: number;
}

export interface CodonRecord {
  number: number;
  codon: string;
  /** 1-based first base of the codon in the coding RNA. */
  start: number;
  /** 1-based last base (inclusive). */
  end: number;
  status: string;
  amino_acid: string | null;
  possibilities: string[];
}

/** A window of the protein with its 1-based inclusive positions as the engine reports them. */
export interface Region {
  start: number;
  end: number;
  hydropathy: number;
}

export interface Translation {
  rna: TextListing;
  reading_frame: string;
  genetic_code: number;
  protein: TextListing;
  codons_processed: number;
  codon_records: Listing<CodonRecord>;
  start_codon: string | null;
  starts_with_aug: boolean;
  stop_found: boolean;
  stop_codon: string | null;
  /** 1-based first base of the stop codon. */
  stop_position: number | null;
  trailing_nucleotides: number;
}

export interface Interpretation {
  applicability: { level: string; reason: string };
  hydropathy: string;
  charge: string;
  stability: string;
  most_abundant: { residue: string; count: number } | null;
  flexibility: { average: number; minimum: number; maximum: number } | null;
}

/** The fields of the bridge's protein result the views read (see modules_protein.py). */
export interface ProteinData {
  protein: TextListing;
  length: number;
  quality: {
    standard_residues: number;
    nonstandard_residues: number;
    ambiguous_residues: number;
    invalid_residues: number;
    valid: boolean;
    fully_resolved: boolean;
  };
  composition: { counts: Record<string, number>; resolved_length: number; ambiguous_count: number };
  percentages: Record<string, number>;
  properties: {
    hydrophobic_percentage: number;
    polar_percentage: number;
    positive_percentage: number;
    negative_percentage: number;
    aromatic_percentage: number;
  };
  molecular_weight: MolecularWeight;
  pI: number | null;
  charges: Record<string, number>;
  gravy: number | null;
  hydrophobic_regions: Listing<Region>;
  transmembrane_domains: Listing<Region>;
  instability_index: number | null;
  aliphatic_index: number;
  aromaticity: number;
  extinction_coefficient: {
    reduced_cysteine: number;
    oxidized_cysteine: number;
    tryptophan: number;
    tyrosine: number;
    cysteine: number;
    disulfide_pairs: number;
    unpaired_cysteine: number;
    wavelength_nm: number;
  };
  secondary_structure: { helix: number; turn: number; sheet: number };
  signal_peptide: { predicted: boolean; evidence: string };
  translation: Translation | null;
  source_label: string;
  selected_orf: SelectedOrfInfo | null;
  interpretation: Interpretation;
  amino_acids: Record<string, { three_letter: string; name: string; type: string }>;
}

/** A label/value row; `help` names the guide's explanation shown beside the value. */
export type Row = [string, string] | [string, string, HelpKey];

/** "31,557 Da", a range "1,140 – 1,141 Da" for unresolved residues, or the known part when it is undetermined. */
export function molecularWeight(mw: MolecularWeight): string {
  if (mw.min === null || mw.max === null) return `Undetermined (known residues: ${formatFixed(mw.known_mass, 0)} Da)`;
  if (mw.ambiguous) return `${formatFixed(mw.min, 0)} – ${formatFixed(mw.max, 0)} Da`;
  return `${formatFixed(mw.min, 0)} Da`;
}

/** The terminal's result of one codon: STOP, the amino acid, the possible ones, or "?". */
export function codonResult(record: Pick<CodonRecord, "status" | "amino_acid" | "possibilities">): string {
  if (record.status === "stop") return "STOP";
  if (record.amino_acid !== null) return record.amino_acid;
  if (record.possibilities.length > 0) return record.possibilities.join("/");
  return "?";
}

/** The composition in the terminal's order: count down, then the one-letter code. */
export function sortedComposition(counts: Record<string, number>): [string, number][] {
  return Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

/** The terminal's status label; the engine's booleans decide it. */
export function qualityStatus(quality: ProteinData["quality"]): string {
  if (!quality.valid) return "INVALID";
  if (!quality.fully_resolved) return "VALID - unresolved residues present";
  return "VALID - fully resolved";
}

/** "ORF-001": the terminal's name of an ORF rank. */
export function orfName(rank: number): string {
  return `ORF-${String(rank).padStart(3, "0")}`;
}

/** The line above the tabs: what the numbers describe. */
export function sourceLine(data: Pick<ProteinData, "source_label" | "selected_orf">, recordLength: number, identifier: string): string {
  const orf = data.selected_orf;
  if (data.source_label === "Selected ORF" && orf) {
    const range = formatRange(displayRange(orf.start, orf.stop, recordLength));
    return `Analyzed: Selected ORF (ORF ${orf.rank}, ${frameLabel(orf.frame)}, ${range})`;
  }
  return `Analyzed: Protein record (${identifier})`;
}

/** The terminal's input block (source, ORF fields or the record, protein length). */
export function inputRows(data: ProteinData, identifier: string): Row[] {
  const orf = data.selected_orf;
  const rows: Row[] = [["Source", data.source_label]];
  if (orf) {
    rows.push(
      ["ORF", orfName(orf.rank)],
      ["ORF length", `${formatInt(orf.length)} bp`],
      ["Strand", orf.strand === "-" ? "−" : "+"],
      ["Reading frame", frameLabel(orf.frame)],
      ["ORF status", orf.status],
    );
  } else {
    rows.push(["Record", identifier]);
  }
  rows.push(["Protein length", `${formatInt(data.length)} aa`]);
  return rows;
}

const optional = (x: number | null, digits: number) => (x === null ? null : formatFixed(x, digits));

/** The terminal's KEY PROPERTIES block, with the guide's explanations beside MW, pI, GRAVY and II. */
export function keyPropertyRows(data: ProteinData): Row[] {
  const rows: Row[] = [["Molecular weight", molecularWeight(data.molecular_weight), "molecular_weight"]];
  const pI = optional(data.pI, 2);
  if (pI !== null) rows.push(["Theoretical pI", pI, "pI"]);
  if (data.gravy !== null) rows.push(["GRAVY", signed(data.gravy, 3), "gravy"]);
  const ii = optional(data.instability_index, 2);
  if (ii !== null) rows.push(["Instability index", ii, "instability_index"]);
  rows.push(["Aliphatic index", formatFixed(data.aliphatic_index, 2)], ["Aromaticity", formatFixed(data.aromaticity, 3)]);
  return rows;
}

/** The terminal's composition groups. */
export function compositionRows(data: ProteinData): Row[] {
  const p = data.properties;
  return [
    ["Hydrophobic", formatPercent(p.hydrophobic_percentage)],
    ["Polar", formatPercent(p.polar_percentage)],
    ["Positive", formatPercent(p.positive_percentage)],
    ["Negative", formatPercent(p.negative_percentage)],
    ["Aromatic", formatPercent(p.aromatic_percentage)],
  ];
}

/** The terminal's SEQUENCE QUALITY block (Sec/Pyl only when present). */
export function qualityRows(data: ProteinData): Row[] {
  const q = data.quality;
  const rows: Row[] = [["Standard residues", formatInt(q.standard_residues)]];
  if (q.nonstandard_residues) rows.push(["Sec/Pyl (U, O)", formatInt(q.nonstandard_residues)]);
  rows.push(
    ["Ambiguous residues", formatInt(q.ambiguous_residues)],
    ["Invalid residues", formatInt(q.invalid_residues)],
    ["Status", qualityStatus(q)],
  );
  return rows;
}

/** The terminal's EXTINCTION COEFFICIENT block, with the guide's explanation. */
export function extinctionRows(data: ProteinData): Row[] {
  const e = data.extinction_coefficient;
  const rows: Row[] = [
    ["Wavelength", `${formatInt(e.wavelength_nm)} nm`],
    ["Tryptophan", formatInt(e.tryptophan)],
    ["Tyrosine", formatInt(e.tyrosine)],
    ["Cysteine", formatInt(e.cysteine)],
    ["All Cys reduced", `${formatInt(e.reduced_cysteine)} M⁻¹ cm⁻¹`, "extinction_coefficient"],
    ["Max. disulfide form", `${formatInt(e.oxidized_cysteine)} M⁻¹ cm⁻¹`],
    ["Disulfide pairs", formatInt(e.disulfide_pairs)],
  ];
  if (e.unpaired_cysteine) rows.push(["Unpaired cysteine", "1"]);
  return rows;
}

/** The terminal's interpretation labels (computed by the engine). */
export function interpretationRows(data: ProteinData): Row[] {
  return [
    ["Hydropathy", data.interpretation.hydropathy],
    ["Charge", data.interpretation.charge],
    ["Stability", data.interpretation.stability],
  ];
}

/** The terminal's translation quality block. */
export function translationQualityRows(t: Translation): Row[] {
  return [
    ["Start codon", t.start_codon ?? "Not detected"],
    ["Start detected", t.start_codon ? "Yes" : "No"],
    ["Stop codon", t.stop_found && t.stop_codon ? t.stop_codon : "Not detected"],
    ["Complete endpoint", t.stop_found ? "Yes" : "No"],
    ["Trailing nucleotides", formatInt(t.trailing_nucleotides)],
    ["Translation status", t.stop_found ? "Complete" : "Partial"],
  ];
}

/** The reading frame the terminal shows for a translation: the selected ORF's own (it relabels the translation). */
export function readingFrame(data: ProteinData): string {
  return data.selected_orf ? frameLabel(data.selected_orf.frame) : data.translation?.reading_frame ?? "N/A";
}

/** Columns of the hydrophobic and TM regions (the engine's positions, 1-based inclusive). */
export function regionColumns(prefix: string) {
  return [
    { label: prefix, cell: (_r: Region, index: number) => formatInt(index + 1), align: "right" as const },
    { label: "Position", cell: (r: Region) => `${formatInt(r.start)}–${formatInt(r.end)}` },
    { label: "Hydropathy", cell: (r: Region) => signed(r.hydropathy, 2), align: "right" as const },
  ];
}

/** Columns of the codon translation (the engine's codon number). */
export const CODON_COLUMNS = [
  { label: "#", cell: (c: CodonRecord) => formatInt(c.number), align: "right" as const },
  { label: "Codon", cell: (c: CodonRecord) => c.codon, mono: true },
  { label: "Amino acid", cell: (c: CodonRecord) => codonResult(c) },
];

/** A net charge with its sign, as the terminal's `+.2f`. */
export function charge(x: number): string {
  return signed(x, 2);
}
