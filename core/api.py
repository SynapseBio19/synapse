"""Non-interactive entry points for the Synapse analyses.

Every function here takes explicit parameters, never calls ``input()`` or
``print()`` for its result, and returns an :class:`AnalysisResult` that
records the parameters, the input hash, warnings and limitations. This is
the layer a future graphical or web interface (or a script) should call;
the terminal menus in ``main.py`` remain unchanged.

The functions are thin wrappers: the scientific work is done by the
existing modules in ``analyses/``. Parameter defaults are those of the
underlying modules, so results are identical to the menus' results for the
same settings.

Sequence types (audit D14): every entry point states which types it
accepts and checks its input with ``core.alphabets``. A sequence whose type
cannot be told from its letters needs ``sequence_type=``; a wrong type
raises ``core.alphabets.SequenceTypeError`` (a ``ValueError``). Nucleotide
analyses accept RNA and analyze it in the DNA alphabet (U read as T),
recording that as a warning. Restriction digests and CRISPR guide design
accept DNA only; ``analyze_protein`` takes protein sequences.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Sequence

from core.alphabets import DNA, PROTEIN, RNA, normalize_sequence, require_sequence_type
from core.models import AnalysisResult, SequenceRecord, sha256_text

_NUCLEOTIDE = (DNA, RNA)
_RNA_AS_DNA = "RNA input was analyzed in the DNA alphabet (U read as T)."


def _result(module: str, data: Any, sequence: str, description: str, *,
            parameters: Optional[Dict[str, Any]] = None,
            warnings: Optional[List[str]] = None,
            limitations: Optional[List[str]] = None) -> AnalysisResult:
    return AnalysisResult(
        module=module,
        data=data,
        parameters=dict(parameters or {}),
        input_sequence_sha256=sha256_text(sequence) if sequence else None,
        input_description=description,
        warnings=list(warnings or []),
        limitations=list(limitations or []),
    )


def _enzyme_database_version() -> str:
    from data.restriction_enzymes import ENZYME_DATABASE_VERSION
    return ENZYME_DATABASE_VERSION


def _sequence_of(record_or_sequence: Any, *, accepted: Sequence[str] = _NUCLEOTIDE,
                 sequence_type: Optional[str] = None,
                 context: str = "This analysis") -> tuple[str, str, str, List[str]]:
    """Return (sequence, description, topology, warnings) after the type check.

    A record's own declared type is used unless *sequence_type* is given.
    RNA accepted by a nucleotide analysis is converted to the DNA alphabet,
    with a warning.
    """
    if isinstance(record_or_sequence, SequenceRecord):
        raw, description, topology = (record_or_sequence.sequence, record_or_sequence.identifier,
                                      record_or_sequence.topology)
        declared = sequence_type or record_or_sequence.declared_type
    else:
        raw, description, topology = str(record_or_sequence), "sequence", "linear"
        declared = sequence_type
    result = require_sequence_type(raw, accepted, declared=declared, context=context)
    sequence = normalize_sequence(raw)
    warnings: List[str] = []
    if result.sequence_type == RNA and DNA in accepted:
        sequence = sequence.replace("U", "T")
        warnings.append(_RNA_AS_DNA)
    return sequence, description, topology, warnings


# ----------------------------------------------------------------------
# Input
# ----------------------------------------------------------------------
def load_records(path: str) -> List[SequenceRecord]:
    """Load FASTA or GenBank records with provenance."""
    from fileio.loader import load_sequences

    return [SequenceRecord.from_legacy_dict(record, index)
            for index, record in enumerate(load_sequences(path), start=1)]


# ----------------------------------------------------------------------
# Analyses
# ----------------------------------------------------------------------
def sequence_overview(record_or_sequence: Any, *, profile_window: int = 100,
                      profile_step: int = 1, sequence_type: Optional[str] = None) -> AnalysisResult:
    from analyses.sequence import analyze_sequence

    sequence, description, _, warnings = _sequence_of(
        record_or_sequence, sequence_type=sequence_type, context="The sequence overview")
    data = analyze_sequence(sequence, profile_window=profile_window, profile_step=profile_step)
    return _result("sequence", data, sequence, description,
                   parameters={"profile_window": profile_window, "profile_step": profile_step},
                   warnings=warnings)


def find_motif(record_or_sequence: Any, pattern: str, *, both_strands: bool = True,
               max_hits: int = 10_000, sequence_type: Optional[str] = None) -> AnalysisResult:
    """IUPAC motif search (nucleotides; RNA is read in the DNA alphabet).

    Matching follows the restriction module (overlapping IUPAC base sets, so
    an N in the sequence matches every pattern symbol). On a circular record
    hits across the origin are found; their ``end_0based_inclusive`` is the
    wrapped position (less than the start). See docs/METHODS.md.
    """
    from analyses.sequence import find_motif_sites, normalize_motif_pattern

    sequence, description, topology, warnings = _sequence_of(
        record_or_sequence, sequence_type=sequence_type, context="The motif search")
    pattern = normalize_motif_pattern(pattern)
    data = find_motif_sites(sequence, pattern, circular=(topology == "circular"),
                            both_strands=both_strands, max_hits=max_hits)
    return _result("motif", data, sequence, description,
                   parameters={"pattern": pattern, "both_strands": both_strands,
                               "max_hits": max_hits, "topology": topology},
                   warnings=warnings,
                   limitations=["An N in the sequence matches every pattern symbol, "
                                "so hits inside runs of N are reported."])


def find_orfs(record_or_sequence: Any, *, min_length: Optional[int] = None,
              start_codon_policy: Optional[str] = None, nested: Optional[bool] = None,
              ranking: Optional[str] = None, include_partial: bool = True,
              genetic_code: int = 1, top_n: int = 5,
              sequence_type: Optional[str] = None) -> AnalysisResult:
    """ORF search; ``None`` means the module default (see docs/METHODS.md)."""
    from analyses import orf as O

    sequence, description, topology, warnings = _sequence_of(
        record_or_sequence, sequence_type=sequence_type, context="ORF search")
    data = O.analyze_orfs_enhanced(
        sequence,
        include_partial=include_partial,
        min_length=O.DEFAULT_MIN_ORF_LENGTH if min_length is None else min_length,
        top_n=top_n,
        start_codon_policy=start_codon_policy,
        nested=O.DEFAULT_REPORT_NESTED if nested is None else nested,
        ranking=ranking or O.DEFAULT_RANKING,
        genetic_code=genetic_code,
        topology=topology,
    )
    limitations = ["ORFs are sequence features, not evidence of protein-coding genes."]
    if topology == "circular":
        limitations.append("Circular sequence: ORFs across the origin are included "
                           "(wraps_origin, stop_on_circle); partial ORFs are not reported.")
    return _result("orf", data, sequence, description,
                   parameters=data.get("parameters", {}), warnings=warnings,
                   limitations=limitations)


def analyze_rna(record_or_sequence: Any, *, profile_window: int = 100,
                profile_step: int = 1, sequence_type: Optional[str] = None,
                genetic_code: int = 1) -> AnalysisResult:
    """RNA analysis of a DNA template or an RNA sequence.

    ``genetic_code`` selects the NCBI table for the three-frame codon view
    (audit P1-9); pass the selected ORF's table to keep the preview
    consistent with that ORF's own translation.
    """
    from analyses.rna import analyze_rna as _analyze_rna

    sequence, description, _, warnings = _sequence_of(
        record_or_sequence, sequence_type=sequence_type, context="RNA analysis")
    data = _analyze_rna(sequence, profile_window=profile_window, profile_step=profile_step,
                        genetic_code=genetic_code)
    return _result("rna", data, sequence, description,
                   parameters={"profile_window": profile_window, "profile_step": profile_step,
                               "genetic_code": genetic_code},
                   warnings=warnings)


def rna_secondary_structure(record_or_sequence: Any, *, temperature: float = 37.0,
                            max_length: Optional[int] = None, include_hairpin_screen: bool = True,
                            sequence_type: Optional[str] = None) -> AnalysisResult:
    """MFE secondary structure with ViennaRNA when it is installed (optional, P2-5).

    The data say ``available: False`` with the reason when ViennaRNA cannot
    be loaded or the sequence exceeds ``max_length`` (``None`` means the
    module default, ``analyses.rna_structure.DEFAULT_MAX_LENGTH``). With
    ``include_hairpin_screen`` the RNA module's hairpin candidates are
    annotated with their isolated free energy and MFE support.
    """
    from analyses.rna import find_rna_hairpins
    from analyses import rna_structure

    sequence, description, _, warnings = _sequence_of(
        record_or_sequence, sequence_type=sequence_type, context="RNA secondary structure")
    rna = sequence.replace("T", "U")
    # The structure is computed in the RNA alphabet, so the DNA-alphabet note does not apply.
    warnings = [warning for warning in warnings if warning != _RNA_AS_DNA]
    limit = rna_structure.DEFAULT_MAX_LENGTH if max_length is None else max_length
    candidates = find_rna_hairpins(rna) if include_hairpin_screen and len(rna) <= limit else None
    data = rna_structure.predict_secondary_structure(rna, temperature=temperature, max_length=limit,
                                                     hairpin_candidates=candidates)
    return _result("rna_structure", data, sequence, description,
                   parameters={"temperature_c": temperature, "max_length": limit,
                               "include_hairpin_screen": include_hairpin_screen,
                               "tool": "ViennaRNA", "tool_version": data.get("version"),
                               "energy_model": rna_structure.ENERGY_MODEL},
                   warnings=list(warnings) + list(data.get("warnings", [])),
                   limitations=list(data.get("limitations", [])))


def analyze_protein_from_cds(cds: Any, *, initiator_start: bool = True,
                             genetic_code: Optional[int] = None,
                             description: str = "CDS",
                             sequence_type: Optional[str] = None) -> AnalysisResult:
    """Translate a coding sequence (frame +1) and analyze the protein.

    ``cds`` is a DNA or RNA string or an ORF dict from ``find_orfs``. An
    ORF is translated with its own genetic code; an explicit, different
    ``genetic_code`` raises ``ValueError``. A string uses ``genetic_code``
    (default 1). A protein sequence is refused; use ``analyze_protein``.
    """
    from analyses.orf import is_initiation_codon, orf_has_start_codon as O_has_start
    from analyses.protein import analyze_complete_protein

    if isinstance(cds, dict):
        orf_code = int(cds.get("genetic_code") or 1)
        if genetic_code is not None and int(genetic_code) != orf_code:
            raise ValueError(f"The ORF was found with NCBI table {orf_code}; "
                             f"translating it with table {genetic_code} would be inconsistent.")
        genetic_code = orf_code
        if not O_has_start(cds):
            initiator_start = False
        cds = cds["sequence"]
    genetic_code = 1 if genetic_code is None else int(genetic_code)

    sequence, _, _, warnings = _sequence_of(cds, sequence_type=sequence_type,
                                            context="Translation")
    data = analyze_complete_protein("", rna=sequence.replace("T", "U"),
                                    initiator_start=initiator_start, genetic_code=genetic_code)
    if initiator_start and len(sequence) >= 3 and not is_initiation_codon(sequence[:3], genetic_code):
        warnings.append(f"First codon {sequence[:3]} is not an initiation codon of NCBI table "
                        f"{genetic_code}; it was translated as an internal codon, not as Met.")
    return _result("protein", data, sequence, description,
                   parameters={"initiator_start": initiator_start, "genetic_code": genetic_code},
                   warnings=warnings,
                   limitations=["Physicochemical values are sequence-based estimates."])


def analyze_protein(record_or_sequence: Any, *, sequence_type: Optional[str] = None) -> AnalysisResult:
    """Analyze a protein sequence (composition, physicochemical estimates).

    A sequence of letters that are also nucleotide codes (e.g. ``MKVHDANWYSK``)
    needs ``sequence_type="PROTEIN"`` (or a record declared as protein).
    """
    from analyses.protein import analyze_complete_protein

    protein, description, _, warnings = _sequence_of(
        record_or_sequence, accepted=(PROTEIN,), sequence_type=sequence_type,
        context="Protein analysis")
    data = analyze_complete_protein(protein)
    return _result("protein", data, protein, description, warnings=warnings,
                   limitations=["Physicochemical values are sequence-based estimates."])


def restriction_digest(record_or_sequence: Any, enzymes: Sequence[str], *,
                       topology: Optional[str] = None,
                       include_possible: bool = False,
                       sequence_type: Optional[str] = None) -> AnalysisResult:
    """Restriction digest of a DNA sequence (restriction enzymes cut DNA; RNA is refused)."""
    from analyses.restriction import perform_digest

    sequence, description, record_topology, warnings = _sequence_of(
        record_or_sequence, accepted=(DNA,), sequence_type=sequence_type,
        context="A restriction digest")
    topology = topology or record_topology
    data = perform_digest(sequence, list(enzymes), topology=topology,
                          include_possible=include_possible)
    return _result("restriction", data, sequence, description,
                   parameters={"enzymes": list(enzymes), "topology": topology,
                               "include_possible": include_possible,
                               "enzyme_database_version": _enzyme_database_version()},
                   warnings=warnings,
                   limitations=["Methylation notes are informational; blocking by methylation and star activity are not modeled."])


def restriction_analysis(record_or_sequence: Any, enzymes: Optional[Sequence[str]] = None, *,
                         topology: Optional[str] = None,
                         sequence_type: Optional[str] = None) -> AnalysisResult:
    """The combined restriction analysis of a DNA sequence (RNA is refused, as for ``restriction_digest``).

    This is the analysis behind the terminal's Restriction Overview, Restriction Map and Complete Restriction
    Report (``analyses.restriction.analyze_restriction``, unchanged). ``enzymes`` are Type II names of the
    database (``None``: all of them, as the terminal's "ALL"); a Type IIS name is refused as unknown, since the
    terminal offers Type IIS enzymes in the digest only. ``result.data`` has the fields ``sequence_length``,
    ``topology``, ``enzymes``, ``enzyme_results`` (per enzyme: recognition sequence, site counts, cut type and
    its ``sites``), ``restriction_map`` (every site of every enzyme, built by ``create_restriction_map`` as the
    terminal builds it: ``site_position`` is 1-based, ``site_position_0based`` 0-based, ``top_cut`` and
    ``bottom_cut`` 1-based, the ``*_0based`` fields count the bases before the cut), ``digest`` (the same data
    as ``restriction_digest`` for these enzymes), ``gel_bands``, ``unique_cutters``, ``non_cutters``,
    ``internal_sites`` (enzymes with more than one site), ``recommended_pairs``, ``site_statistics`` and
    ``sequence_status``.
    """
    from analyses.restriction import analyze_restriction

    sequence, description, record_topology, warnings = _sequence_of(
        record_or_sequence, accepted=(DNA,), sequence_type=sequence_type,
        context="A restriction analysis")
    topology = topology or record_topology
    names = list(enzymes) if enzymes is not None else None
    data = analyze_restriction(sequence, names, topology=topology)
    return _result("restriction", data, sequence, description,
                   parameters={"enzymes": names, "topology": topology,
                               "enzyme_database_version": _enzyme_database_version()},
                   warnings=warnings,
                   limitations=["Methylation notes are informational; blocking by methylation and star activity are not modeled."])


def design_primers(record_or_sequence: Any, target_start: int = 0,
                   target_end: Optional[int] = None, *, config: Any = None,
                   sequence_type: Optional[str] = None) -> AnalysisResult:
    """Primer-pair design; ``config`` is a ``ProfessionalPrimerConfig``.

    An RNA template is designed on in the DNA alphabet (its cDNA sequence).
    """
    from analyses import primer as P

    sequence, description, _, warnings = _sequence_of(
        record_or_sequence, sequence_type=sequence_type, context="Primer design")
    config = config if config is not None else P.ProfessionalPrimerConfig()
    data = P.design_primers_professional(sequence, target_start, target_end, config=config)
    thermo = config.thermodynamics
    return _result("primer", data, sequence, description,
                   parameters={"target_start": target_start, "target_end": target_end,
                               "config": config},
                   warnings=warnings,
                   limitations=[
                       "Tm values are nearest-neighbor model predictions "
                       f"({getattr(thermo, 'nn_parameter_set', 'santalucia_1998')}, "
                       f"salt model {getattr(thermo, 'salt_model', 'monovalent_equivalent')}); "
                       "annealing temperatures must be determined experimentally.",
                   ])


def design_primers_for_restriction_site(record_or_sequence: Any, enzyme: str, site_start: int, *,
                                        flank: int = 300, config: Any = None,
                                        sequence_type: Optional[str] = None) -> AnalysisResult:
    """Primer pairs whose amplicon contains one confirmed restriction site (workflow 10.2).

    ``site_start`` is the 0-based start of the recognition site, as in the
    restriction results' ``site_position_0based``. Forward primers are
    searched in the ``flank`` bases upstream of the site and its cuts,
    reverse primers in the ``flank`` bases downstream; each pair carries the
    predicted digest of its amplicon by the same enzyme.
    """
    from analyses import primer as P

    sequence, description, _, warnings = _sequence_of(
        record_or_sequence, sequence_type=sequence_type, context="Primer design")
    config = config if config is not None else P.ProfessionalPrimerConfig()
    data = P.design_primers_for_restriction_site(sequence, enzyme, site_start, flank=flank, config=config)
    return _result("primer", data, sequence, description,
                   parameters={"enzyme": enzyme, "site_start": data.site_start,
                               "site_end": data.site_end, "flank": data.flank,
                               "forward_region": list(data.forward_region),
                               "reverse_region": list(data.reverse_region),
                               "topology": "linear", "config": config,
                               "enzyme_database_version": _enzyme_database_version()},
                   warnings=warnings + list(data.warnings),
                   limitations=[
                       "Tm values are nearest-neighbor model predictions; annealing "
                       "temperatures must be determined experimentally.",
                       "The amplicon digest is predicted from the sequence on a linear "
                       "template; methylation, star activity and incomplete digestion "
                       "are not modeled.",
                   ])


def analyze_primer(primer: str, *, config: Any = None) -> AnalysisResult:
    """Analysis of one existing primer (the terminal's Single Primer Analysis).

    ``config`` holds the reaction conditions: a ``ThermodynamicConfig`` (or a ``ProfessionalPrimerConfig``, whose
    ``thermodynamics`` are used); ``None`` takes the engine's defaults. The data are exactly what
    ``analyses.primer.analyze_primer_professional`` returns for the primer and these conditions, the call the
    terminal makes for its nearest-neighbor choice: length, GC content, the nearest-neighbor, Wallace and
    salt-adjusted Tm, the thermodynamics of the duplex, GC clamp, homopolymer and tandem-repeat length, and the
    hairpin and self-dimer screens. (The terminal's Wallace and salt-adjusted choices print one Tm, which is the
    ``wallace_tm`` or ``salt_adjusted_tm`` of this result.) An empty primer raises ``ValueError("Primer sequence is
    empty.")``, as the terminal says it.
    """
    from analyses import primer as P

    if not isinstance(primer, str):
        raise TypeError("The primer must be text.")
    if not primer.strip():
        raise ValueError("Primer sequence is empty.")
    if config is None:
        conditions = P.ThermodynamicConfig()
    elif isinstance(config, P.ProfessionalPrimerConfig):
        conditions = config.thermodynamics
    elif isinstance(config, P.ThermodynamicConfig):
        conditions = config
    else:
        raise TypeError("config must be a ThermodynamicConfig or a ProfessionalPrimerConfig.")
    primer = P.normalize_dna_sequence(primer)
    conditions.validate()
    data = P.analyze_primer_professional(primer, conditions=conditions)
    return _result("primer_single", data, primer, "primer",
                   parameters={"conditions": conditions},
                   limitations=[
                       "Tm values are nearest-neighbor model predictions "
                       f"({conditions.nn_parameter_set}, salt model {conditions.salt_model}); "
                       "annealing temperatures must be determined experimentally.",
                   ])


def compare_sequences(reference: str, variant: str, *, reference_name: str = "Reference",
                      variant_name: str = "Variant",
                      sequence_type: Optional[str] = None) -> AnalysisResult:
    """Nucleotide comparison; *sequence_type* applies to both sequences."""
    from analyses.mutation import CODING_FRAME_ASSUMPTION, compare_sequences as _compare

    ref, _, _, ref_warnings = _sequence_of(reference, sequence_type=sequence_type,
                                           context="Sequence comparison (reference)")
    alt, _, _, alt_warnings = _sequence_of(variant, sequence_type=sequence_type,
                                           context="Sequence comparison (variant)")
    data = _compare(ref, alt, reference_name=reference_name, variant_name=variant_name)
    warnings = list(dict.fromkeys(ref_warnings + alt_warnings)) + list(data.notes)
    return _result("mutation", data, ref, reference_name,
                   parameters={"alignment": "global (Needleman-Wunsch), match 2, mismatch -1, gap -2"},
                   warnings=warnings, limitations=[CODING_FRAME_ASSUMPTION])


def coding_consequences(comparison: AnalysisResult, *, reference_cds: Optional[str] = None,
                        variant_cds: Optional[str] = None,
                        selected_orf: Optional[Dict[str, Any]] = None) -> AnalysisResult:
    """Coding consequences of a `compare_sequences` result (the terminal's "Coding Consequence Analysis").

    Works on a deep copy of `comparison.data`; the comparison itself is not changed. With *selected_orf* the CDS
    comes from that ORF (a variant of another length needs *variant_cds*); a CDS that is missing defaults to the
    ungapped aligned sequence. Position 1 of the CDS is taken as the first base of codon 1.
    """
    import copy

    from analyses.mutation import (
        CODING_FRAME_ASSUMPTION,
        annotate_mutations_with_coding_consequences,
        assess_coding_frame,
        calculate_mutation_statistics,
        orf_reference_cds,
    )

    compared = copy.deepcopy(comparison.data)
    orf_reference = orf_variant = None
    cds_source = None
    if selected_orf:
        orf_reference, orf_variant, cds_source = orf_reference_cds(
            selected_orf, compared.aligned_reference.replace("-", ""), compared.aligned_variant.replace("-", ""))
        if orf_variant is None and not variant_cds:
            raise ValueError("Variant length differs from the reference: enter the variant CDS explicitly "
                             "(ORF coordinates do not carry over).")
    ref_cds = orf_reference or reference_cds or compared.aligned_reference.replace("-", "")
    var_cds = orf_variant or variant_cds or compared.aligned_variant.replace("-", "")
    coding = annotate_mutations_with_coding_consequences(compared.mutations, ref_cds, var_cds)
    frame_warnings = assess_coding_frame(ref_cds)
    coding.notes.append(CODING_FRAME_ASSUMPTION)
    coding.notes.extend(f"Reference CDS: {warning}" for warning in frame_warnings)
    compared.coding_analysis = coding
    compared.statistics = calculate_mutation_statistics(compared.mutations, reference_length=compared.reference_length)
    data = {"comparison": compared, "coding": coding, "cds_source": cds_source, "frame_warnings": frame_warnings}
    result = AnalysisResult(
        module="mutation_coding",
        data=data,
        parameters={**comparison.parameters, "cds_source": cds_source},
        input_sequence_sha256=comparison.input_sequence_sha256,
        input_description=comparison.input_description,
        warnings=[f"Coding frame assumption: {warning}" for warning in frame_warnings],
        limitations=list(comparison.limitations),
    )
    return result


def analyze_vcf(path: str, *, contig_references: Optional[Dict[str, str]] = None,
                split_multiallelic: bool = True, contig_matching: str = "exact") -> AnalysisResult:
    """Parse, normalize (when references are given) and summarize a VCF file.

    ``contig_references`` maps reference contig names to sequences.
    ``contig_matching`` is "exact" (default) or "chr_prefix", which also pairs
    "1" with "chr1"; use it only for references of the same assembly
    (mitochondrial names are never paired). ``parameters["normalized"]`` is
    True only when every variant had a reference; ``data["normalization"]``
    lists the contigs that had none.
    """
    from analyses import variant_analysis as V

    V.validate_contig_matching(contig_matching)
    reference_only: List[str] = []
    variants, metadata, samples = V.parse_vcf_file(path, split_multiallelic=split_multiallelic,
                                                   skipped=reference_only)
    warnings: List[str] = []
    if reference_only:
        warnings.append(f"{len(reference_only)} record(s) without an ALT allele (ALT '.', "
                        "reference-only sites) are not variants and were not counted.")
    reference_check = None
    normalization: Dict[str, Any] = {
        "reference_supplied": bool(contig_references),
        "contigs_not_found": [],
        "aliased_contigs": {},
        "variants_with_reference": 0,
        "variants_without_reference": len(variants),
    }
    if contig_references:
        reference_check = V.check_reference_alleles(variants, contig_references,
                                                    contig_matching=contig_matching)
        if reference_check["mismatched"]:
            warnings.append(f"{reference_check['mismatched']} REF allele(s) do not match the reference.")
        not_found = reference_check["contigs_not_found"]
        for contig in not_found:
            count = sum(v.chromosome == contig for v in variants)
            message = (f"No reference sequence for contig '{contig}': {count} variant(s) "
                       "were not REF-checked or left-aligned.")
            suggestion = reference_check["suggested_aliases"].get(contig)
            if suggestion:
                message += (f" Reference contig '{suggestion}' differs only by the 'chr' prefix; "
                            "pass contig_matching='chr_prefix' if both describe the same assembly.")
            warnings.append(message)
        for contig, reference_name in reference_check["aliased_contigs"].items():
            warnings.append(f"Contig '{contig}' was matched to reference contig '{reference_name}' "
                            "by the 'chr' prefix rule; CHROM names are unchanged.")
        variants = V.normalize_variants(variants, contig_references=contig_references,
                                        contig_matching=contig_matching)
        without_reference = sum(v.chromosome in not_found for v in variants)
        normalization.update(
            contigs_not_found=list(not_found),
            aliased_contigs=dict(reference_check["aliased_contigs"]),
            variants_with_reference=len(variants) - without_reference,
            variants_without_reference=without_reference,
        )
    else:
        warnings.append("No reference sequence given: variants were not left-normalized.")
    statistics = V.calculate_variant_statistics(variants)
    data = {"variants": variants, "samples": samples, "statistics": statistics,
            "reference_check": reference_check, "normalization": normalization,
            "header_line_count": len(metadata), "reference_only_records": reference_only}
    from core.models import sha256_file
    result = _result("variant", data, "", path,
                     parameters={"split_multiallelic": split_multiallelic,
                                 "contig_matching": contig_matching,
                                 "normalized": bool(contig_references)
                                 and normalization["variants_without_reference"] == 0},
                     warnings=warnings)
    result.parameters["vcf_sha256"] = sha256_file(path)
    return result


def design_crispr_guides(record_or_sequence: Any, *, system: str = "SpCas9",
                         selected_orf: Optional[Any] = None, config: Any = None,
                         sequence_type: Optional[str] = None) -> AnalysisResult:
    """CRISPR guide design on a DNA target (RNA is refused)."""
    from analyses.crispr import run_crispr_analysis

    sequence, description, _, warnings = _sequence_of(
        record_or_sequence, accepted=(DNA,), sequence_type=sequence_type,
        context="CRISPR guide design")
    data = run_crispr_analysis(sequence, sequence_name=description, selected_orf=selected_orf,
                               system=system, config=config)
    return _result("crispr", data, sequence, description,
                   parameters={"system": system, "orf_restricted": selected_orf is not None},
                   warnings=warnings,
                   limitations=["Off-target search covers only the supplied sequence, not a genome."])


def cross_check_variants(result: AnalysisResult, variants: Sequence[Any], *,
                         chromosome: Optional[str] = None, top_n: int = 5,
                         three_prime_window: int = 5,
                         seed_length: Optional[int] = None) -> List[Dict[str, Any]]:
    """Variants inside the binding sites of designed primers or guides (P2-4).

    ``result`` is the AnalysisResult of ``design_primers`` (its top_n ranked
    pairs are checked) or ``design_crispr_guides`` (its top_n ranked guides).
    ``variants`` are ``variant_analysis.Variant`` objects whose positions are
    1-based on the same sequence; ``chromosome`` restricts them to one contig.
    """
    from analyses.variant_analysis import check_features_against_variants

    features = binding_features(result.module, result.data, top_n=top_n,
                                three_prime_window=three_prime_window, seed_length=seed_length)
    return check_features_against_variants(features, variants, chromosome=chromosome)


def binding_features(module: str, data: Any, *, top_n: int = 5, three_prime_window: int = 5,
                     seed_length: Optional[int] = None) -> List[Dict[str, Any]]:
    """Binding sites of the top primer pairs or guides, 1-based on the design's sequence.

    ``data`` is a primer design report (``module="primer"``; a design around
    a restriction site is accepted too) or a CRISPR design result
    (``module="crispr"``).
    """
    features: List[Dict[str, Any]] = []
    if module == "primer":
        from analyses.primer import primer_pair_binding_sites
        report = getattr(data, "report", data)
        for rank, pair in enumerate(list(report.ranked_pairs)[:top_n], start=1):
            for site in primer_pair_binding_sites(pair, three_prime_window):
                site["name"] = f"pair {rank} {site['name']}"
                features.append(site)
    elif module == "crispr":
        from analyses.crispr import DEFAULT_SEED_LENGTH, guide_binding_site
        for candidate in list(data.candidates)[:top_n]:
            features.append(guide_binding_site(candidate, seed_length or DEFAULT_SEED_LENGTH))
    else:
        raise ValueError("cross_check_variants needs a primer or CRISPR design result.")
    return features


def plan_cloning(vector: Any, insert: Any, enzymes: Optional[Sequence[str]] = None, *,
                 top_n: int = 5, vector_topology: Optional[str] = None,
                 insert_topology: Optional[str] = None,
                 sequence_type: Optional[str] = None) -> AnalysisResult:
    """Search restriction-cloning strategies for a vector and an insert (audit S14).

    Both sequences must be DNA, because restriction enzymes cut DNA. The
    full search always runs before ``top_n`` is applied, so the reported
    counts describe the whole search rather than the displayed rows.
    """
    from analyses.cloning import automatic_cloning_planner

    vector_sequence, vector_name, vector_record_topology, vector_warnings = _sequence_of(
        vector, accepted=(DNA,), sequence_type=sequence_type, context="Cloning (vector)")
    insert_sequence, insert_name, insert_record_topology, insert_warnings = _sequence_of(
        insert, accepted=(DNA,), sequence_type=sequence_type, context="Cloning (insert)")
    vector_topology = vector_topology or vector_record_topology
    insert_topology = insert_topology or insert_record_topology
    data = automatic_cloning_planner(
        vector_sequence, insert_sequence,
        enzyme_names=list(enzymes) if enzymes else None,
        top_n=top_n,
        vector_topology=vector_topology,
        insert_topology=insert_topology,
    )
    return _result("cloning", data, vector_sequence, f"{vector_name} + {insert_name}",
                   parameters={"enzymes": list(enzymes) if enzymes else None, "top_n": top_n,
                               "vector_topology": vector_topology,
                               "insert_topology": insert_topology,
                               "enzyme_database_version": _enzyme_database_version()},
                   warnings=list(dict.fromkeys(vector_warnings + insert_warnings)),
                   limitations=[
                       "Strategies are sequence-level; they do not model ligation "
                       "efficiency, methylation blocking or star activity.",
                   ])


def design_cloning(vector: Any, insert: Any, vector_enzyme: str, insert_enzyme: str, *,
                   vector_topology: Optional[str] = None, insert_topology: Optional[str] = None,
                   sequence_type: Optional[str] = None) -> AnalysisResult:
    """Single-enzyme cloning design: one enzyme opens the vector and cuts the insert.

    This is the terminal's "Single-Enzyme Analysis" ("Select enzyme", ``analyses.cloning.analyze_cloning``,
    unchanged) with the same enzyme for both, or two enzymes if given. It is not the planner: ``plan_cloning``
    searches two-end architectures only. ``result.data`` has ``mode``, ``vector`` and ``insert`` (site counts
    and 1-based ``sites``), ``vector_site`` and ``insert_site`` (the first site, 1-based ``position``),
    ``compatibility``, ``strategy``, ``score``, ``validity`` and ``warnings``. Both sequences must be DNA.
    """
    from analyses.cloning import analyze_cloning

    vector_sequence, vector_name, vector_record_topology, vector_warnings = _sequence_of(
        vector, accepted=(DNA,), sequence_type=sequence_type, context="Cloning (vector)")
    insert_sequence, insert_name, insert_record_topology, insert_warnings = _sequence_of(
        insert, accepted=(DNA,), sequence_type=sequence_type, context="Cloning (insert)")
    vector_topology = vector_topology or vector_record_topology
    insert_topology = insert_topology or insert_record_topology
    data = analyze_cloning(vector_sequence, insert_sequence, vector_enzyme, insert_enzyme,
                           vector_topology=vector_topology, insert_topology=insert_topology)
    return _result("cloning", data, vector_sequence, f"{vector_name} + {insert_name}",
                   parameters={"mode": "single enzyme", "vector_enzyme": vector_enzyme,
                               "insert_enzyme": insert_enzyme, "vector_topology": vector_topology,
                               "insert_topology": insert_topology,
                               "enzyme_database_version": _enzyme_database_version()},
                   warnings=list(dict.fromkeys(vector_warnings + insert_warnings)),
                   limitations=[
                       "Strategies are sequence-level; they do not model ligation "
                       "efficiency, methylation blocking or star activity.",
                   ])


def evaluate_cloning(vector: Any, insert: Any, vector_left: str, vector_right: str,
                     insert_left: str, insert_right: str, *,
                     vector_topology: Optional[str] = None, insert_topology: Optional[str] = None,
                     sequence_type: Optional[str] = None) -> AnalysisResult:
    """Evaluate one four-enzyme cloning architecture chosen by the caller.

    This is the terminal's "Two-Enzyme Strategy Analysis" (``analyses.cloning.evaluate_cloning_strategy``,
    unchanged): the left and right enzyme of the vector and of the insert. ``result.data`` is the engine's
    strategy record (``status``, ``valid``, ``vector`` and ``insert`` with their left and right sites, 1-based
    ``position``, ``junctions``, ``reverse_orientation``, ``strategy``, ``score``, ``validity``, ``digest``,
    ``warnings``), the same record the planner reports for a strategy. Both sequences must be DNA.
    """
    from analyses.cloning import evaluate_cloning_strategy

    vector_sequence, vector_name, vector_record_topology, vector_warnings = _sequence_of(
        vector, accepted=(DNA,), sequence_type=sequence_type, context="Cloning (vector)")
    insert_sequence, insert_name, insert_record_topology, insert_warnings = _sequence_of(
        insert, accepted=(DNA,), sequence_type=sequence_type, context="Cloning (insert)")
    vector_topology = vector_topology or vector_record_topology
    insert_topology = insert_topology or insert_record_topology
    data = evaluate_cloning_strategy(vector_sequence, insert_sequence, vector_left, vector_right,
                                     insert_left, insert_right,
                                     vector_topology=vector_topology, insert_topology=insert_topology)
    return _result("cloning", data, vector_sequence, f"{vector_name} + {insert_name}",
                   parameters={"mode": "two-enzyme strategy",
                               "vector_enzymes": [vector_left, vector_right],
                               "insert_enzymes": [insert_left, insert_right],
                               "vector_topology": vector_topology, "insert_topology": insert_topology,
                               "enzyme_database_version": _enzyme_database_version()},
                   warnings=list(dict.fromkeys(vector_warnings + insert_warnings)),
                   limitations=[
                       "Strategies are sequence-level; they do not model ligation "
                       "efficiency, methylation blocking or star activity.",
                   ])


def filter_variants(variants: Sequence[Any], criteria: Any = None, **filter_fields: Any) -> AnalysisResult:
    """Apply filtering criteria to parsed variants (audit S14).

    ``criteria`` is a ``VariantFilter``; alternatively its fields may be
    passed as keywords. Variants that fail carry the reason that rejected
    them.
    """
    from analyses import variant_analysis as V

    if criteria is None:
        criteria = V.VariantFilter(**filter_fields)
    elif filter_fields:
        raise ValueError("Pass either a VariantFilter or its fields, not both.")
    data = V.filter_variants(list(variants), criteria)
    passed = len(getattr(data, "passed", []) or [])
    return _result("variant_filter", data, "", "variant filter",
                   parameters={"criteria": criteria, "input_variants": len(variants)},
                   warnings=([] if passed else ["No variant passed the filter."]))


def analyze_variants(variants: Sequence[Any], *, name: str = "Variant Analysis") -> AnalysisResult:
    """The terminal's "Analyze Variants" (ui/variant_analysis_menu.py): ``analyses.variant_analysis.analyze_variants``
    over parsed variants, with the same default name. Like the terminal, it fills the typed fields from INFO on the
    variants it is given."""
    from analyses import variant_analysis as V

    data = V.analyze_variants(list(variants), name=name)
    return _result("variant", data, "", name,
                   parameters={"name": name, "input_variants": len(variants)})


def compare_variant_sets(left: Sequence[Any], right: Sequence[Any]) -> AnalysisResult:
    """The terminal's "Compare Variant Sets": two variant collections compared by (CHROM, POS, REF, ALT)."""
    from analyses import variant_analysis as V

    data = V.compare_variant_sets(list(left), list(right))
    return _result("variant_comparison", data, "", "variant set comparison",
                   parameters={"left_variants": len(left), "right_variants": len(right)})


def export_variants(variants: Sequence[Any], fmt: str, *, metadata: Sequence[str] = (),
                    sample_names: Sequence[str] = ()) -> str:
    """The text of the terminal's "Export VCF" (``fmt="vcf"``, with the header ``metadata`` and ``sample_names``)
    or "Export TSV" (``fmt="tsv"``). Any other format is a ``ValueError``."""
    from analyses import variant_analysis as V

    if fmt == "vcf":
        return V.variants_to_vcf(list(variants), metadata=list(metadata), sample_names=list(sample_names))
    if fmt == "tsv":
        return V.variants_to_tsv(list(variants))
    raise ValueError(f"Unknown variant export format: {fmt!r} (use 'vcf' or 'tsv').")


def mutation_report(reference: str, variant: str, *, reference_name: str = "Reference",
                    variant_name: str = "Variant", include_alignment: bool = False,
                    sequence_type: Optional[str] = None) -> AnalysisResult:
    """Compare two sequences and render the mutation report text (audit S14)."""
    from analyses.mutation import build_mutation_report

    comparison = compare_sequences(reference, variant, reference_name=reference_name,
                                   variant_name=variant_name, sequence_type=sequence_type)
    report = build_mutation_report(comparison.data, include_alignment=include_alignment)
    data = {"comparison": comparison.data, "report_text": report}
    return _result("mutation_report", data, "", reference_name,
                   parameters={**comparison.parameters, "include_alignment": include_alignment},
                   warnings=list(comparison.warnings), limitations=list(comparison.limitations))


def blast_search(record_or_sequence: Any, *, program: str = "blastn", database: str = "nt",
                 engine: str = "local", sequence_name: str = "Synapse_Query",
                 sequence_type: Optional[str] = None,
                 send_to_ncbi: bool = False, **blast_options: Any) -> AnalysisResult:
    """Run a BLAST search without the interactive menu (audit S14).

    ``engine="local"`` searches an installed BLAST+ database and sends
    nothing anywhere. ``engine="remote"`` transmits the query sequence to
    NCBI (blast.ncbi.nlm.nih.gov), where it is processed on NCBI servers;
    the menu asks before doing that, so this function requires the caller
    to pass ``send_to_ncbi=True`` instead. Without it a remote search
    raises, so a script cannot submit sequences unintentionally.
    """
    from analyses.blast import run_blast_analysis

    sequence, description, _, warnings = _sequence_of(
        record_or_sequence, accepted=(DNA, RNA, PROTEIN), sequence_type=sequence_type,
        context="A BLAST search")
    engine = str(engine).lower().strip()
    if engine == "remote" and not send_to_ncbi:
        raise ValueError(
            "A remote BLAST search sends the query sequence to NCBI, where it is "
            "processed on NCBI servers. Pass send_to_ncbi=True to confirm, or use "
            "engine='local'."
        )
    if engine == "remote":
        warnings.append("The query sequence was sent to NCBI for processing.")
    run = run_blast_analysis(sequence, sequence_name=sequence_name, program=program,
                             database=database, engine=engine, **blast_options)
    return _result("blast", run, sequence, description,
                   parameters={"program": program, "database": database, "engine": engine},
                   warnings=warnings,
                   limitations=[
                       "BLAST hits show sequence similarity; they do not prove "
                       "function, orthology or identity.",
                   ])


def blast_resume(rid: str, *, contact_ncbi: bool = False, email: Optional[str] = None,
                 **client_options: Any) -> AnalysisResult:
    """Collect an NCBI BLAST search submitted earlier, by its request ID (P1-7).

    Only the request ID is sent; the query sequence is not transmitted
    again. The call still contacts NCBI, so it requires
    ``contact_ncbi=True``. NCBI keeps a request ID for a limited time, so an
    older one may have expired.
    """
    from analyses.blast import NCBIBlastClient

    if not contact_ncbi:
        raise ValueError(
            "Resuming a search contacts NCBI to fetch the stored result. Pass "
            "contact_ncbi=True to confirm. Only the request ID is sent."
        )
    client = NCBIBlastClient(email=email) if email else NCBIBlastClient()
    run = client.resume(str(rid), **client_options)
    return _result("blast", run, "", f"resumed request {rid}",
                   parameters={"rid": rid, "engine": "remote", "resumed": True},
                   warnings=["Only the request ID was sent to NCBI; the query "
                             "sequence was not transmitted again."],
                   limitations=[
                       "BLAST hits show sequence similarity; they do not prove "
                       "function, orthology or identity.",
                   ])


def literature_search(query: str, *, sources: Optional[Sequence[str]] = None,
                      max_results: int = 30, email: Optional[str] = None,
                      send_to_providers: bool = False, **query_fields: Any) -> AnalysisResult:
    """Search the configured literature providers (audit S14).

    This always makes external requests: the query text is sent to the
    selected providers. ``max_results`` applies to each provider; the
    merged result can therefore hold up to that many records per provider
    before deduplication. The caller must pass ``send_to_providers=True`` to
    confirm, mirroring the privacy gate the BLAST menu applies.
    """
    from analyses.literature import LiteratureQuery, run_literature_search

    if not send_to_providers:
        raise ValueError(
            "A literature search sends the query to external providers. Pass "
            "send_to_providers=True to confirm."
        )
    fields = dict(query_fields)
    if sources is not None:
        fields["sources"] = list(sources)
    literature_query = LiteratureQuery(query=query, max_results=max_results, **fields)
    data = run_literature_search(literature_query, email=email)
    return _result("literature", data, "", query,
                   parameters={"query": query, "sources": literature_query.sources,
                               "max_results": max_results},
                   warnings=["The query was sent to external literature providers."],
                   limitations=[
                       "Provider coverage, ranking and availability differ; absence "
                       "of a record is not evidence that it does not exist.",
                   ])


def export_literature(run: Any, fmt: str) -> str:
    """The text a literature export file holds, for ``fmt`` in json, csv, txt, ris or bib.

    It is exactly what ``analyses._literature.export.export_results`` writes for that suffix (the file is written to
    a temporary folder and read back as UTF-8, so the csv keeps its byte order mark and its "\r\n"); a platform
    that writes "\r\n" for "\n" is mapped back to "\n" for every other format, but only where the platform writes
    that ("os.linesep" is "\r\n"); elsewhere a "\r\n" inside the text stays. An unknown format raises the
    engine's ``ValueError``.
    """
    import os
    import re
    import tempfile
    from pathlib import Path

    from analyses._literature.export import export_results

    suffix = fmt if isinstance(fmt, str) and re.fullmatch(r"[A-Za-z0-9]+", fmt) else "invalid"
    with tempfile.TemporaryDirectory() as folder:
        data = export_results(run, Path(folder) / f"literature.{suffix}").read_bytes()
    if suffix.lower() != "csv" and os.linesep == "\r\n":
        data = data.replace(b"\r\n", b"\n")
    return data.decode("utf-8")


def export_blast(run: Any, fmt: str) -> str:
    """The text a BLAST export file holds, for ``fmt`` in json, csv or txt.

    It is exactly what ``analyses.blast.export_json``, ``export_csv`` or ``export_text`` writes (the file is written
    to a temporary folder and read back as UTF-8): the csv keeps its byte order mark and its "\r\n", the text
    report keeps the "\r\n" it ends its lines with, and the json, which a platform may write with "\r\n" for
    "\n", is mapped back to "\n". An unknown format raises ``ValueError``.
    """
    import tempfile
    from pathlib import Path

    from analyses.blast import export_csv, export_json, export_text

    writers = {"json": export_json, "csv": export_csv, "txt": export_text}
    if not isinstance(fmt, str) or fmt not in writers:
        raise ValueError("Supported BLAST export formats: json, csv, txt.")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(writers[fmt](run, Path(folder) / f"blast.{fmt}"))
        data = path.read_bytes()
    if fmt == "json":
        data = data.replace(b"\r\n", b"\n")
    return data.decode("utf-8")


__all__ = [
    "load_records", "sequence_overview", "find_motif", "find_orfs", "analyze_rna", "analyze_protein_from_cds",
    "analyze_protein", "restriction_digest", "design_primers", "compare_sequences", "analyze_vcf",
    "design_crispr_guides", "plan_cloning", "filter_variants", "mutation_report", "blast_search",
    "blast_resume", "export_blast", "literature_search", "export_literature", "cross_check_variants",
    "design_primers_for_restriction_site", "binding_features", "rna_secondary_structure", "analyze_primer",
    "analyze_variants", "compare_variant_sets", "export_variants",
]
