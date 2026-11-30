# Synapse – methods, defaults and limitations

This document states what each analysis computes, which defaults it uses,
where those defaults come from, and what has (and has not) been checked.
Synapse is research and teaching software. **No result has been validated
experimentally, and Synapse has not been benchmarked against established
tools except where a specific check is listed below.** Context-dependent
thresholds are conventions, not universal biological limits; all of them can
be changed.

Validation levels used below:

- **Known-answer test**: reproduces a published worked example or a value
  computed by hand from the published equations.
- **Implementation cross-check**: agrees with an independent implementation
  of the same equations written for the test suite (checks the code, not the
  model).
- **Not independently validated**: covered only by regression (golden) tests,
  which detect changes but do not prove correctness.

Coordinates: user-facing positions are 1-based and inclusive. Internally,
`core.models.Interval` is 0-based half-open with a strand; Synapse ORF dicts
use 0-based inclusive `start <= stop` on the forward strand.

---

## Sequence input (`fileio/`)

- FASTA and GenBank (`.gb/.gbk`). GenBank topology is read from the LOCUS
  line; FASTA headers may carry `topology=circular`.
- Molecule type: GenBank LOCUS (`aa` = protein; `DNA`, `mRNA`, `ss-RNA`, …
  = nucleotide) and the NCBI FASTA modifier `[moltype=...]`
  (`[moltype=protein]` is a Synapse extension) are read as a declared
  type. Each record is classified with `core.alphabets` and carries its
  type and its evidence level into provenance and the report. Without a declared
  type the letters decide (see "Sequence types").
- Main menu: a record whose type cannot be determined is not guessed; the
  user declares DNA, RNA or protein. RNA records are analyzed in the DNA
  alphabet (U read as T), which the report records. Protein records open
  the protein menu (protein analysis, BLAST, report).
- `core.api` entry points that make external requests refuse to run
  unless the caller confirms explicitly: `blast_search(engine="remote")`
  needs `send_to_ncbi=True` and `literature_search` needs
  `send_to_providers=True`. This keeps the privacy gate the terminal menu
  applies, which a non-interactive layer cannot ask for.
- `core.api`: nucleotide analyses accept DNA and RNA (RNA converted, with a
  warning); restriction digests and CRISPR guide design accept DNA only,
  because both act on DNA; `analyze_protein` takes proteins. Every entry
  point accepts `sequence_type=` for an undetermined sequence.
- Provenance: file SHA-256, sequence SHA-256, path, format, record index.
- The GenBank reader reports what it could not read as record notes:
  symbols dropped from ORIGIN (S21) and feature locations in forms it
  does not parse, such as `order()`, remote accession references and
  between-base sites, which keep their raw string and have no interval
  (S10).
- GenBank locations: simple spans, `complement()` and `join()` are parsed;
  other forms keep only the raw string.

## Sequence types (`core/alphabets.py`)

- Alphabets: IUPAC nucleotide codes (Cornish-Bowden 1985) with T for DNA
  and U for RNA; the IUPAC-IUB one-letter amino-acid codes (JCBN 1984)
  with the ambiguity codes B, Z, X and the later additions J (Leu/Ile),
  U (selenocysteine) and O (pyrrolysine), as used by NCBI and Biopython;
  `*` for a stop. Gaps and digits belong to no alphabet. The letter sets
  are checked against `Bio.Data.IUPACData` in the tests.
- Normalization removes whitespace and uppercases; it never converts U to
  T and never drops a symbol.
- Classification without a declared type (`classify_sequence`) gives a
  sequence type and an evidence level (`evidence`: CONFIRMED, PROBABLE,
  AMBIGUOUS or INVALID). The level is categorical; it is not a
  probability:
  - symbols that exist only in the protein alphabet (E F I J L O P Q X Z
    `*`) → protein, CONFIRMED;
  - only A, C, G, T/U and N → DNA or RNA, PROBABLE (never confirmed:
    every nucleotide code is also an amino-acid letter);
  - other nucleotide ambiguity codes, or T and U together → AMBIGUOUS:
    no type is chosen and the caller must declare one;
  - empty, or symbols outside every alphabet → INVALID.
- This is a categorical rule about which letters occur, not a cut-off on
  their frequency. No published threshold exists for telling a nucleotide
  sequence from a peptide by letter frequency, so Synapse uses none.
- A declared type (by the caller, or by file metadata) is CONFIRMED when
  the sequence fits that alphabet and INVALID when it does not. File
  metadata usually says only "nucleotide": GenBank and other databases
  write RNA molecules in the DNA alphabet, so the letters then decide
  between DNA and RNA.

## Sequence overview (`analyses/sequence.py`)

- GC and AT content are percentages of the unambiguous bases. With IUPAC
  ambiguity codes present, a minimum and maximum over every resolution of
  the codes are reported as well.
- GC skew = (G − C)/(G + C); AT skew = (A − T)/(A + T); 0 when the
  denominator is 0.
- Sequence complexity is the Shannon entropy of the A/C/G/T composition
  divided by its maximum of 2 bits, so it runs from 0 (one base) to 1
  (all four equally frequent). It measures composition only and does not
  detect repeats: `ACGT` repeated 100 times scores 1.000 and `AT`
  repeated 100 times 0.500. The classes high (≥ 0.75), moderate (≥ 0.50)
  and low are Synapse conventions. The RNA, CRISPR and mutation modules
  use the same measure (the mutation module as a percentage); the field
  names keep the word "complexity" for compatibility.
- Homopolymers: runs of at least 4 identical bases.
- CpG islands: 200-bp windows with GC ≥ 50% and an observed/expected CpG
  ratio ≥ 0.60, where expected = C·G/window length (the criteria of
  Gardiner-Garden and Frommer 1987).
- Molecular mass: composition-based sums of nucleotide residue masses
  for single- and double-stranded DNA, with a range for ambiguous bases;
  the average estimate uses 660 Da per bp. Calculators differ in their
  residue-mass and terminal-group conventions, so the value is an
  estimate.
- Validation: the module self-test (`run_sequence_self_test`, run by the
  suite) checks counts, content, skew, entropy, CpG count, IUPAC ranges
  and the average mass on small constructed sequences, and the golden
  master guards the outputs. CpG-island windows and the residue masses
  are not compared with an external tool (not independently validated).
- Long sequences (2026-11-20). The window scans (CpG islands, GC and
  complexity profiles) take each window's base counts from prefix counts
  (`core/windows.py`) instead of recounting the slice: the same integers
  and formulas, so the same floats (tests/test_window_scans.py compares
  with the former loops). Above 200,000 profile windows
  (`DEFAULT_MAX_PROFILE_POINTS`, about 200 kb at step 1) `analyze_sequence`
  stores every k-th window of the two profiles, with k chosen so that at
  most 200,000 remain, and adds `profile_resolution` (total windows, k,
  stored step). The profile statistics (minimum, maximum, average and
  their positions) are still computed over every window, by a streaming
  pass that gives the same values as before. A 4.6 Mb genome needed
  3.5 GB for the two full profiles; it now needs about 0.6 GB
  (docs/BENCHMARKS.md). Shorter input is unchanged.

