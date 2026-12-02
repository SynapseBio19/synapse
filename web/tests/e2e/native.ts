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
    cwd: REPO_ROOT, env: { ...process.env, PYTHONIOENCODING: "utf-8" }, encoding: "utf-8", timeout: 120_000,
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
