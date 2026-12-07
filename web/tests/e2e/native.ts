// SPDX-License-Identifier: AGPL-3.0-or-later
// The native engine for e2e tests: runs a small Python script against the repository's `core.api` and returns its JSON.
// Expected values of a test come from here (the PYTHON environment variable names the interpreter, an absolute path),
// never from hand-typed numbers. Task 12 may reuse it.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * Runs `script` with the repository root as working directory and on the module path. The script reads its input
 * from `sys.argv[1:]` and prints one JSON document; that document is returned.
 */
export function nativeEngine<T = any>(script: string, ...args: string[]): T {
  // PYTHON names the interpreter; without it the one on PATH runs (CI installs the engine with setup-python).
  const python = process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");
  // The working directory is the repository root, which `python -c` puts on the module path.
  const run = spawnSync(python, ["-c", script, ...args], {
    cwd: REPO_ROOT, env: { ...process.env, PYTHONIOENCODING: "utf-8" }, encoding: "utf-8", timeout: 120_000, maxBuffer: 256 * 1024 * 1024,
  });
  if (run.error || run.status !== 0) throw new Error(`The native engine failed:\n${run.error ?? ""}${run.stderr ?? ""}`);
  return JSON.parse(run.stdout) as T;
}

/** The native cloning results of the first two records of a FASTA file (vector, insert). */
export function nativeCloning(fasta: string, tail: { enzyme: string; two: [string, string, string, string] }) {
  return nativeEngine(
    `
import json, sys
from core import api
vector, insert = api.load_records(sys.argv[1])[:2]
enzyme, two = sys.argv[2], sys.argv[3:7]
planner = api.plan_cloning(vector, insert, top_n=5)
single = api.design_cloning(vector, insert, enzyme, enzyme)
evaluation = api.evaluate_cloning(vector, insert, *two)
def pair(strategy):
    return [strategy["vector"]["left"]["enzyme"], strategy["vector"]["right"]["enzyme"],
            strategy["insert"]["left"]["enzyme"], strategy["insert"]["right"]["enzyme"]]
def brief(result, strategies):
    return {"status": result.data.get("status"), "limitations": result.limitations,
            "ranked": [{"enzymes": pair(s), "score": s["score"]["score"], "maximum": s["score"]["maximum"],
                        "category": s["score"]["category"], "valid": s["validity"]["valid"],
                        "left_status": s["junctions"]["left"]["status"], "right_status": s["junctions"]["right"]["status"]}
                       for s in strategies]}
print(json.dumps({
    "planner": {**brief(planner, planner.data["strategies"]), "best": pair(planner.data["best"]),
                "evaluated": planner.data["evaluated_count"], "valid_count": planner.data["valid_count"]},
    "single": {"status": single.data["compatibility"]["status"], "mechanism": single.data["compatibility"]["mechanism"],
               "vector_end": single.data["compatibility"]["vector_end"], "insert_end": single.data["compatibility"]["insert_end"],
               "score": single.data["score"]["score"], "maximum": single.data["score"]["maximum"],
               "category": single.data["score"]["category"], "orientation": single.data["strategy"]["orientation"]},
    "evaluation": {"score": evaluation.data["score"]["score"], "maximum": evaluation.data["score"]["maximum"],
                   "category": evaluation.data["score"]["category"], "valid": evaluation.data["validity"]["valid"],
                   "left_status": evaluation.data["junctions"]["left"]["status"],
                   "left_mechanism": evaluation.data["junctions"]["left"]["mechanism"]},
}))
`,
    fasta, tail.enzyme, ...tail.two,
  );
}

/** The vector and insert of `tests/test_rendered_menus.py` (the terminal's cloning dialogs are rendered with them). */
export function renderedMenuPair(): { vector: string; insert: string } {
  return nativeEngine(`
import json
from tests.test_rendered_menus import VECTOR, INSERT
print(json.dumps({"vector": VECTOR, "insert": INSERT}))
`);
}

/**
 * The native mutation results of record 1 (the reference) against another record of a FASTA file: the comparison
 * (`api.compare_sequences`), the HGVS texts the engine writes for each mutation, the coding analysis
 * (`api.coding_consequences`) and the engine's self-test totals.
 */