## Motif search (`analyses/_sequence/motif.py`, `core.api.find_motif`)

- What is matched: a window of the sequence matches the pattern when, at
  every position, the sequence symbol and the pattern symbol have at
  least one base in common (IUPAC overlap, `bases_match` of the
  restriction module; the same rule as restriction-site matching).
  Overlapping windows are all reported. The pattern is case-insensitive;
  an RNA pattern is read with U as T. An empty pattern or one with a
  symbol outside A C G T U R Y S W K M B D H V N is refused, naming the
  symbol.
- N in the sequence matches every pattern symbol (its base set overlaps
  all of them), exactly as in restriction-site matching. Hits inside runs
  of N are therefore reported; the hit's `matched` text shows the N, so
  they can be told from confirmed matches.
- Strands: with both strands (the default) the minus-strand hits are the
  windows matching the reverse complement of the pattern, reported in
  forward coordinates with strand `-`; `matched` is always the forward
  text. A palindromic pattern such as GAATTC is reported once per strand
  at the same position.
- Coordinates: engine data are 0-based (`start_0based`,
  `end_0based_inclusive`); the 1-based pair is start + 1 and end + 1. On
  a circular record windows across the origin are found; their end is the
  wrapped position, so `end_0based_inclusive < start_0based` (and
  `end_1_based < start_1_based`). A pattern longer than a circular
  sequence finds nothing. A linear record is never searched across its
  ends.
- Truncation: hits are sorted by start (plus strand before minus at the
  same start); at most `max_hits` (default 10,000) are returned.
  `hit_total` is the full count and `truncated` is true when hits were
  left out.
- Validation: tests/test_motif_search.py compares the EcoRI site in pUC19
  with the digest of `restriction_digest` and checks constructed
  sequences derived by hand. No external motif tool was compared.

## ORF search (`analyses/orf.py`)

| Parameter | Default | Alternatives |
|---|---|---|
| Minimum length | 75 nt incl. stop | any value ≥ 3 |
| Start codons | ATG only | ATG/GTG/TTG (`atg_and_alternative`); NCBI starts of the table (`table_starts`) |
| Nested ORFs | longest ORF per stop codon | every in-frame start |
| Ranking | length | legacy heuristic score |
| Genetic code | NCBI table 1 | any of the 27 NCBI tables |

- Defaults follow the conventions of NCBI ORFfinder (minimal length 75 nt,
  ATG only, outermost start per stop), with one difference in counting:
  ORFfinder's minimal length does not include the stop codon, Synapse's
  does. Synapse therefore also reports ORFs of exactly 75 nt including the
  stop (24 codons), which ORFfinder omits; `min_length=78` reproduces
  ORFfinder's 75 nt exactly (comparison below). They are screening conventions:
  short ORFs, non-ATG starts and nested ORFs exist and can be enabled.
- `LEGACY_ORF_SETTINGS` reproduces the pre-2026-10-29 behavior (10 nt,
  ATG/GTG/TTG, all starts, heuristic ranking); a test proves equivalence.
- The first codon of an ORF is translated as initiator Met when it is an
  initiation codon of the ORF's genetic code (`orf.initiation_codons`:
  the NCBI start codons of the table plus, for table 1, Synapse's GTG
  policy; table 1 = ATG, CTG, GTG, TTG). An IUPAC codon counts only if
  every reading is an initiation codon. Internal codons always use the
  elongation code (e.g. internal CTG = Leu, internal GTG = Val).
- Genetic codes: all 27 NCBI codes, copied from NCBI's gc.prt 4.6
  (`core/seqtools.py`; checked against the file and Biopython). In codes
  27, 28 and 31 some codons are context-dependent: NCBI lists an amino
  acid (e.g. TGA = Trp in code 27) and marks them as able to terminate.
  Synapse ends ORFs at them and decodes them as that amino acid inside a
  sequence; ORF predictions in these codes are therefore a conservative
  reading (the true gene end needs context Synapse does not model).
- An ORF is translated with its own genetic code: `translate_orf_sequence`
  and `core.api.analyze_protein_from_cds` accept the ORF dict and read its
  `genetic_code` (a conflicting explicit table is an error). A bare DNA
  string defaults to table 1.
- The "heuristic score" (`orf["heuristic_score"]`, 0-100 with a
  High/Moderate/Low/Very Low band) is a ranking aid, not a probability of
  coding. It adds fixed points for completeness, start codon, length,
  translation safety, ambiguous codons, Kozak context and a
  Shine-Dalgarno match; the weights are Synapse conventions.
- Partial ORFs (P1-9, 2026-11-11). 3′-partial ORFs (a start codon but no
  stop before the end) are reported by default. 5′-partial ORFs, open frames
  entering from the 5′ end whose start codon lies upstream of the sequence,
  are reported on request ("Partial - Missing Start", `include_5prime_partial`;
  in the menu the Partial ORFs setting cycles 3′ end / 5′ and 3′ ends /
  excluded). Their first codon is not a start codon, so it is never read as
  initiator Met (ORF translation, protein analysis, `core.api`). Complete ORFs
  inside such a frame are kept; the per-stop rule compares ORFs of one
  status.
- Circular sequences (P1-9, 2026-11-11). The search is repeated on
  dna + dna[:n−1], and an ORF that starts in the first copy and ends in the
  second is reported as running across the origin (`wraps_origin`). Its
  coordinates stay unrolled (start ≤ stop, so length and sequence hold);
  `stop_on_circle` and the displays give its last base on the circle. Partial
  ORFs are not reported on a circle, where they would be artifacts of the
  arbitrary origin. The pipeline and `core.api` pass the record's topology.
  The longest-ORF-per-stop rule keys on strand, 3′ end and status; the frame
  was dropped from the key because it changes across the origin of a circle
  whose length is not a multiple of 3 (on a linear sequence strand and 3′
  end fix the frame, so linear results are unchanged).
- Validation: known-answer tests for frames, strands, coordinates and the
  table-2 read-through of TGA; for circles, an ORF across the origin on both
  strands and rotation invariance (the same ORFs for four origin positions of
  a 900 bp circle).
- Comparison with NCBI ORFfinder (web service, 2026-11-13,
  `tests/test_orffinder_reference.py`): pUC19 L09137.2 entered as an
  accession, genetic code 11, four settings (ATG only at 300, 150 and 75 nt;
  ATG and the table-11 alternative starts at 75 nt). All 69 ORFs ORFfinder
  reports are reported by Synapse with the same strand, start, stop, length
  and partial status, including the alternative starts CTG, ATT, ATC and ATA
  and two 3′-partial ORFs at the sequence end. With `min_length = L + 3`
  the sets are identical; with `min_length = L` Synapse adds only ORFs of
  exactly L nt (the counting difference above). The result table is stored
  as `tests/fixtures/orffinder/pUC19_L09137.2_orffinder.json`. Not covered:
  ORFs across the origin (ORFfinder's web form treats the sequence as
  linear) and 5′-partial ORFs (none on pUC19 at these settings).
