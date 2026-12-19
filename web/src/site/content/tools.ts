// SPDX-License-Identifier: AGPL-3.0-or-later
// The ten tool cards of the landing and features pages. The summaries are written from docs/USER_GUIDE.md section 6 and
// add no claim of their own; `guideAnchor` is the id of the module's heading in the rendered guide (the same rule as
// the app's help module, which renders the guide with Astro: github-slugger).

export type ToolStatus = "available" | "limited" | "coming-soon";

export interface Tool {
  id: string;
  name: string;
  /** One factual sentence. */
  summary: string;
  status: ToolStatus;
  /** What a "limited" tool cannot do; stated wherever the tool's card or feature text appears. */
  limits?: string;
  /** Id of the module's heading in the rendered user guide (without "#"). */
  guideAnchor: string;
  /** Does the browser app have the module? */
  webApp: boolean;
  /** Does the terminal/desktop version have it? */
  terminal: boolean;
}

export const CRISPR_LIMITS = "No CFD score and no genome-wide off-target search.";

export const TOOLS: Tool[] = [
  {
    id: "sequence-orf",
    name: "Sequence & ORF",
    summary: "Reports length, composition, GC content and CpG statistics, and finds six-frame ORFs with any of the 27 NCBI genetic codes.",
    status: "available", guideAnchor: "sequence-overview-1", webApp: true, terminal: true,
  },
  {
    id: "rna",
    name: "RNA",
    summary: "Transcribes an ORF or the whole sequence and reports composition, codon usage, Kozak context and a hairpin screen, with energy-based folding in the desktop and terminal version.",
    status: "available", guideAnchor: "rna-analysis-3", webApp: true, terminal: true,
  },
  {
    id: "protein",
    name: "Protein",
    summary: "Translates an ORF or a protein record and reports mass, pI, GRAVY, instability index, extinction coefficient and a hydropathy profile, with transmembrane and signal-peptide screens that are not TMHMM or SignalP predictions.",
    status: "available", guideAnchor: "protein-analysis-4", webApp: true, terminal: true,
  },
  {
    id: "restriction-cloning",
    name: "Restriction & cloning",
    summary: "Searches 22 Type II and 4 Type IIS enzymes, digests linear and circular sequences, shows fragments and gel bands, and offers cloning analyses.",
    status: "available", guideAnchor: "restriction--cloning-5", webApp: true, terminal: true,
  },
  {
    id: "primer-design",
    name: "Primer design",
    summary: "Designs primer pairs with nearest-neighbor Tm and checks hairpins, dimers, amplicon limits and specificity against the loaded sequence.",
    status: "available", guideAnchor: "primer-design-6", webApp: true, terminal: true,
  },
  {
    id: "mutation-variants",
    name: "Mutation & variants",
    summary: "Aligns a reference and a variant sequence, names the changes in HGVS notation, and normalizes, filters and exports VCF variants.",
    status: "available", guideAnchor: "mutation--variant-analysis-7", webApp: true, terminal: true,
  },
  {
    id: "blast",
    name: "BLAST (NCBI)",
    summary: "Searches NCBI's servers and shows identity, query coverage, E-value and an evidence label, with local BLAST+ databases available in the desktop and terminal version.",
    status: "available", guideAnchor: "blast-search-9", webApp: true, terminal: true,
  },
  {
    id: "literature",
    name: "Literature",
    summary: "Searches PubMed, Europe PMC, OpenAlex and Crossref together, removes duplicates and exports JSON, CSV, text, RIS or BibTeX.",
    status: "available", guideAnchor: "literature-search-10", webApp: true, terminal: true,
  },
  {
    id: "crispr",
    name: "CRISPR",
    summary: "Lists guide candidates for SpCas9, SpCas9-NG, SaCas9 and Cas12a and searches for off-targets in the sequences you supply.",
    status: "limited", limits: CRISPR_LIMITS, guideAnchor: "crispr-guide-design-8", webApp: true, terminal: true,
  },
  {
    id: "planner",
    name: "AI Experiment Planner",
    summary: "Planned, not available.",
    status: "coming-soon", guideAnchor: "ai-experiment-planner-11", webApp: false, terminal: false,
  },
];

/** Things the browser app does not offer (docs/USER_GUIDE.md sections 2 and 6); `quote` is the sentence of the guide that says it. */
export interface TerminalOnly {
  name: string;
  text: string;
  quote: string;
}

export const TERMINAL_ONLY: TerminalOnly[] = [
  {
    name: "Local BLAST+ searches",
    text: "Search a BLAST+ database on your own disk. BLAST+ from NCBI and a database are needed.",
    quote: "searches need BLAST+ and a database.",
  },
  {
    name: "BLAST database manager",
    text: "Downloads NCBI databases and shows their size, release and your free disk space first.",
    quote: "downloads NCBI databases and shows their size, release and your free disk space first",
  },
  {
    name: "Energy-based RNA secondary structure",
    text: "The folding view of the RNA module, which needs the optional ViennaRNA component.",
    quote: "the energy-based folding is available in the desktop/terminal version",
  },
];
