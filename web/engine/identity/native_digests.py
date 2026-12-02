# SPDX-License-Identifier: AGPL-3.0-or-later
"""Native digests of the new modules' results, for the browser identity test (web/tests/e2e/identity-modules.spec.ts).

Usage: python native_digests.py PUC19_FASTA PAIR_FASTA   (prints one JSON object)

Every case calls the engine (`core.api`) directly, the way the terminal does, on the same inputs the spec sends
to the browser, and digests the complete AnalysisResult with `synapse_bridge.digests.digest_of`, the function the
bridge's `result_digest` uses. Nothing here goes through the bridge's module functions.

ViennaRNA is installed natively but not in Pyodide, so the structure cases run here with `import RNA` failing the
way it fails in the browser (no such module): both sides compute the "unavailable" result.
"""

import contextlib
import hashlib
import importlib.abc
import inspect
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
for path in (ROOT, ROOT / "web" / "engine"):
    if str(path) not in sys.path:
        sys.path.insert(0, str(path))

from analyses import primer as P  # noqa: E402
from analyses.rna import orf_genetic_code  # noqa: E402
from core import api  # noqa: E402
from core.pipeline import create_pipeline  # noqa: E402
from analyses import variant_analysis as V  # noqa: E402
from core.report import build_analysis_report  # noqa: E402
from synapse_bridge.digests import digest_of, report_digest  # noqa: E402

MOTIF = "GAATTC"
ENZYMES = ["EcoRI", "HindIII"]
TARGET = (380, 480)  # 1-based, inclusive, as the terminal asks it
TARGET_EMPTY = (396, 447)  # R20: no pair
SITE_ENZYME = "EcoRI"
CLONING_ENZYMES = ("EcoRI", "BamHI", "EcoRI", "BamHI")
FLANK = inspect.signature(api.design_primers_for_restriction_site).parameters["flank"].default


class _NoViennaRNA(importlib.abc.MetaPathFinder):
    """Makes `import RNA` fail as it fails in Pyodide, so the structure is compared under the browser's condition."""

    def find_spec(self, name, path=None, target=None):
        if name == "RNA" or name.startswith("RNA."):
            raise ModuleNotFoundError("No module named 'RNA'", name="RNA")
        return None


@contextlib.contextmanager
def vienna_unavailable():
    saved = {name: module for name, module in sys.modules.items() if name == "RNA" or name.startswith("RNA.")}
    for name in saved:
        del sys.modules[name]
    finder = _NoViennaRNA()
    sys.meta_path.insert(0, finder)
    try:
        yield
    finally:
        sys.meta_path.remove(finder)
        sys.modules.update(saved)


def load(path):
    """The records of a file, named as the browser names them (the bridge keeps the file's base name)."""
    records = api.load_records(path)
    for record in records:
        record.source_path = os.path.basename(path)
    return records


def pipeline_of(record, index=0):
    """The terminal's pipeline for a record (nucleotide analyses work in the DNA alphabet)."""
    sequence = record.sequence.replace("U", "T") if record.alphabet == "RNA" else record.sequence
    pipeline = create_pipeline(sequence, record.description or record.identifier, index, record.topology)
    pipeline.attach_record(record)
    return pipeline


def digests(puc19_path, pair_path):
    record = load(puc19_path)[0]
    vector, insert = load(pair_path)[:2]
    out = {}

    out["motif"] = digest_of(api.find_motif(record, MOTIF, both_strands=True))

    orfs = api.find_orfs(record, genetic_code=11)
    out["orfs"] = digest_of(orfs)

    # The whole record first (no ORF selected), then the selected ORF 1, as the browser runs them.
    pipeline = pipeline_of(record)
    code = orf_genetic_code(None)
    out["rna_whole"] = digest_of(api.analyze_rna(record, profile_window=100, profile_step=1, genetic_code=code))
    with vienna_unavailable():
        out["rna_structure_whole"] = digest_of(
            api.rna_secondary_structure(record, temperature=37.0, include_hairpin_screen=False))

    orf = orfs.data["orfs"][0]
    orf["search_parameters"] = dict(orfs.data.get("parameters", {}))
    pipeline.set_selected_orf(orf)
    dna, label = pipeline.get_rna_source_dna()
    assert label == "Selected ORF", label
    code = orf_genetic_code(pipeline.context.selected_orf)
    out["rna_orf"] = digest_of(api.analyze_rna(dna, profile_window=100, profile_step=1, genetic_code=code,
                                               sequence_type="DNA"))
    with vienna_unavailable():
        out["rna_structure_orf"] = digest_of(
            api.rna_secondary_structure(dna, temperature=37.0, include_hairpin_screen=False, sequence_type="DNA"))
    out["protein_orf1"] = digest_of(api.analyze_protein_from_cds(pipeline.context.selected_orf, sequence_type="DNA"))

    out["digest_circular"] = digest_of(
        api.restriction_digest(record, ENZYMES, topology="circular", include_possible=False))
    out["restriction_analysis"] = digest_of(api.restriction_analysis(record, ENZYMES, topology="circular"))

    out["cloning_planner"] = digest_of(api.plan_cloning(vector, insert, None, top_n=5))
    out["cloning_design"] = digest_of(api.design_cloning(vector, insert, "EcoRI", "EcoRI"))
    out["cloning_evaluation"] = digest_of(api.evaluate_cloning(vector, insert, *CLONING_ENZYMES))

    config = P.ProfessionalPrimerConfig()
    start, end = P.target_interval(record.length, *TARGET)
    pairs = api.design_primers(record, start, end, config=config)
    out["primers_380_480"] = digest_of(pairs)
    start, end = P.target_interval(record.length, *TARGET_EMPTY)
    out["primers_396_447"] = digest_of(api.design_primers(record, start, end, config=config))

    site = P.restriction_site_choices(record.sequence, P.resolve_enzyme_name(SITE_ENZYME))[0]
    out["primers_site"] = digest_of(
        api.design_primers_for_restriction_site(record, SITE_ENZYME, site["site_start"], flank=FLANK, config=config))

    forward = pairs.data.ranked_pairs[0].pair.forward.sequence
    out["primer_single"] = digest_of(api.analyze_primer(forward, config=P.ThermodynamicConfig()))
    out["_forward_primer"] = forward
    return out