- Benchmark against curated gene models (2026-11-20,
  `scripts/benchmarks/orf_refseq.py`, docs/BENCHMARKS.md): *E. coli* K-12
  MG1655 (NC_000913.3) against its RefSeq annotation, code 11, ATG/GTG/TTG,
  one ORF per stop, minimum 90 nt. Of 4,294 single-segment, non-pseudo
  CDS, 4,250 (98.98 %) are found at their stop codon; all 44 misses are
  shorter than 90 nt, so every annotated CDS of at least 90 nt is found.
  The ORF starts at the annotated start for 1,470 CDS and upstream of it
  for 2,780 (the outermost in-frame start), never downstream. The three
  selenoprotein genes end at the internal UGA, as a plain ORF search must.
  This measures sensitivity; an ORF search is not a gene predictor, and
  precision against an annotation is not a meaningful measure for it.
- Organism mode (P1-9) is not implemented as a separate switch: the genetic
  code and the start-codon policy cover the cases (e.g. table 11 with
  `table_starts` for bacteria), and a preset would only bundle them.

## RNA and protein (`analyses/rna.py`, `analyses/protein.py`)

- Translation in frame +1; ambiguous codons give `?` unless all expansions
  encode one amino acid. With `initiator_start=True` (protein analysis of
  a selected ORF, `core.api.analyze_protein_from_cds`) the first codon is
  decoded as Met only if it is an initiation codon of the genetic code —
  the same rule as the ORF translator.
- Protein analysis uses the genetic code of the selected ORF, and so
  does the RNA module's codon view (see below).
- Physicochemical values (mass, pI, GRAVY and similar) are sequence-based
  estimates. Checked against ExPASy ProtParam for ubiquitin (MW 8564.84 Da,
  pI 6.56, GRAVY −0.489, ε 1490 M⁻¹cm⁻¹).
- External reference comparison (2026-11-02, Biopython 1.88
  `Bio.SeqUtils.ProtParam`, 31 proteins of 41-400 aa): pI within 1e-4,
  GRAVY and aromaticity identical, extinction coefficients identical,
  instability index within 2e-4, average mass within 2e-5 relative (the
  residue mass tables differ slightly). `tests/test_external_reference.py`
  repeats it, skipped without Biopython.
- Instability index (Guruprasad et al. 1990): 10/L times the sum of the
  dipeptide weights. The weight for the dipeptide IG was −7.49 in Synapse
  and 1.0 in Biopython's table (`ProtParamData.DIWV`, which cites
  Guruprasad et al. 1990); it is now 1.0 (2026-11-02). The only remaining
  difference to Biopython is FY, 33.6 here and 33.601 there.
