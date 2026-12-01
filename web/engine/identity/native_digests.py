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
from synapse_bridge.digests import digest_of  # noqa: E402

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


if __name__ == "__main__":
    print(json.dumps(digests(sys.argv[1], sys.argv[2]), sort_keys=True))