export function nativeMutation(fasta: string, variantIndex: number) {
  return nativeEngine(
    `
import json, sys
from analyses.mutation import mutation_hgvs_c, mutation_hgvs_p, run_mutation_self_test
from core import api
records = api.load_records(sys.argv[1])
reference, variant = records[0], records[int(sys.argv[2])]
name = lambda r: r.description or r.identifier
comparison = api.compare_sequences(reference, variant, reference_name=name(reference), variant_name=name(variant))
data = comparison.data
ungapped = data.aligned_reference.replace("-", "") or None
coding = api.coding_consequences(comparison)
tests = run_mutation_self_test()
print(json.dumps({
    "total": len(data.mutations), "identity": data.identity_percent, "similarity": data.sequence_similarity_percent,
    "ratio": data.statistics.transition_transversion_ratio, "variant_name": data.variant_name, "aligned_variant": data.aligned_variant,
    "mutations": [{"id": m.mutation_id, "type": m.mutation_type, "position": m.position, "effect": m.effect,
                   "c": mutation_hgvs_c(m, ungapped), "p": mutation_hgvs_p(m)} for m in data.mutations],
    "coding": {"missense": coding.data["coding"].missense_count, "nonsense": coding.data["coding"].nonsense_count,
               "reference_protein": coding.data["coding"].reference_protein,
               "frame_warnings": coding.data["frame_warnings"]},
    "self_test": {"passed": sum(1 for ok in tests.values() if ok), "total": len(tests)},
}))
`,
    fasta, String(variantIndex),
  );
}

/**
 * The native variant results of a VCF file: the terminal's statistics lines (`ui/variant_analysis_menu.py`, choice 5, its
 * format strings), a filter (`api.filter_variants`), the exported VCF and TSV texts (`api.export_variants`) and the
 * engine's variant self-test totals. The load is the terminal's: `parse_vcf_file`, then `synchronize_variant_fields`.
 */
export function nativeVariants(vcf: string, filter: { minimum_quality: number; require_pass: boolean }) {
  return nativeEngine(
    `
import json, math, sys
from analyses import variant_analysis as V
from core import api
parsed, metadata, samples = V.parse_vcf_file(sys.argv[1])
variants = V.synchronize_variant_fields(parsed)
stats = V.calculate_variant_statistics(variants)
ratio = stats.transition_transversion_ratio
mean_quality = "." if stats.mean_quality is None else f"{stats.mean_quality:.2f}"
mean_af = "." if stats.mean_allele_frequency is None else f"{stats.mean_allele_frequency:.5f}"
median_af = "." if stats.median_allele_frequency is None else f"{stats.median_allele_frequency:.5f}"
ti_tv = "inf" if ratio == math.inf else "." if ratio is None else f"{ratio:.3f}"
lines = [["Total", f"{stats.total_variants}"], ["Unique", f"{stats.unique_variants}"], ["SNVs", f"{stats.snvs}"],
         ["MNVs", f"{stats.mnvs}"], ["Insertions", f"{stats.insertions}"], ["Deletions", f"{stats.deletions}"],
         ["Indels", f"{stats.indels}"], ["Missing QUAL", f"{stats.missing_quality}"], ["Mean QUAL", mean_quality],
         ["Mean AF", mean_af], ["Median AF", median_af], ["Rare variants", f"{stats.rare_variants}"],
         ["Genes affected", f"{stats.genes_affected}"], ["Chromosomes", f"{stats.chromosomes_affected}"],
         ["Transitions", f"{stats.transition_count}"], ["Transversions", f"{stats.transversion_count}"],
         ["Ti/Tv ratio", ti_tv]]
criteria = V.VariantFilter(minimum_quality=float(sys.argv[2]), require_pass=sys.argv[3] == "true")
filtered = V.filter_variants(variants, criteria)
tests = V.run_variant_analysis_self_test()
print(json.dumps({
    "count": len(variants), "statistics": lines,
    "filter": {"passed": len(filtered.passed), "failed": len(filtered.failed),
               "failed_texts": [V.format_variant(v) for v in filtered.failed],
               "reasons": [filtered.reasons.get(v.key, []) for v in filtered.failed]},
    "vcf": api.export_variants(variants, "vcf", metadata=metadata, sample_names=samples),
    "tsv": api.export_variants(variants, "tsv"),
    "self_test": {"passed": sum(1 for ok in tests.values() if ok), "total": len(tests)},
}))
`,
    vcf, String(filter.minimum_quality), String(filter.require_pass),
  );
}