- All 400 weights compared with ExPASy ProtParam (2026-11-13,
  `tests/test_instability_expasy_reference.py`). ProtParam was queried with
  420 synthetic probes (`X*5` and `X*4+Y`); since II = (10/L) * sum of the
  dipeptide weights, every weight it uses follows from those measurements,
  so none of its table is copied. 399 of 400 agree with Synapse's table.
  The one difference is KQ: ProtParam 24.68, Synapse 24.64 (the value
  Biopython's `DIWV` also carries). Which is the value of the 1990 paper
  cannot be decided without the paper, so the table is unchanged and the
  difference is recorded; one KQ shifts the index of a 100-residue protein
  by 0.004. The primary table remains unread, so the reference for the
  correction above is still a secondary source.
- Unresolved residues ("?", from ambiguous codons) keep their position.
  Sliding windows (hydropathy, flexibility, transmembrane screen, signal
  peptide) and the instability index skip the windows or dipeptides that
  contain one instead of deleting the residue, so reported positions always
  refer to the real protein. Composition-based values (pI, GRAVY, extinction
  coefficient and similar) are computed over the resolved residues only.
- The transmembrane and signal-peptide outputs are screens based on the
  Kyte–Doolittle scale, not predictions from TMHMM/Phobius or SignalP.
- RNA hairpin screen: stems of 4-7 nt around loops of 3-12 nt are reported
  when at least 75 % of the stem positions form Watson-Crick pairs. It is a
  sequence screen without free energies; the optional MFE view below adds them.
  Since 2026-11-20 each stem is extended outward from its innermost pair
  once for all four stem lengths and abandoned at the first mismatch
  beyond (min_stem + 3) // 4, which no candidate can exceed; the
  candidates and their order are those of pairing every stem in full
  (tests/test_rna_window_scans.py). The G-U figure is counted without
  building its list. Above 200,000 profile windows the stored RNA GC and
  complexity profiles are thinned as in the sequence overview
  (`profile_resolution`).
  G·U wobble pairs (P2-5, 2026-11-11) are counted in a second figure,
  "Including G-U pairs" (`hairpin_count_with_gu`, `allow_gu=True`), not in
  the screen itself: treating G·U like G·C without an energy model raises
  the candidates on the golden-master reference from 58 to 260 rather than
  finding stronger stems.
- RNA secondary structure (P2-5, 2026-11-13; `analyses/rna_structure.py`,
  `core.api.rna_secondary_structure`, RNA menu entry 6). Optional: when
  the ViennaRNA package is installed, the minimum free energy (MFE)
  structure is computed with its default model (Turner 2004
  nearest-neighbor parameters, 37 °C; Lorenz et al. 2011), and every
  hairpin-screen candidate is annotated with the free energy of its
  stem-loop evaluated alone and with the number of its pairs that the MFE
  structure contains. Without ViennaRNA the view says so and nothing is
  computed. Folding is limited to 3,000 nt by default (cubic run time:
  about 2 s at 2,000 nt, 14 s at 4,000 nt on the development machine).
  An MFE structure is a prediction for one molecule in isolation.
- Hairpin screen compared with RNAfold (ViennaRNA 2.8.0, 2026-11-13;
  `tests/test_rna_secondary_structure.py`). Corpus: eight 300-nt windows of
  pUC19 L09137.2 (1-2400) transcribed, and eight seeded random 300-nt
  sequences. Of 74 MFE hairpins with stems of at least 3 bp, 64 (86 %)
  overlap a screen candidate by at least half of the candidate's pairs.
  Of 3,307 screen candidates, 448 (14 %) are supported by the MFE
  structure and 1,164 (35 %) have a negative free energy on their own
  (median +1.2 kcal/mol). The screen is therefore sensitive but not
  specific: it finds most hairpins the energy model predicts, and most of
  its candidates are not thermodynamically favorable. Read its count as a
  list of complementary regions to inspect, and use the MFE view to judge
  them.
- RNA codon view (P1-9): the three-frame preview uses the genetic code of
  the selected ORF, taken from the ORF itself; without a selected ORF it
  uses table 1. The +1 frame therefore agrees with the ORF's own
  translation.
- Protein letters (D14-F6): every position is kept. B, Z, J, X and `?`
  are ambiguous; U (selenocysteine) and O (pyrrolysine) are defined
  residues with masses (Biopython `IUPACData.protein_weights` minus
  water); one terminal `*` is a stop. Position-dependent scales skip
  windows containing any non-standard residue. Molecular weight is a range
  for B/Z/J and undetermined for X and `?`. Hydropathy, charge and pI have
  no values for U and O.

## Restriction and cloning (`analyses/restriction.py`, `analyses/cloning.py`)

- Genome-length input (2026-11-20). Recognition sites are found with a
  regular expression whose classes are exactly the symbols that
  `bases_match` accepts at each position (IUPAC overlap, both cases), and
  each fragment's boundary events are looked up by coordinate instead of
  scanning every cut. The digest of the 4.6 Mb *E. coli* genome with all
  22 enzymes took more than 15 minutes and now takes about 25 s, with the
  same 119,067 cuts and 93,240 fragments (tests/test_restriction_fragment_index.py
  compares with the former loops).

- Sites are CONFIRMED (exact bases) or POSSIBLE (match only through IUPAC
  ambiguity). Digests use CONFIRMED sites by default
  (`include_possible=False`).
- Restriction and cloning use one matcher
  (`restriction.find_recognition_site_matches`). Only CONFIRMED sites define
  cut positions and cloning ends. An enzyme with a POSSIBLE site in a
  molecule is treated as neither a confirmed unique cutter nor a confirmed
  non-cutter there (the number of real sites is undetermined), so it cannot
  define a cloning end in that molecule.
- Cloning takes the topology of vector and insert (`vector_topology`,
  `insert_topology`; the pipeline and menus use the loaded record's).
  On a circular molecule the segment between the two selected sites, in
  coordinate order, is taken as the region replaced (vector) or excised
  (insert); the result states this assumption.
- Circular topology finds sites spanning the origin, in the digest and in
  every site-based result (map, per-enzyme results, unique and non-cutters,
  enzyme pairs). Positions on a circular sequence are reported modulo its
  length; a cut exactly at the origin is position 0 (1-based 1).
- Coordinates in site and cut records: `site_position`, `top_cut` and
  `bottom_cut` are 1-based (for a cut, the first base after it); the
  `*_0based` keys hold the 0-based site start and the cut boundary (the
  number of bases before the cut). `cut_positions` and fragment boundaries
  are cut boundaries. Until 2026-11-11 digest events used the unsuffixed
  names for 0-based values while maps used them for 1-based values; both now
  follow the map (golden master unchanged, as it stores map records and cut
  boundaries).
- Type IIS enzymes (BsaI, BsmBI, BbsI, SapI; `TYPE_IIS_ENZYMES`) cut outside
  their asymmetric site. The digest searches the site and its reverse
  complement; for a forward site at p the cuts are p + cut_top and
  p + cut_bottom, for a reverse site they are mirrored to the other side.
  The overhang is the top-strand sequence between the cuts, so it depends on
  the molecule; for that reason Type IIS enzymes are not part of the cloning
  compatibility model, which assigns each enzyme one fixed overhang, and
  Golden Gate assembly planning is not implemented. On a linear molecule a
  site whose cuts would fall beyond an end does not cut.
- End compatibility requires the same overhang sequence *and* polarity
  (5′ vs 3′); blunt ends are compatible with blunt ends.
- Methylation sensitivity is shown as a note (ClaI, XbaI, DpnI, HpaII);
  blocking by methylation and star activity are not modeled.
- Validation: known-answer tests (ClaI cut positions and overhang; overhang
  polarity of EcoRI/BamHI/HindIII vs. PstI-type 3′ ends; origin-spanning
  EcoRI site). Compared with Biopython 1.88 `Bio.Restriction` (REBASE-
  derived data) on pUC19, NCBI L09137.2: enzyme definitions 22/22, digest
  cut positions and fragments 132/132, circular restriction map 132/132,
  end-compatibility matrix 484/484 (`docs/PHASE6_INITIAL_AUDIT.md` §3).
  Type IIS (2026-11-11, `tests/test_external_reference.py`): definitions
  4/4 and 32 digests of a 3,000 bp sequence with sites in both orientations
  and at both ends (linear and circular, four origin rotations), 140 cut
  positions, 0 differences. Not compared against NEBcutter (a web
  application without a programmatic interface).
  Primary source (2026-11-13): all 26 definitions (22 palindromic, 4 Type
  IIS) were compared with REBASE version 611 (`emboss_e.611`, "REBASE enzyme
  patterns for EMBOSS", dated Oct 29 2026, from rebase.neb.com): recognition
  sequence, top- and bottom-strand cut positions and blunt ends identical
  for every enzyme, 0 differences. The REBASE file is copyrighted and is not
  stored in the repository (`docs/TOOL_AND_DATA_LEDGER.md`).

## Primer design (`analyses/primer.py`)

Thermodynamic model (default):

- Nearest-neighbor ΔH/ΔS: SantaLucia (1998) unified parameters with
  terminal AT/GC initiation.
- Salt: ΔS correction 0.368·(N−1)·ln[Na⁺eq] (SantaLucia 1998).
- Divalent cations: [Na⁺eq] = [Na⁺] + 120·√([Mg²⁺] − [dNTP]) in mM
  (von Ahsen et al. 2001).
- Tm = ΔH / (ΔS + R·ln(C/4)) for non-self-complementary oligos
  (C/1 and −1.4 e.u. symmetry term for self-complementary ones).
- Conditions: 50 mM Na⁺, 1.5 mM Mg²⁺, 0.2 mM dNTP, 250 nM primer.

Alternatives: `nn_parameter_set` = `santalucia_2004` or `synapse_legacy`;
`salt_model` = `na_only` or `synapse_legacy_4x` (the previous rule
[Na⁺] + 4·([Mg²⁺] − [dNTP])).

Design defaults: primer 18–25 nt (optimum 20), GC 40–60%, Tm 57–63 °C
(optimum 60), ΔTm ≤ 2 °C, amplicon 80–1000 bp, homopolymer ≤ 4.

Coordinates: the menu takes the target region as 1-based inclusive
positions and prints primer and target positions the same way. The
design functions, `core.api` and exported results keep 0-based half-open
`start`/`end` (`sequence[start:end]` is the primer, reverse-complemented
for the reverse primer).

Validation:

- Known-answer test: the worked example in the Primer3 manual
  (CGTGACGTGACGGACT, 50 mM Na⁺, 50 nM) – ΔH and ΔS exact, Tm 50.550 °C vs.
  50.554 °C (the manual uses R = 1.987).
- Implementation cross-check against an independent implementation of the
  published equations (6 primers × 4 buffer conditions, agreement < 1e‑6 °C).
- External reference comparison (2026-11-02): primer3-py 2.4.0, which
  wraps the Primer3 C library and shares no code with Synapse, with
  `tm_method="santalucia"` and `salt_corrections_method="santalucia"`.
  81 primers (the manual example and 18-25-nt windows of a fixed test
  sequence) x 36 conditions (Na⁺ 50 and 100 mM; Mg²⁺ 0, 1.5 and 3 mM;
  dNTP 0, 0.2 and 0.8 mM; oligo 50 and 250 nM): 2,916 comparisons,
  max |ΔTm| 0.0032 °C, mean 0.0024 °C. The systematic offset comes from
  the gas constant (1.98720 vs 1.987). A reduced grid runs in the suite
  (`Primer3ReferenceComparison`, skipped without the `reference` extra).
- Hairpin and dimer screens are heuristics: the length of the longest
  perfectly complementary stem (≥ 4 / 7 / 10 bp: MODERATE / HIGH / VERY
  HIGH) and the 3′ complementarity, not free energies. Compared on
  2026-11-11 with primer3-py 2.4.0 (`calc_hairpin`, `calc_homodimer`,
  `calc_heterodimer`, same buffer) on 250 primers and 100 pairs
  (`tests/test_primer_structure_reference.py`): the stem length orders
  Primer3's ΔG for hairpins (Spearman ρ −0.78; median ΔG 0.00 / −1.77 /
  −4.82 kcal/mol for LOW / MODERATE / HIGH) and self-dimers (ρ −0.74), and
  less well for heterodimers (ρ −0.51). The classes overlap: a MODERATE
  self-dimer can reach −15.6 kcal/mol, and VERY HIGH (driven by 3′
  complementarity) is not more stable than HIGH in the median. A severity
  is therefore a screening flag; Primer3's ΔG is the better measure of
  structure stability.
- Predicted Tm is not an annealing temperature, and agreement with Primer3
  shows that the equations are implemented as published, not that the model
  predicts experiments.

Primers around a restriction site (Master Prompt 10.2, 2026-11-12):
`design_primers_for_restriction_site` takes one CONFIRMED site of an enzyme
(0-based start of the recognition sequence on a linear template). The
protected interval spans the recognition sequence and both strand cuts
(for a Type IIS enzyme the cuts lie outside the site). Forward primers are
searched in the `flank` bases (default 300) upstream of it, reverse primers
in the `flank` bases downstream, with the same candidate screen, ranking and
amplicon limits as the ordinary design. Every amplicon therefore contains
the site; each pair is reported with the predicted digest of its amplicon
by the same enzyme (fragment lengths from `perform_digest`, the number of
sites in the amplicon). This supports a diagnostic digest of the PCR
product, for example to tell an intact site from a mutated one. The digest
is a sequence prediction: methylation, star activity and incomplete
digestion are not modeled, and very short fragments may not be resolvable
on a gel. A site that matches only through an ambiguity code is not
offered. The menu entry is Primer design → 2.

Candidate screening score (professional workflow): 2 × thermodynamic score
+ candidate score − structural penalty − 2 × |Tm − optimum| − |GC − optimum|.
The structural penalty is 0 up to a 3-bp hairpin stem and a 4-bp
self-dimer stem and rises linearly to 30 points each at 8 bp and 9 bp. It
is a heuristic weight without a published basis. Until 2026-11-12 it was
read from fields the thermodynamic profile does not have and was therefore
always zero (D20); the candidate score's own structure term (up to 20
points) was the only structural influence on the candidate pool. The
correction changes which candidates reach the pair ranking for some
templates (for a 900-bp test template the third-ranked pair changes); the
golden-master scenario is unchanged. `tests/test_primer_corrections.py`.

Tm model names: `nearest_neighbor`, `nearest-neighbor`, `nn`, `santalucia`
and `santa_lucia` select the nearest-neighbor model everywhere. The
hyphenated name passed the configuration check but raised "Unknown Tm
method" in candidate generation before 2026-11-12 (D21).

Candidate search (P2-6, 2026-11-12): every window of 18–25 nt is a
candidate, about 160,000 for a 10 kb template. The professional workflow
orders them by Tm tier (inside the Tm range, within 2 °C of it, outside),
then by the screening score, and keeps the best `max_pair_candidates` (80)
per orientation. The tier needs only the Tm, so it is computed for every
window first. The full measurement (hairpin, self-dimer, scores) then runs
tier by tier, in descending order of an upper bound of the screening score
(the same primer without any stem and without structural penalty), and
stops once the kept places hold candidates whose true score is strictly
higher than the bound of every window not yet measured. The kept candidates
pass through the same stable sorts in the same search order, so the result
is identical to measuring every window. The dimer stem is the longest
common substring of one primer and the reverse complement of the other,
with the position of the first maximal run in the original diagonal scan.
Evidence: `tests/test_primer_screen_equivalence.py` (the replaced
algorithms as reference functions, the screen against full measurement,
the bound never below the true score); during development, 60 complete
designs (150–900 bp, all Tm models, narrow Tm windows, small candidate
limits, both orientations) were compared with the previous module and were
identical. 10 kb design: 71 s → 10 s CPU time on the same machine under the
same background load (3 kb: 18.8 s → 1.4 s); `SYNAPSE_BENCHMARK=1` runs the
10 kb timing test (8.3 s CPU time at the last run). The machine was heavily
loaded by other programs during these measurements; the absolute times are
therefore upper estimates.

## Mutation analysis (`analyses/mutation.py`)

- Global alignment (Needleman–Wunsch; match 2, mismatch −1, gap −2); pure
  length changes use the common prefix/suffix representation.
- Coding consequences assume that position 1 is the first base of codon 1.
  A CDS can be taken from the selected ORF; plausibility warnings are given
  when that assumption looks wrong. Start-loss is reported only for codon 1.
- Notation follows the HGVS recommendations (den Dunnen et al. 2016).
  DNA changes (since 2026-11-13, `mutation_hgvs_c`, `hgvs_c_allele`, shown
  in the mutation report): `c.7C>T`, `c.16del`, `c.10_12del`,
  `c.10_11insTT` (both flanking positions), `c.6dup` / `c.12_13dup`, and
  `c.11_12delinsCCC`; deletions and insertions are moved to their most 3′
  position in a repeat (3′ rule), and changes that touch are one
  deletion-insertion in the allele description `c.[7C>T;20_21delinsCC]`.
  Previously the report used Synapse's own notation (`11insTT` for an
  insertion before base 11, `18delA`, `20_21GT>CC`), which is not HGVS.
  Checked against Mutalyzer 3 (`description_extract`, Mutalyzer
  3.2.0.dev0, API 2.2, 2026-11-13) on 11 synthetic sequence pairs
  (substitution, deletions in and outside repeats, five duplications,
  adjacent substitutions, unequal replacement): 11 of 11 identical;
  Mutalyzer writes the duplicated pair TT as the repeat `9_10T[4]`, which
  describes the same sequence as Synapse's `9_10dup`
  (`tests/test_hgvs_mutalyzer_reference.py`). The protein forms below were
  parsed by Mutalyzer's `description_to_model` without error and flagged as
  predicted. Not checked: descriptions against real RefSeq transcripts
  (Synapse numbers the supplied sequence). `c.` positions count bases of the supplied sequence and
  equal HGVS c. numbering only if that sequence is the CDS. Protein changes
  are predicted from the DNA and therefore written in parentheses, with
  one-letter codes: `p.(R12C)` missense, `p.(R12=)` synonymous, `p.(W24*)`
  nonsense, `p.(M1?)` for a changed initiator codon (effect on initiation
  unknown), `p.(*110Qext*?)` for a lost stop whose new stop is not
  determined. The mutation report shows the notation next to the effect,
  and the variant bridge stores it as `protein_change` (2026-11-11).
