# SPDX-License-Identifier: AGPL-3.0-or-later
"""Writes variants-engine-fixture.json: the bridge's own variant views as the engine computed them.

The expected texts of the statistics, the comparison and the cohort are formatted here with the terminal's own format
strings (ui/variant_analysis_menu.py `run_variant_analysis_ui`, choices 5, 7 and 8), so the page's formatting is checked
against the terminal's and not against itself. Scenarios:
  plain         analyses/test_variants.vcf (Ti/Tv ratio infinite: only transitions)
  sparse        one insertion without QUAL and AF (every optional value is missing)
  mixed         a set with transitions and transversions (a finite Ti/Tv ratio), QUAL and AF
  cohort        a VCF with two samples
  comparison    the plain set against the mixed set
Run from the repo root:
    PYTHONPATH=. .venv/Scripts/python.exe web/tests/unit/gen_variants_fixture.py
"""
import json
import math
import sys
from pathlib import Path

sys.path.append("web/engine")
from analyses import variant_analysis as V  # noqa: E402
from synapse_bridge import modules_variant  # noqa: E402
from synapse_bridge import session as session_module  # noqa: E402
from synapse_bridge.dispatch import handle  # noqa: E402

PLAIN = Path("analyses/test_variants.vcf").read_text(encoding="utf-8")
SPARSE = "##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\nchrS\t10\t.\tA\tAT\t.\t.\t.\n"
MIXED = (
    "##fileformat=VCFv4.3\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
    "chr1\t100\t.\tG\tA\t100.0\tPASS\tAF=0.1\n"      # also in PLAIN: shared
    "chr1\t120\t.\tA\tC\t41.5\tPASS\tAF=0.0123\n"    # transversion
    "chr1\t130\t.\tC\tT\t77.25\tq10\tAF=0.5\n"       # transition
    "chr3\t5\t.\tT\tG\t12\tPASS\tAF=0.00456\n"       # transversion
)
COHORT = (
    "##fileformat=VCFv4.3\n"
    '##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">\n'
    "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS1\tS2\n"
    "chr1\t10\t.\tA\tG\t50\tPASS\t.\tGT\t0/1\t1/1\n"
    "chr1\t20\t.\tC\tT\t60\tPASS\t.\tGT\t0/0\t0/1\n"
    "chr2\t30\t.\tG\tC\t70\tPASS\t.\tGT\t./.\t1/1\n"
)


def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]


def engine_variants(text):
    parsed, _metadata, _samples = V.parse_vcf(text)
    return V.synchronize_variant_fields(parsed)


def statistics_lines(variants):
    """Choice 5, the terminal's format strings."""
    stats = V.calculate_variant_statistics(variants)
    ratio = stats.transition_transversion_ratio
    mean_quality = "." if stats.mean_quality is None else f"{stats.mean_quality:.2f}"
    mean_af = "." if stats.mean_allele_frequency is None else f"{stats.mean_allele_frequency:.5f}"
    median_af = "." if stats.median_allele_frequency is None else f"{stats.median_allele_frequency:.5f}"
    ti_tv = "inf" if ratio == math.inf else "." if ratio is None else f"{ratio:.3f}"
    return [
        ["Total", f"{stats.total_variants}"],
        ["Unique", f"{stats.unique_variants}"],
        ["SNVs", f"{stats.snvs}"],
        ["MNVs", f"{stats.mnvs}"],
        ["Insertions", f"{stats.insertions}"],
        ["Deletions", f"{stats.deletions}"],
        ["Indels", f"{stats.indels}"],
        ["Missing QUAL", f"{stats.missing_quality}"],
        ["Mean QUAL", mean_quality],
        ["Mean AF", mean_af],
        ["Median AF", median_af],
        ["Rare variants", f"{stats.rare_variants}"],
        ["Genes affected", f"{stats.genes_affected}"],
        ["Chromosomes", f"{stats.chromosomes_affected}"],
        ["Transitions", f"{stats.transition_count}"],
        ["Transversions", f"{stats.transversion_count}"],
        ["Ti/Tv ratio", ti_tv],
    ]


def comparison_lines(left, right):
    """Choice 7, the terminal's format strings."""
    comparison = V.compare_variant_sets(left, right)
    return {
        "fields": [["Left variants", f"{comparison.left_count}"], ["Right variants", f"{comparison.right_count}"],
                   ["Shared variants", f"{comparison.shared_count}"],
                   ["Jaccard similarity", f"{comparison.jaccard_similarity:.4f}"]],
        "only_in_left": [V.format_variant(v) for v in comparison.only_in_left],
        "only_in_right": [V.format_variant(v) for v in comparison.only_in_right],
    }