def _sha256(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _parse_vcf(path):
    """The terminal's load: `parse_vcf_file` with a `skipped` list, as the bridge's `_parse` calls it."""
    return V.parse_vcf_file(path, split_multiallelic=True, skipped=[])


def digests_more(dna_path, variants_path, second_path, puc19_path):
    """The mutation, variant, CRISPR and report cases, in the order the browser session runs them.

    Mutation compares records 1 and 3 of dna.fasta (the 1st and 3rd, indexes 0 and 2); the variant analysis is named
    as the bridge names it, after the selected record's pipeline header.
    """
    out = {}
    dna = load(dna_path)
    reference, variant = dna[0], dna[2]
    pipeline = pipeline_of(dna[0])
    comparison = api.compare_sequences(reference, variant, reference_name=reference.description or reference.identifier,
                                       variant_name=variant.description or variant.identifier)
    out["mutation"] = digest_of(comparison)
    out["coding"] = digest_of(api.coding_consequences(comparison, reference_cds=None, variant_cds=None,
                                                      selected_orf=pipeline.context.selected_orf))

    variants, metadata, samples = _parse_vcf(variants_path)
    variants = V.synchronize_variant_fields(variants)
    analysis = api.analyze_variants(variants, name=f"Variant Analysis - {pipeline.context.header}")
    pipeline.store_result(analysis)  # the pipeline stamps the input hash on a stored result, as the bridge stores it
    out["variants_analysis"] = digest_of(analysis)
    right, _metadata, _samples = _parse_vcf(second_path)
    out["variants_comparison"] = digest_of(api.compare_variant_sets(variants, right))
    for fmt in ("vcf", "tsv"):
        out[f"export_{fmt}"] = _sha256(api.export_variants(variants, fmt, metadata=metadata, sample_names=samples))

    record = load(puc19_path)[0]
    out["crispr_spcas9"] = digest_of(api.design_crispr_guides(record, system="SpCas9", selected_orf=None))

    # The tutorial of the Reports tests (docs: step 6 with target 380-480), stored in the order the bridge stores it.
    pipeline = pipeline_of(record)
    store = pipeline.store_result
    store(api.sequence_overview(record, profile_window=100, profile_step=1))
    orfs = api.find_orfs(record, genetic_code=11)
    store(orfs)
    raw = orfs.data["orfs"][0]
    raw["search_parameters"] = dict(orfs.data.get("parameters", {}))
    pipeline.set_selected_orf(raw)
    dna_orf, _label = pipeline.get_rna_source_dna()
    store(api.analyze_rna(dna_orf, profile_window=100, profile_step=1, genetic_code=orf_genetic_code(raw),
                          sequence_type="DNA"))
    pipeline.context.protein_source = "Selected ORF"  # the terminal's protein menu sets it before it stores
    store(api.analyze_protein_from_cds(raw, sequence_type="DNA"))
    store(api.restriction_digest(record, ENZYMES, topology=None, include_possible=False))
    first, last = P.target_interval(record.length, *TARGET)
    store(api.design_primers(record, first, last, config=P.ProfessionalPrimerConfig()))
    out["session_report"] = report_digest(build_analysis_report(pipeline))
    return out


if __name__ == "__main__":
    print(json.dumps(digests(sys.argv[1], sys.argv[2]), sort_keys=True))