- Alleles with several changes (2026-11-20). The 3′ rule is applied to each
  change without moving it past the next change of the same allele: the
  shift stops one unchanged base before the next change
  (`mutation_hgvs_c(..., shift_limit=...)`). Before, each change was
  shifted as if it were alone, and for PTEN NM_000314.8 c.528_534delinsA
  the first of three called deletions moved through a TATTATTAT repeat
  onto the others (`c.[532_534del;531_532del;534del]`, which describes no
  sequence; tests/test_hgvs_allele_shift.py).
- Benchmark on curated variants (2026-11-20,
  `tests/test_hgvs_clinvar_benchmark.py`, fixture from
  `scripts/benchmarks/clinvar_hgvs.py`): 1,500 ClinVar variant names on six
  RefSeq transcripts (HBB, KRAS, VHL, TP53, PTEN, MECP2; 250 each, exonic
  coding changes). For each, the observed CDS is rebuilt from ClinVar's c.
  name and compared with the reference as a user would. c.: 1,489
  identical; 11 deletion-insertions are split by the alignment (linear gap
  costs) into several changes, written as an equivalent allele such as
  `c.[217_218del;220_221del]` for ClinVar's `c.217_221delinsT` (every
  description rebuilds the observed sequence). p.: all 1,186 codon
  substitutions agree; ClinVar's `p.Met1Arg` and `p.Ter214Leu` are the
  HGVS forms `p.(M1?)` and `p.(*214Lext*?)` that Synapse writes. Not
  covered: intronic and UTR positions, and frameshift protein notation
  (Synapse writes none).
