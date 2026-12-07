// SPDX-License-Identifier: AGPL-3.0-or-later
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildProjectFile,
  parseProjectFile,
  projectFileName,
  sha256Hex,
  type BlastJob,
  type SessionState,
} from "../../src/app/persistence/projectFile";

const state: SessionState = {
  records: [
    { filename: "pUC19.fasta", text: ">pUC19\nACGTACGT\n" },
    { filename: "b.fasta", text: ">b\nGGCC\n" },
  ],
  selected_record: 0,
  selected_orf_key: "--3:1625-2485",
  params: { orfs: { genetic_code: 11 } },
  declared: { "1": "DNA" },
};
const meta = {
  synapseVersion: "0.2.0.dev0",
  savedAt: "2026-11-26T10:00:00.000Z",
  results: [
    { module: "orfs", parameters: { genetic_code: 11 }, input_sha256: "abc", synapse_version: "0.2.0.dev0" },
  ],
};

describe("project file", () => {
  it("round-trips build to parse without notices", async () => {
    const file = await buildProjectFile(state, meta);
    expect(file.format).toBe("synapse-project");
    expect(file.schema_version).toBe(1);
    expect(file.saved_at).toBe(meta.savedAt);
    expect(file.records[0].sha256).toBe(await sha256Hex(state.records[0].text));
    expect(file.session).toEqual({
      selected_record: 0,
      selected_orf_key: "--3:1625-2485",
      params: { orfs: { genetic_code: 11 } },
      declared: { "1": "DNA" },
    });
    expect(file.results).toEqual(meta.results);
    const parsed = await parseProjectFile(JSON.stringify(file), "0.2.0.dev0");
    expect(parsed.state).toEqual(state);
    expect(parsed.notices).toEqual([]);
  });

  it("round-trips a session with a variant set and keeps older files (without one) valid", async () => {
    const log = [
      { op: "variants_load", args: { filename: "a.vcf", text: "##fileformat=VCFv4.3\n", split_multiallelic: true } },
      { op: "variants_normalize", args: { contig: null } },
    ];
    const schema = JSON.parse(readFileSync("../docs/superpowers/specs/project-file.schema.json", "utf8"));
    const withSet = await buildProjectFile({ ...state, variant_set: { log } }, meta);
    expect(withSet.session.variant_set).toEqual({ log });
    expect(validate(schema, withSet, schema)).toEqual([]);
    const parsed = await parseProjectFile(JSON.stringify(withSet), "0.2.0.dev0");
    expect(parsed.state).toEqual({ ...state, variant_set: { log } });
    expect(parsed.notices).toEqual([]);
    // The record-selection epoch of the steps and of the session survives a save and an open.
    const epochs = { log: log.map((step) => ({ ...step, epoch: 3 })), epoch: 5 };
    const withEpochs = await buildProjectFile({ ...state, variant_set: epochs }, meta);
    expect(validate(schema, withEpochs, schema)).toEqual([]);
    expect((await parseProjectFile(JSON.stringify(withEpochs), "0.2.0.dev0")).state.variant_set).toEqual(epochs);
    // A file written before the variant set existed has no such key and opens as it did.
    const without = await buildProjectFile(state, meta);
    expect("variant_set" in without.session).toBe(false);
    const older = await parseProjectFile(JSON.stringify(without), "0.2.0.dev0");
    expect("variant_set" in older.state).toBe(false);
    expect(older.state).toEqual(state);
  });

  it("refuses a damaged variant set, naming the field", async () => {
    const good = await buildProjectFile({ ...state, variant_set: { log: [] } }, meta);
    for (const bad of [[], { log: "x" }, { log: [1] }, { log: [{ op: 7, args: {} }] }, { log: [{ op: "a", args: [] }] }]) {
      const f = JSON.parse(JSON.stringify(good));
      f.session.variant_set = bad;
      const attempt = parseProjectFile(JSON.stringify(f));
      await expect(attempt).rejects.toThrow("session.variant_set");
      await expect(attempt).rejects.toThrow("damaged");
    }
  });

  it("round-trips the BLAST jobs and keeps older files (without them) valid", async () => {
    const jobs: BlastJob[] = [
      {
        rid: "HDHFY8D5014", program: "blastn", database: "refseq_genomic", query_name: "lacZ_fragment",
        query_sha256: "ab".repeat(32), submitted_at: "2026-12-01T10:00:00+00:00", rtoe: 67, state: "WAITING",
        next_check_at: 1_764_583_267_000, message: "", parameters: { evalue: 10, max_target_seqs: 5, word_size: null },
        source: { record: 0 },
      },
      {
        rid: "RESUMED_1", program: null, database: null, query_name: null, query_sha256: null, submitted_at: null,
        rtoe: null, state: "ERROR", next_check_at: null, message: "NCBI said no.", parameters: null, source: null,
      },
    ];
    const schema = JSON.parse(readFileSync("../docs/superpowers/specs/project-file.schema.json", "utf8"));
    const withJobs = await buildProjectFile({ ...state, blast_jobs: jobs }, meta);
    expect(withJobs.session.blast_jobs).toEqual(jobs);
    expect(validate(schema, withJobs, schema)).toEqual([]);
    const parsed = await parseProjectFile(JSON.stringify(withJobs), "0.2.0.dev0");
    expect(parsed.state).toEqual({ ...state, blast_jobs: jobs });
    expect(parsed.notices).toEqual([]);
    const without = await buildProjectFile(state, meta);
    expect("blast_jobs" in without.session).toBe(false);
    const older = await parseProjectFile(JSON.stringify(without), "0.2.0.dev0");
    expect("blast_jobs" in older.state).toBe(false);
    expect(older.state).toEqual(state);
  });

  it("refuses damaged BLAST jobs, naming the field", async () => {
    const good = await buildProjectFile({ ...state, blast_jobs: [] }, meta);
    for (const bad of ["x", {}, [1], [{ state: "WAITING" }], [{ rid: "a b", state: "WAITING" }], [{ rid: "A1", state: "DANCING" }]]) {
      const f = JSON.parse(JSON.stringify(good));
      f.session.blast_jobs = bad;
      const attempt = parseProjectFile(JSON.stringify(f));
      await expect(attempt).rejects.toThrow("session.blast_jobs");
      await expect(attempt).rejects.toThrow("damaged");
    }
  });

  it("hashes the UTF-8 text with SHA-256", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("refuses a newer schema with the exact message", async () => {
    const file = { ...(await buildProjectFile(state, meta)), schema_version: 2 };
    await expect(parseProjectFile(JSON.stringify(file))).rejects.toThrow(
      "This project file was written by a newer version of Synapse (schema 2). Update Synapse to open it.",
    );
  });

  it("refuses another format and text that is not JSON", async () => {
    const file = { ...(await buildProjectFile(state, meta)), format: "something-else" };
    await expect(parseProjectFile(JSON.stringify(file))).rejects.toThrow("not a Synapse project file");
    await expect(parseProjectFile("not json")).rejects.toThrow("not a Synapse project file");
  });

  it("warns about a record whose text no longer matches, naming it", async () => {
    const file = await buildProjectFile(state, meta);
    file.records[1].text = ">b\nGGCA\n";
    const { notices, state: parsed } = await parseProjectFile(JSON.stringify(file));
    expect(notices).toHaveLength(1);
    expect(notices[0].level).toBe("warning");
    expect(notices[0].text).toContain("b.fasta");
    expect(parsed.records[1].text).toBe(">b\nGGCA\n");
  });

  it("gives a NOTE for another Synapse version", async () => {
    const file = { ...(await buildProjectFile(state, meta)), synapse_version: "0.1.0" };
    const { notices } = await parseProjectFile(JSON.stringify(file), "0.2.0.dev0");
    expect(notices).toEqual([
      {
        level: "note",
        text: "This project was saved with Synapse 0.1.0; this is Synapse 0.2.0.dev0. Results are recomputed from the stored sequences and parameters.",
      },
    ]);
  });

  it("refuses invalid session values before anything is replaced, naming the field", async () => {
    const good = await buildProjectFile(state, meta);
    const bad = (patch: (f: any) => void) => {
      const f = JSON.parse(JSON.stringify(good));
      patch(f);
      return JSON.stringify(f);
    };
    const cases: [(f: any) => void, string][] = [
      [(f) => (f.session.selected_record = 1.5), "session.selected_record"],
      [(f) => (f.session.selected_record = -1), "session.selected_record"],
      [(f) => (f.session.selected_record = "0"), "session.selected_record"],
      [(f) => (f.session.selected_orf_key = 7), "session.selected_orf_key"],
      [(f) => (f.session.params = []), "session.params"],
      [(f) => (f.session.params = { orfs: 5 }), "session.params.orfs"],
      [(f) => (f.session.declared = { x: "DNA" }), "session.declared"],
      [(f) => (f.session.declared = { "0": "LIPID" }), "session.declared"],
      [(f) => (f.session.declared = []), "session.declared"],
    ];
    for (const [patch, field] of cases) {
      const attempt = parseProjectFile(bad(patch));
      await expect(attempt).rejects.toThrow(field);
      await expect(attempt).rejects.toThrow("damaged");
    }
  });

  it("accepts record indices past the file count: they count records across all files", async () => {
    // One file holding three records: index 2 is its third record, valid although there is one file.
    // The bridge checks the range after loading (an out-of-range index is an input ERROR there).
    const multi: SessionState = {
      records: [{ filename: "three.fasta", text: ">a\nACGT\n>b\nGGCC\n>c\nTTAA\n" }],
      selected_record: 2,
      selected_orf_key: null,
      params: {},
      declared: { "1": "RNA", "2": "DNA" },
    };
    const file = await buildProjectFile(multi, meta);
    const parsed = await parseProjectFile(JSON.stringify(file), "0.2.0.dev0");
    expect(parsed.state).toEqual(multi);
    expect(parsed.notices).toEqual([]);
  });

  it("names the file after the first record", () => {
    expect(projectFileName("pUC19")).toBe("pUC19.synapse.json");
    expect(projectFileName("sp|P1/x y")).toBe("sp_P1_x_y.synapse.json");
    expect(projectFileName("")).toBe("project.synapse.json");
  });

  it("matches the published JSON Schema (structural check)", async () => {
    const schema = JSON.parse(readFileSync("../docs/superpowers/specs/project-file.schema.json", "utf8"));
    const file = await buildProjectFile(state, meta);
    expect(validate(schema, file, schema)).toEqual([]);
    const broken = { ...file, schema_version: "1" } as unknown;
    expect(validate(schema, broken, schema)).not.toEqual([]);
    const { records: _records, ...missing } = file;
    expect(validate(schema, missing, schema)).not.toEqual([]);
  });
});

/** A small structural validator: type, const, required, properties, items, minimum. */
function validate(node: any, value: any, root: any, path = "$"): string[] {
  const errors: string[] = [];
  if (node.$ref) return validate(resolve(root, node.$ref), value, root, path);
  const kind =
    value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
  const types = node.type === undefined ? null : Array.isArray(node.type) ? node.type : [node.type];
  if (types && !types.some((t: string) => t === kind || (t === "number" && kind === "integer")))
    errors.push(`${path}: expected ${types.join("|")}, got ${kind}`);
  if ("const" in node && value !== node.const) errors.push(`${path}: expected ${node.const}`);
  if (node.minimum !== undefined && typeof value === "number" && value < node.minimum)
    errors.push(`${path}: below minimum`);
  if (node.required && kind === "object")
    for (const key of node.required) if (!(key in value)) errors.push(`${path}.${key}: missing`);
  if (node.properties && kind === "object")
    for (const [key, sub] of Object.entries(node.properties))
      if (key in value) errors.push(...validate(sub, value[key], root, `${path}.${key}`));
  if (node.items && kind === "array")
    value.forEach((item: any, i: number) => errors.push(...validate(node.items, item, root, `${path}[${i}]`)));
  return errors;
}
function resolve(root: any, ref: string): any {
  return ref.replace(/^#\//, "").split("/").reduce((n, k) => n[k], root);
}
