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
import importlib.util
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
from analyses.blast import NCBI_BLAST_URL  # noqa: E402
from synapse_bridge import net_transport  # noqa: E402
from synapse_bridge import session as bridge_session  # noqa: E402
from synapse_bridge.digests import digest_of, report_digest, text_digest  # noqa: E402
from synapse_bridge.dispatch import handle  # noqa: E402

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


QUERY = "pUC19 cloning vector"
LITERATURE_FORMATS = ("json", "csv", "txt", "ris", "bib")
BLAST_FORMATS = ("json", "csv", "txt")
PROGRAM, DATABASE = "blastn", "refseq_genomic"


def _call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def _read_text(reply):
    """The whole text of a windowed download, read as the page reads it."""
    text = reply["text"]["first"]
    while len(text) < reply["text"]["total"]:
        text += _call("text_window", result_id=reply["text_result_id"], field="text", start=len(text),
                      length=20000)["text"]
    return text


def _recorded():
    """The recorded stand-in (`web/engine/tests/recorded_open_request.py`), loaded by path: `tests` is no package here."""
    spec = importlib.util.spec_from_file_location(
        "recorded_open_request", ROOT / "web" / "engine" / "tests" / "recorded_open_request.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def digests_network(puc19_path):
    """The literature and BLAST cases over the recorded responses (never the network), in the browser's order.

    These two modules reach the network, so the engine's own calls are the bridge's, as the page makes them (the same
    way `web/tests/e2e/native.ts` runs them): the search with the record's context and consent, each export read
    whole, the BLAST submit and collect, the exports and the session report with the collected run in it. The run id
    and the UTC stamps are removed by `synapse_bridge.digests` (shared with the browser's side).
    """
    out = {}
    bridge_session.reset()
    recorded = _recorded()
    net_transport.install_transport(recorded.serve_recorded("literature"), {})
    try:
        _call("load_text", filename=os.path.basename(puc19_path), text=Path(puc19_path).read_text(encoding="utf-8"))
        _call("select_record", index=0)
        context = _call("literature_context")
        view = _call("literature_search", query=QUERY, consent=True, context=context)
        # Not vacuous: digests of an empty result would match an empty result in the browser too.
        assert view["data"]["run"]["articles"]["total"] > 0, "the literature search found no article"
        out["literature_search"] = digest_of(bridge_session.session.results[view["result_id"]])
        for fmt in LITERATURE_FORMATS:
            out[f"literature_export_{fmt}"] = text_digest(_read_text(_call("literature_export", result_id=view["result_id"], fmt=fmt)))
    finally:
        net_transport.uninstall_transport()

    net_transport.install_transport(recorded.serve_recorded("blast", waiting_polls=0),
                                    {NCBI_BLAST_URL: "https://relay.example.test/Blast.cgi"})
    try:
        defaults = _call("blast_options")["defaults"]
        submitted = _call("blast_submit", source={"record": 0}, program=PROGRAM, database=DATABASE, consent=True,
                          parameters={"evalue": defaults["evalue"], "max_target_seqs": defaults["max_target_seqs"]})
        view = _call("blast_collect", rid=submitted["rid"])
        assert view["data"]["ranked_hits"]["total"] > 0, "the BLAST run has no hit"
        out["blast_run"] = digest_of(bridge_session.session.results[view["result_id"]])
        for fmt in BLAST_FORMATS:
            out[f"blast_export_{fmt}"] = text_digest(_read_text(_call("blast_export", result_id=view["result_id"], fmt=fmt)))
        out["blast_session_report"] = report_digest(json.loads(_read_text(_call("session_report", fmt="json"))))
    finally:
        net_transport.uninstall_transport()
    return out


if __name__ == "__main__":
    print(json.dumps(digests(sys.argv[1], sys.argv[2]), sort_keys=True))