- The alignment keeps two score rows and a one-byte traceback per cell (P2-6,
  2026-11-11): about 1 byte per cell (4 MB at 2,000 nt, 100 MB at 10,000 nt)
  instead of ~46 for the earlier matrices of Python objects, with an
  unchanged recurrence and tie-breaking (49 alignments byte-identical before
  and after). Above 1,000,000 cells an exact banded alignment is tried first:
  half-width w ≥ 32 around the diagonal, doubled until the banded score is
  strictly above the best score any alignment leaving the band could reach
  (it needs at least 2w + 2 − |n − m| gap columns G, so it scores at most
  2·(n + m − G)/2 − 2·G). Then every optimal path lies in the band and the
  traceback makes the same choices as the full matrix; otherwise the full
  matrix is used. 150 random pairs (similar, with indels and N, and
  unrelated) give identical alignments with and without the band. Similar
  sequences of 10,000 nt align in about 0.2 s (audit target: under 10 s);
  unrelated long sequences still take O(n·m) time (about 23 s at 10,000 nt).
  Comparisons above 2,000 nt carry a note.

## Variant analysis (`analyses/variant_analysis.py`)

- VCF 4.x text or gzip/BGZF. Multi-allelic records are split; INFO/FORMAT
  values follow the header `Number=` (A, R, G; VCF 4.3 reserved keys as
  fallback). Number=G uses the VCF genotype order F(j,k) = k(k+1)/2 + j.
  Other ALT alleles in GT become 0, as in `bcftools norm -m-`.
- Normalization: trimming and left-shifting through repeats (Tan et al.
  2015) when the contig sequence is supplied; REF alleles are checked
  against it (`REF_MISMATCH`).
- Contig names: CHROM is matched to the reference names exactly by default
  (`contig_matching="exact"`). `contig_matching="chr_prefix"` also pairs
  `1` with `chr1`; use it only when both describe the same assembly.
  Mitochondrial names are never paired (hg19 chrM, 16,571 bp, is not the
  rCRS MT of GRCh37/GRCh38, 16,569 bp), case variants are not folded, and
  CHROM is never renamed. A variant whose contig has no reference is only
  trimmed and is flagged `REFERENCE_CONTIG_NOT_FOUND`; an aliased one is
  flagged `CONTIG_NAME_ALIASED`. Contig lengths are not compared, and
  RefSeq/GenBank accession names are not translated.
- FILTER `.` counts as "not filtered", not as failed.
- Validation: known-answer tests; the left-alignment algorithm was checked
  by hand against Tan et al. (2015) on constructed repeat cases
  (`docs/PHASE6_INITIAL_AUDIT.md` §3.7).
- Comparison with `bcftools norm` (2026-11-13,
  `tests/test_bcftools_norm_reference.py`): the input, reference and
  expected-output files of the bcftools 1.25 test suite
  (`tests/fixtures/bcftools_norm/SOURCE.md`). bcftools itself was not run
  (no native Windows build); its published outputs are the reference.
  Split-then-normalize (`-m-`, the like-for-like case, since Synapse always
  splits): 29 of 29 alleles identical, covering homopolymer and
  dinucleotide repeats, MNP trimming, an insertion at position 1 and a
  200-nt deletion; the telomeric N repeat and already left-aligned records
  identical; the one record `-cx` excludes for a REF mismatch is the one
  Synapse flags `REF_MISMATCH`. The only difference: bcftools keeps the
  reference-only record `20:59 AG>.`, which Synapse does not count as a
  variant. Since 2026-11-13 such records are reported (API warning and
  `data["reference_only_records"]`, a NOTE in the variant menu) instead of
  disappearing silently. Joint normalization of unsplit multi-allelic
  records is not compared because Synapse does not offer it.
- Primers and guides against variants (P2-4, 2026-11-11,
  `core.api.cross_check_variants`): a variant overlaps a binding site when
  any base of its REF allele lies in it. Primer sites are the primer's
  template positions; their 3′ end (5 nt by default: the right end of a
  forward primer, the left end of a reverse primer) is the critical part.
  Guide sites are protospacer plus PAM; the PAM and the 8 seed bases next to
  it are the critical part, taken as the guide bases adjacent to the PAM so
  that strand and PAM side need no separate rule. Overlaps in the critical
  part are HIGH, elsewhere MODERATE. The variants must be mapped to the
  analyzed sequence (1-based positions; `chromosome` selects a contig).
  Menus (T12, 2026-11-12): when the variant dialog normalizes with a VCF
  contig mapped onto the loaded sequence, the pipeline keeps that contig's
  variants with the sequence's SHA-256
  (`PipelineContext.set_mapped_variants`). The primer dialogs (ordinary
  design and design around a restriction site) and the CRISPR guide design
  then show "Variants in binding sites" for the top five designs. A design
  on another sequence, for example a manually entered one, is not checked,
  because its positions are not those of the VCF.