/**
 * The native CRISPR designs of the first record of a FASTA file with one system: the whole record
 * (`api.design_crispr_guides`) and the first ORF of the engine's search (genetic code 11) as the selected ORF, as the
 * page's two region choices. The ORF is chosen through the bridge (`select_orf`, which holds the raw ORF the terminal
 * passes); both designs are the engine's direct calls. GC and score are the terminal's own texts of its candidate
 * table (`:.1f`, `:.2f`).
 */
export function nativeCrispr(fasta: string, system: string) {
  return nativeEngine(
    `
import json, sys
sys.path.append("web/engine")
from pathlib import Path
from core import api
from synapse_bridge import session as S
from synapse_bridge.dispatch import handle

def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]

path, system = sys.argv[1], sys.argv[2]
call("load_text", filename=Path(path).name, text=Path(path).read_text(encoding="utf-8"))
call("select_record", index=0)
record = S.session.records[0]
orfs = call("run_orfs", genetic_code=11)
call("select_orf", key=orfs["data"]["orfs"][0]["key"])
orf = S.session.pipeline.context.selected_orf

def brief(result):
    d = result.data
    return {
        "total": len(d.candidates), "high_quality": d.high_quality_count,
        "region": [d.region.start, d.region.end], "region_name": d.region.name, "feature_type": d.region.feature_type,
        "limitations": result.limitations,
        "first": [{"id": c.candidate_id, "guide": c.guide, "pam": c.pam, "strand": c.strand,
                   "start": c.guide_start, "end": c.guide_end, "pam_start": c.pam_start, "pam_end": c.pam_end,
                   "cut": c.cut_site, "cut_other": c.cut_site_complementary,
                   "gc": f"{c.metrics.gc_content:.1f}", "score": f"{c.rank_score:.2f}",
                   "flags": ", ".join(c.flags) if c.flags else "None"} for c in d.candidates[:5]],
    }

print(json.dumps({"whole": brief(api.design_crispr_guides(record, system=system)),
                  "orf": brief(api.design_crispr_guides(record, system=system, selected_orf=orf))}))
`,
    fasta, system,
  );
}

/**
 * The native report of the user guide's pUC19 tutorial (steps 1 to 6, step 6 with target 380-480, ruling R20): the
 * same `core.api` calls the bridge makes, stored through `store_result` in a native pipeline in the same order; the
 * pipeline status (with the file name as `source_path`), the JSON report without the clock, platform and creation
 * times (`generated_at`, `software.python_version`, `software.platform`, every `created_at` and `python_version`), and the Markdown
 * report's analysis headings. `protein_source` is set as the terminal's protein menu sets it.
 */