def cohort_lines(variants):
    """Choice 8, the terminal's format strings."""
    cohort = V.calculate_cohort_summary(variants)
    return {
        "fields": [["Samples", f"{cohort.sample_count}"], ["Shared variants", f"{cohort.shared_variant_count}"],
                   ["Private variants", f"{cohort.private_variant_count}"]],
        "samples": [f"{s.sample}: called={s.called_variants}, het={s.heterozygous_calls}, hom_alt={s.homozygous_alt_calls}, "
                    f"missing={s.missing_calls}, alt_alleles={s.allele_count}" for s in cohort.sample_summaries],
    }


def windows_text(reply):
    text = ""
    while len(text) < reply["text"]["total"]:
        text += call("text_window", result_id=reply["text_result_id"], field="text", start=len(text), length=20000)["text"]
    return text


def report_text():
    reply = call("variants_report")
    total, text = reply["report"]["text"]["total"], ""
    while len(text) < total:
        text += call("text_window", result_id=reply["report"]["result_id"], field="report_text", start=len(text),
                     length=20000)["text"]
    return text


fixture = {"texts": {"plain": PLAIN, "sparse": SPARSE, "mixed": MIXED, "cohort": COHORT}}
session_module.reset()
fixture["empty_state"] = call("variants_state")
fixture["load"] = call("variants_load", filename="test_variants.vcf", text=PLAIN)
fixture["state"] = call("variants_state")
fixture["statistics"] = call("variants_statistics")
fixture["terminal"] = {
    "statistics": {"plain": statistics_lines(engine_variants(PLAIN)), "sparse": statistics_lines(engine_variants(SPARSE)),
                   "mixed": statistics_lines(engine_variants(MIXED))},
    "comparison": comparison_lines(engine_variants(PLAIN), engine_variants(MIXED)),
    "cohort": cohort_lines(engine_variants(COHORT)),
}
fixture["filter"] = call("variants_filter", criteria={"minimum_quality": 90, "require_pass": True})
fixture["state_filtered"] = call("variants_state")
fixture["compare"] = call("variants_compare", filename="second.vcf", text=MIXED)
fixture["analyze"] = call("variants_analyze")
# The export text stays in the worker: the reply holds its first window, the whole text is read through text_window.
for fmt in ("vcf", "tsv"):
    reply = call("variants_export", fmt=fmt)
    fixture[f"export_{fmt}"] = reply
    fixture[f"export_{fmt}_text"] = windows_text(reply)
fixture["report"] = report_text()
fixture["add"] = call("variants_add", chromosome="chr2", position=77, reference="C", alternative="G", quality=12.5)
fixture["normalize"] = call("variants_normalize", contig=None)
fixture["report_sparse"] = None  # filled below
fixture["self_test"] = call("variants_self_test")
session_module.reset()
call("variants_load", filename="sparse.vcf", text=SPARSE)
fixture["statistics_sparse"] = call("variants_statistics")
call("variants_load", filename="mixed.vcf", text=MIXED)
fixture["statistics_mixed"] = call("variants_statistics")
call("variants_load", filename="cohort.vcf", text=COHORT)
fixture["cohort"] = call("variants_cohort")
session_module.reset()
call("variants_load", filename="sparse.vcf", text=SPARSE)
fixture["report_sparse"] = report_text()
# Python's own fixed formatting of values where exact binary ties and rounding matter (TypeScript must equal these).
PYFIXED = [(30.125, 2), (0.015625, 5), (1.0625, 3), (2.5, 0), (3.5, 0), (0.5, 0), (0.154215, 5), (-30.125, 2), (-0.015625, 5),
           (-2.5, 0), (-0.001, 2), (-0.0, 2), (0.0, 3), (1234567.891, 2), (1e21, 2), (123456789012345678.0, 1), (1e-7, 5),
           (5e-324, 3), (0.1, 20), (2.675, 2), (1.005, 2), (0.125, 2), (0.375, 2), (99.995, 2), (83.75, 2), (1 / 3, 3),
           (float("inf"), 3), (float("-inf"), 3), (float("nan"), 3)]
fixture["pyfixed"] = [{"value": ("Infinity" if v == float("inf") else "-Infinity" if v == float("-inf") else "NaN" if v != v else v),
                       "digits": d, "text": f"{v:.{d}f}"} for v, d in PYFIXED]
assert modules_variant  # the bridge module is registered by the import above
Path("web/tests/unit/variants-engine-fixture.json").write_bytes((json.dumps(fixture, indent=1) + "\n").encode("utf-8"))