## CRISPR guide design (`analyses/crispr.py`)

- PAM search on both strands (SpCas9 NGG, SpCas9-NG, SaCas9 NNGRRT,
  Cas12a TTTV, …). Restricting to an ORF uses the ORF's genomic region.
- Ranking is a transparent weighted sequence heuristic, not a measured or
  predicted editing efficiency.
- Off-target search covers only sequences supplied to Synapse, not a genome.
- Recognition-site scanning is cached on (sequence, recognition sequence,
  topology), the three values it depends on. This removes the cloning
  planner's repeated rescanning (S18) and changes no result.
- Cut site (D8): SpCas9/SpCas9-NG blunt 3 nt 5' of the PAM (after guide
  position 17; Jinek et al. 2012), SaCas9 blunt 3 nt 5' of the PAM
  (after position 18; modeled as SpCas9, Ran et al. 2015), Cas12a
  staggered after position 18 (PAM strand) and 23 (target strand), 5-nt
  5' overhang (Zetsche et al. 2015). Reported as forward-strand
  positions: the break lies between p and p+1. Geometry only, not
  cleavage efficiency.
- The guide's own site in a supplied local reference is reported as
  "on-target" and not counted as an off-target (D9).
- Guide seed (S23): the seed is the PAM-proximal end of the guide in
  targeting orientation, i.e. the 3′ end for 3′-PAM systems (Cas9) and the
  5′ end for 5′-PAM systems (Cas12a). The PAM-proximal seed concept is
  established for Cas9 (Sternberg et al. 2014, PMID 24476820); the default
  length of 8 nt is the conservative end of the commonly used 8–12 nt range
  and is a Synapse convention, not a value prescribed by that work.
  `pam_proximal_seed()` is the single source of this rule for both the
  stored seed and the local specificity screen.
- Screening thresholds (S4): the GC range (30–70 %), the homopolymer limit
  (4) and the local-mismatch limit (3) are Synapse screening conventions
  consistent with common guide-design practice. They are not published
  cut-offs, they are configurable through `DesignConfig`, and they are
  quality filters rather than efficiency predictions.
- Poly-T warning (S5): a run of ≥ 4 T in a guide is reported as a *possible*
  RNA polymerase III termination signal, which is relevant only when the
  guide is expressed from a U6 or H1 promoter; synthetic or in-vitro
  transcribed guides are unaffected. The threshold is deliberately
  conservative. Verosloff et al. 2021 (PMID 33811918) found four uracils
  sufficient to terminate at Pol III type 2 promoters, whereas type 3
  promoters such as U6 required longer tracts, or shorter tracts combined
  with upstream RNA secondary structure. Synapse therefore screens for the
  motif and does not predict that termination occurs.
- Base-editing windows (S4): protospacer positions, 1-based from the
  PAM-distal end, inclusive. CBE (4, 8) follows the window reported for BE3
  (Komor et al. 2016, PMID 27096365); ABE (4, 8) is a conservative superset
  of the narrower window reported for ABE7.10 (Gaudelli et al. 2017,
  PMID 29160308). The `CBE+`/`ABE+` variants widen the window by one
  position and are Synapse screening conventions. A position inside the
  window is a candidate for editing, not an expected edit.
- Prime editing (S3): PBS and RTT are sequence-level constructions. The RTT
  is the **reference** template spanning the edit site; it does not encode
  the alternative allele and is therefore not a ready-to-use pegRNA RTT.
  The reported `edit_in_rtt` states that the RTT window covers the edit
  position — previously it only compared the RTT length with the requested
  length, which said nothing about the edit (prime editing after Anzalone
  et al. 2019, PMID 31634902). No thermodynamic, structural or efficacy
  model is applied.

## BLAST (`analyses/blast.py`)

- Remote NCBI BLAST (after an explicit privacy confirmation) or local BLAST+.
- Query coverage = union of HSP query intervals / query length (NCBI
  definition); the per-HSP value is reported separately.
- Evidence bands are assigned only to hits with E ≤ 1e‑3
  (`DEFAULT_EVIDENCE_EVALUE_THRESHOLD`, configurable); the threshold is a
  screening convention, not a universal significance level.
- Stored: parameters reported by BLAST, database title/date/version.
- A remote search can be collected later from its request ID (P1-7).
  Only the RID is sent; BLAST output does not contain the query
  sequence, so a resumed run keeps the reported query length and an
  empty sequence rather than an invented one, and is marked as resumed.
- Query type: from `core.alphabets` (declared, or inferred from the
  letters). An undetermined query is not guessed: the menu asks for DNA
  or protein, the programmatic entry points refuse it. RNA is searched as
  DNA with U read as T, recorded in the query's notes. The protein
  alphabet includes J, U and O, which BLAST+ accepts.
- A submitted remote search keeps polling through a connection error, a
  timeout or an HTTP 429/5xx answer (up to 3 in a row, within the maximum
  wait); if it still fails, the error names the RID so the search can be
  collected later (D25, 2026-11-12).
- Remote databases: `core_nt` (NCBI's default nucleotide database since
  2024, listed first since 2026-11-17), `nt`, `refseq_rna`,
  `refseq_genomic`, `nr`, `refseq_protein`, `swissprot`; `core_nt` is also
  in the `update_blastdb.pl` catalog (not recommended for download: very
  large). Live check of `core_nt` (2026-11-17, RID FR8EK6FN014, BLASTN
  2.17.0+): the same public query as below (pUC19 L09137.2 bases 401-700);
  NCBI reported the database as `core_nt`, 132,977,177 sequences, and
  returned 50 hits, all significant; the top five are plasmid vectors
  (PV256254 pKFT, LC257598 pK19mob, AY712950 pFTC1 and others) at 100 %
  identity and 100 % query coverage, E = 1.6e-149, as against `nt`.
- Tested: parsing and scoring with synthetic XML; local blastp against
  small protein databases built with `makeblastdb` when BLAST+ is
  installed; status polling with simulated network failures. Live remote
  search (2026-11-13, approval policy of 2026-11-12): blastn of pUC19
  L09137.2 bases 401-700 (public) against `nt`; top hits plasmid vectors
  (pK19mob LC257598, pUChTNFR75f LT727529 and others) at 100 % identity,
  100 % query coverage (300/300), E = 1.6e-149. A first attempt on
  2026-11-12 lost the search to a DNS error during polling, which is how
  D25 was found. Not tested: large local databases.