export function nativeTutorial(fasta: string, fileName: string) {
  return nativeEngine(
    `
import json, sys
from analyses import primer as P
from analyses.rna import orf_genetic_code
from core import api
from core.pipeline import create_pipeline
from core.report import build_analysis_report, report_to_markdown
record = api.load_records(sys.argv[1])[0]
record.source_path = sys.argv[2]
pipeline = create_pipeline(record.sequence, record.description or record.identifier, 0, record.topology)
pipeline.attach_record(record)
store = pipeline.store_result
store(api.sequence_overview(record, profile_window=100, profile_step=1))
orfs = api.find_orfs(record, genetic_code=11)
store(orfs)
raw = orfs.data["orfs"][0]
raw["search_parameters"] = dict(orfs.data.get("parameters", {}))
pipeline.set_selected_orf(raw)
dna, _label = pipeline.get_rna_source_dna()
store(api.analyze_rna(dna, profile_window=100, profile_step=1, genetic_code=orf_genetic_code(raw), sequence_type="DNA"))
pipeline.context.protein_source = "Selected ORF"
store(api.analyze_protein_from_cds(raw, sequence_type="DNA"))
digest = api.restriction_digest(record, ["EcoRI", "HindIII"], topology=None, include_possible=False)
store(digest)
first, last = P.target_interval(record.length, 380, 480)
store(api.design_primers(record, first, last, config=P.ProfessionalPrimerConfig()))
report = json.loads(json.dumps(build_analysis_report(pipeline)))
report.pop("generated_at")
report["software"].pop("python_version")
report["software"].pop("platform")
for entry in report["analyses"]:
    entry.pop("created_at")
    entry.pop("python_version")  # the browser runs Pyodide's Python
markdown = report_to_markdown(build_analysis_report(pipeline))
print(json.dumps({
    "status": pipeline.context.status_report(),
    "report": report,
    "headings": [line for line in markdown.splitlines() if line.startswith("### ")],
    "disclaimer": report["disclaimer"],
    "fragments": [f["length"] for f in digest.data["fragments"]],
}))
`,
    fasta, fileName,
  );
}

/**
 * The native Literature search over the recorded provider responses (`serve_recorded("literature")`, never live): the
 * bridge's own calls in the page's order (the record's literature context, `literature_search` with consent,
 * `literature_export`), so the page and this run see the same engine. `failSearch` makes the PubMed search answer 503
 * (the page's stand-in does the same through `failLiterature("esearch.fcgi")`). The export text is read through
 * `text_window` as the page reads it.
 */
export function nativeLiterature(fasta: string, query: string, options: { sources?: string[]; failSearch?: boolean; fmt?: string } = {}) {
  return nativeEngine(
    `
import importlib.util, json, sys
sys.path.append("web/engine")
from pathlib import Path
from synapse_bridge import net_transport
from synapse_bridge.dispatch import handle

def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]

spec = importlib.util.spec_from_file_location("recorded_open_request", "web/engine/tests/recorded_open_request.py")
recorded = importlib.util.module_from_spec(spec)
spec.loader.exec_module(recorded)
path, query, sources, fail, fmt = sys.argv[1], sys.argv[2], json.loads(sys.argv[3]), sys.argv[4] == "true", sys.argv[5]
open_request = recorded.serve_recorded("literature")

def transport(method, url, headers, body, timeout):
    if fail and "esearch.fcgi" in url:
        return 503, {"Content-Type": "text/plain"}, b"Service unavailable"
    return open_request(method, url, headers, body, timeout)

net_transport.install_transport(transport, {})
call("load_text", filename=Path(path).name, text=Path(path).read_text(encoding="utf-8"))
call("select_record", index=0)
context = call("literature_context")
view = call("literature_search", query=query, sources=sources, consent=True, context=context)
run = view["data"]["run"]
articles = list(run["articles"]["first"])
while len(articles) < run["articles"]["total"]:
    articles += call("page", result_id=view["result_id"], field="run.articles", offset=len(articles), limit=100)["items"]
export = call("literature_export", result_id=view["result_id"], fmt=fmt)
text = export["text"]["first"]
while len(text) < export["text"]["total"]:
    text += call("text_window", result_id=export["text_result_id"], field="text", start=len(text), length=20000)["text"]
net_transport.uninstall_transport()
labels = call("literature_sources_info")["labels"]
# What the terminal prints for the first article: Python's own str(float) and f"{x:.0%}".
first_metadata = articles[0]["metadata"]
completeness = first_metadata.get("metadata_completeness")
print(json.dumps({
    "relevance_text": f"{articles[0]['relevance_score']} / 100 ({labels['relevance']})",
    "completeness_text": None if completeness is None else f"{completeness:.0%} ({labels['completeness']})",
    "labels": labels,
    "context": context, "message": view["data"]["message"], "titles": [a["title"] for a in articles],
    "scores": [a["relevance_score"] for a in articles], "source_status": run["source_status"], "errors": run["errors"],
    "unique": run["total_results_after_deduplication"], "before": run["total_results_before_deduplication"],
    "first": articles[0], "export": text, "limitations": view["limitations"],
}))
`,
    fasta, query, JSON.stringify(options.sources ?? ["pubmed", "europe_pmc", "openalex"]), String(options.failSearch ?? false), options.fmt ?? "ris",
  );
}