## Literature (`analyses/literature.py`)

- PubMed, Europe PMC, OpenAlex, Crossref; each source may fail independently.
- Author names of merged records are de-duplicated conservatively. Since
  2026-11-20 a name ending in one to three capital initials (Europe PMC's
  "Smith A") is also read as family name plus initials, so it matches
  PubMed's "Ann Smith"; before, such a record listed its authors twice
  (tests/test_literature_authors.py). Distinct people with the same family
  name and different initials stay distinct.
- Requests are throttled per host (NCBI 3/s, 10/s with an API key) and
  retried on HTTP 429/5xx (max. 3 attempts, `Retry-After` honored).
- Relevance scores measure text matching only, not evidence quality.
- `max_results` is a limit per provider; the merged list holds up to that
  many records per provider before deduplication.
- Publication dates are kept as each provider reports them (PubMed
  `YYYY Mon DD`, ISO dates elsewhere) and may be different date types
  (journal issue date vs. electronic publication). The date filter reads
  all of these forms; partial dates are treated as intervals.
- Live check (2026-11-12, approval policy of the same day): `core.api.literature_search`
  with the neutral query "CRISPR base editing", `max_results=10`, default
  sources (PubMed, Europe PMC, OpenAlex): 29 unique records, no provider
  error, every record with a title, no duplicate DOI. Two records were
  compared with the PubMed record (PMID 30587106, 33449100): title and
  DOI identical; for PMID 30587106 Synapse reported 2018-12-01 (enriched
  date) where PubMed gives 2018-12-27, an example of the date-type
  difference above.

## Reproducibility

- Every stored result is an `AnalysisResult` (parameters, input SHA-256,
  warnings, limitations, timestamp, Synapse and Python version).
- Menu `[R]` exports all stored results (JSON complete, Markdown summary).
  The report header names the Synapse and Python versions, the platform,
  the input sequence (SHA-256, type and the evidence for it) and its
  source file (path, format, SHA-256, record index); every entry adds its
  module, time, parameters, warnings, limitations and the SHA-256 of its
  data. Since Phase 7 (2026-11-17) the RNA and protein entries also state
  the genetic code they used (`genetic_code_table`), the RNA input mode and
  the protein reading frame, read from the results themselves
  (`tests/test_report_traceability.py`).
- External tools and data name their version where they report one: the
  BLAST run records the program, BLAST+ or NCBI version, database and its
  statistics, parameters, RID and times; the restriction results the enzyme
  database version; the optional MFE view the ViennaRNA version and energy
  model. The live validations are listed with dates in
  `docs/TOOL_AND_DATA_LEDGER.md`.
- `core/api.py` offers the same analyses without interactive input.

## References

- Cornish-Bowden A (1985) Nomenclature for incompletely specified bases in
  nucleic acid sequences: recommendations 1984. Nucleic Acids Res
  13:3021–3030. PMID 2582368.
- IUPAC-IUB Joint Commission on Biochemical Nomenclature (1984)
  Nomenclature and symbolism for amino acids and peptides. Eur J Biochem
  138:9–37. PMID 6692818.
- Jinek M et al. (2012) A programmable dual-RNA-guided DNA endonuclease
  in adaptive bacterial immunity. Science 337:816–821. PMID 22745249.
- Ran FA et al. (2015) In vivo genome editing using Staphylococcus aureus
  Cas9. Nature 520:186–191. PMID 25830891.
- Zetsche B et al. (2015) Cpf1 is a single RNA-guided endonuclease of a
  class 2 CRISPR-Cas system. Cell 163:759–771. PMID 26422227.
- Nishimasu H et al. (2018) Engineered CRISPR-Cas9 nuclease with expanded
  targeting space. Science 361:1259–1262. PMID 30166441.
- Sternberg SH et al. (2014) DNA interrogation by the CRISPR RNA-guided
  endonuclease Cas9. Nature 507:62–67. PMID 24476820.
- Komor AC et al. (2016) Programmable editing of a target base in genomic
  DNA without double-stranded DNA cleavage. Nature 533:420–424.
  PMID 27096365.
- Gaudelli NM et al. (2017) Programmable base editing of A•T to G•C in
  genomic DNA without DNA cleavage. Nature 551:464–471. PMID 29160308.
- Anzalone AV et al. (2019) Search-and-replace genome editing without
  double-strand breaks or donor DNA. Nature 576:149–157. PMID 31634902.
- Verosloff MS et al. (2021) RNA sequence and structure determinants of
  Pol III transcriptional termination in human cells. J Mol Biol
  433:166978. PMID 33811918.
- SantaLucia J Jr (1998) A unified view of polymer, dumbbell, and
  oligonucleotide DNA nearest-neighbor thermodynamics. PNAS 95:1460–1465.
- SantaLucia J Jr, Hicks D (2004) The thermodynamics of DNA structural
  motifs. Annu Rev Biophys Biomol Struct 33:415–440.
- von Ahsen N, Wittwer CT, Schütz E (2001) Oligonucleotide melting
  temperatures under PCR conditions. Clin Chem 47:1956–1961.
- Tan A, Abecasis GR, Kang HM (2015) Unified representation of genetic
  variants. Bioinformatics 31:2202–2204.
- The Variant Call Format Specification, VCFv4.3 (samtools/hts-specs).
- den Dunnen JT et al. (2016) HGVS recommendations for the description of
  sequence variants: 2016 update. Hum Mutat 37:564–569.
- Needleman SB, Wunsch CD (1970) A general method applicable to the search
  for similarities in the amino acid sequence of two proteins. J Mol Biol
  48:443–453.
- Camacho C et al. (2009) BLAST+: architecture and applications. BMC
  Bioinformatics 10:421.
- NCBI: The Genetic Codes; ORFfinder documentation; Primer3 manual
  (`PRIMER_TM_FORMULA`, `PRIMER_SALT_CORRECTIONS`).
- Gardiner-Garden M, Frommer M (1987) CpG islands in vertebrate genomes.
  J Mol Biol 196:261–282. (Bibliographic details not verified at the
  source in Phase 6.)
- Guruprasad K, Reddy BVB, Pandit MW (1990) Correlation between stability
  of a protein and its dipeptide composition: a novel approach for
  predicting in vivo stability of a protein from its primary sequence.
  Protein Eng 4:155–161. (Journal, volume and pages as cited in
  Biopython's `ProtParamData`; not verified at the source in Phase 6.)
- Cock PJA et al. (2009) Biopython: freely available Python tools for
  computational molecular biology and bioinformatics. Bioinformatics
  25:1422–1423. (Reference implementation in the tests, version 1.88.
  Bibliographic details not verified at the source in Phase 6.)
- Untergasser A et al. (2012) Primer3 - new capabilities and interfaces.
  Nucleic Acids Res 40:e115. (primer3-py 2.4.0 wraps Primer3 in the tests.
  Bibliographic details not verified at the source in Phase 6.)