/**
 * The native BLAST search over the recorded NCBI answers (`serve_recorded("blast")`, never live): the bridge's own
 * calls in the page's order (`blast_submit` with consent, then `blast_collect`, which is the engine's `resume` over the
 * recordings), so the page and this run see the same engine. `expiredRid` is a request ID the stand-in does not know
 * (it answers UNKNOWN); the engine's sentence for it is returned as `unknown_message`. Texts are what the terminal
 * prints: identity and coverage `:.2f`, the E-value text `:.3g`, the bit score `:.2f`.
 */
export function nativeBlast(fasta: string, program: string, database: string, expiredRid: string) {
  return nativeEngine(
    `
import importlib.util, json, sys
sys.path.append("web/engine")
from pathlib import Path
from analyses.blast import NCBI_BLAST_URL
from synapse_bridge import net_transport
from synapse_bridge.dispatch import handle

def call(fn, **args):
    reply = handle({"id": 1, "fn": fn, "args": args})
    assert "ok" in reply, reply
    return reply["ok"]

spec = importlib.util.spec_from_file_location("recorded_open_request", "web/engine/tests/recorded_open_request.py")
recorded = importlib.util.module_from_spec(spec)
spec.loader.exec_module(recorded)
path, program, database, expired = sys.argv[1:5]
net_transport.install_transport(recorded.serve_recorded("blast", waiting_polls=0), {NCBI_BLAST_URL: "https://relay.example.test/Blast.cgi"})
call("load_text", filename=Path(path).name, text=Path(path).read_text(encoding="utf-8"))
call("select_record", index=0)
options = call("blast_options")
submitted = call("blast_submit", source={"record": 0}, program=program, database=database, consent=True,
                 parameters={"evalue": options["defaults"]["evalue"], "max_target_seqs": options["defaults"]["max_target_seqs"]})
view = call("blast_collect", rid=submitted["rid"])
holder = view["data"]["ranked_hits"]
hits = list(holder["first"])
while len(hits) < holder["total"]:
    hits += call("page", result_id=view["result_id"], field="ranked_hits", offset=len(hits), limit=100)["items"]
evidence = view["data"]["evidence_profile"]["first"]
detail = call("blast_hit", result_id=view["result_id"], rank=1)

def export(fmt):
    reply = call("blast_export", result_id=view["result_id"], fmt=fmt)
    text = reply["text"]["first"]
    while len(text) < reply["text"]["total"]:
        text += call("text_window", result_id=reply["text_result_id"], field="text", start=len(text), length=20000)["text"]
    return text

selftest = call("blast_self_test")
call("blast_resume_rid", rid=expired, consent=True)
unknown = call("blast_status", rid=expired)
net_transport.uninstall_transport()
print(json.dumps({
    "rid": submitted["rid"], "rtoe": submitted["rtoe"], "options": options, "query": view["data"]["query"],
    "metadata": view["data"]["metadata"], "summary": view["data"]["summary"], "limitations": view["limitations"],
    "hits": [{
        "accession": h["accession"], "identity": f"{h['best_identity_percent']:.2f}%", "coverage": f"{h['best_coverage_percent']:.2f}%",
        "evalue": h["best_evalue_text"], "bit_score": f"{h['best_bit_score']:.2f}", "band": evidence[i]["evidence_band"],
    } for i, h in enumerate(hits)],
    "detail": {"definition": detail["hit"]["definition"], "alignments": [a["text"] for a in detail["alignments"]], "taxonomy_source": detail["taxonomy_source"]},
    "csv": export("csv"), "txt": export("txt"), "json": export("json"),
    "selftest": selftest, "unknown_status": unknown["status"], "unknown_message": unknown["message"],
}))
`,
    fasta, program, database, expiredRid,
  );
}
