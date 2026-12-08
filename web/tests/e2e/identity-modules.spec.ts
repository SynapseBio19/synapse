// SPDX-License-Identifier: AGPL-3.0-or-later
// The browser computes exactly what the native engine computes, module by module: each case runs on the same input
// natively (web/engine/identity/native_digests.py, through tests/e2e/native.ts) and in the browser's engine, and the
// SHA-256 of the canonical JSON of the complete AnalysisResult (without created_at and python_version, the spike's
// method) must be equal. A case that differs is a failure to investigate, never one to adjust.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { nativeEngine, renderedMenuPair } from "./native";
import { startRelay, startStandins, type Relay, type Standins } from "./net-standins";

const PUC19_PATH = fileURLToPath(new URL("../../../data/examples/pUC19.fasta", import.meta.url));

// The native engine runs the identity script; its digests are the expected values of every case.
function nativeDigests(pucPath: string, pairPath: string): Record<string, string> {
  return nativeEngine(
    `
import json, runpy, sys
module = runpy.run_path("web/engine/identity/native_digests.py")
print(json.dumps(module["digests"](sys.argv[1], sys.argv[2])))
`,
    pucPath, pairPath,
  );
}

const DNA_PATH = fileURLToPath(new URL("../../../data/examples/dna.fasta", import.meta.url));
const VARIANTS_PATH = fileURLToPath(new URL("../../../analyses/test_variants.vcf", import.meta.url));
const SECOND_VCF_PATH = fileURLToPath(new URL("../../../analyses/test_export.vcf", import.meta.url));

// The digests of the mutation, variant, CRISPR, export and report cases (native_digests.digests_more).
function nativeMoreDigests(): Record<string, string> {
  return nativeEngine(
    `
import json, runpy, sys
module = runpy.run_path("web/engine/identity/native_digests.py")
print(json.dumps(module["digests_more"](*sys.argv[1:5])))
`,
    DNA_PATH, VARIANTS_PATH, SECOND_VCF_PATH, PUC19_PATH,
  );
}

// The digests of the literature and BLAST cases over the recorded responses (native_digests.digests_network).
function nativeNetworkDigests(): Record<string, string> {
  return nativeEngine(
    `
import json, runpy, sys
module = runpy.run_path("web/engine/identity/native_digests.py")
print(json.dumps(module["digests_network"](sys.argv[1])))
`,
    PUC19_PATH,
  );
}

const tempDirs: string[] = [];
test.afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test("every new module's result in the browser has the digest of the native result", async ({ page }) => {
  test.setTimeout(420_000);
  const puc19 = readFileSync(PUC19_PATH, "utf-8");
  const { vector, insert } = renderedMenuPair();
  const pair = `>vec\n${vector}\n>ins\n${insert}\n`;
  const dir = mkdtempSync(join(tmpdir(), "synapse-identity-"));
  tempDirs.push(dir);
  const pairPath = join(dir, "pair.fasta");
  writeFileSync(pairPath, pair);
  const native = nativeDigests(PUC19_PATH, pairPath);

  await page.goto("/app?test=1");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 60_000 });

  const browser = await page.evaluate(async ({ puc19, pair }) => {
    const engine = (window as any).__engine;
    const out: Record<string, any> = {};
    // Runs one bridge call and records the digest of the exact AnalysisResult the engine returned for it.
    const run = async (key: string, fn: string, args: object = {}) => {
      const view = await engine.call(fn, args);
      out[key] = await engine.call("result_digest", { result_id: view.result_id });
      return view;
    };
    await engine.call("load_text", { filename: "pUC19.fasta", text: puc19 }); // record 0
    await engine.call("load_text", { filename: "pair.fasta", text: pair }); // records 1 (vector) and 2 (insert)
    await engine.call("select_record", { index: 0 });

    await run("motif", "run_motif", { pattern: "GAATTC", both_strands: true });
    const orfs = await run("orfs", "run_orfs", { genetic_code: 11 });
    // The whole record first (no ORF selected), then the selected ORF 1.
    await run("rna_whole", "run_rna");
    await run("rna_structure_whole", "run_rna_structure");
    await engine.call("select_orf", { key: orfs.data.orfs[0].key });
    await run("rna_orf", "run_rna");
    await run("rna_structure_orf", "run_rna_structure");
    await run("protein_orf1", "run_protein");

    await run("digest_circular", "run_digest", { enzymes: ["EcoRI", "HindIII"], topology: "circular" });
    await run("restriction_analysis", "run_restriction_analysis", { enzymes: ["EcoRI", "HindIII"], topology: "circular" });

    await run("cloning_planner", "run_cloning", { vector_index: 1, insert_index: 2, top_n: 5 });
    await run("cloning_design", "run_cloning_design", { vector_index: 1, insert_index: 2, vector_enzyme: "EcoRI", insert_enzyme: "EcoRI" });
    await run("cloning_evaluation", "run_cloning_evaluation", {
      vector_index: 1, insert_index: 2, vector_left: "EcoRI", vector_right: "BamHI", insert_left: "EcoRI", insert_right: "BamHI",
    });

    const pairs = await run("primers_380_480", "run_primers", { target_start: 380, target_end: 480 });
    const none = await run("primers_396_447", "run_primers", { target_start: 396, target_end: 447 });
    const sites = await engine.call("primer_sites", { enzyme: "EcoRI" });
    await run("primers_site", "run_primers_site", { enzyme: "EcoRI", site_start: sites.sites[0].site_start });
    const forward = pairs.data.ranked_pairs.first[0].pair.forward.sequence;
    await run("primer_single", "analyze_primer", { sequence: forward });
    out._forward_primer = forward;
    out._pairs_396_447 = none.data.ranked_pairs.total;
    return out;
  }, { puc19, pair });

  // R20: the target 396-447 has no pair; both sides digest that empty design.
  expect(browser._pairs_396_447).toBe(0);
  // The single primer is the first pair's forward primer, on both sides.
  expect(browser._forward_primer).toBe(native._forward_primer);

  const cases = Object.keys(native).filter((key) => !key.startsWith("_"));
  expect(cases.length).toBe(16);
  expect(Object.keys(browser).filter((key) => !key.startsWith("_")).sort()).toEqual([...cases].sort());
  for (const key of cases) {
    // Soft: one failing case does not hide the others.
    expect.soft(browser[key], `digest of ${key}`).toBe(native[key]);
  }
});

test("mutation, variants, CRISPR, exports and the session report in the browser equal the native ones", async ({ page }) => {
  test.setTimeout(420_000);
  const native = nativeMoreDigests();
  const texts = {
    dna: readFileSync(DNA_PATH, "utf-8"),
    variants: readFileSync(VARIANTS_PATH, "utf-8"),
    second: readFileSync(SECOND_VCF_PATH, "utf-8"),
    puc19: readFileSync(PUC19_PATH, "utf-8"),
  };

  await page.goto("/app?test=1");
  await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 60_000 });

  const browser = await page.evaluate(async (texts) => {
    const engine = (window as any).__engine;
    const out: Record<string, string> = {};
    const sha256 = async (text: string) => {
      const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
      return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    };
    // A file text stays in the worker: the reply holds its first window, the rest is read through `text_window`.
    const readText = async (reply: { text_result_id: string; text: { total: number; first: string } }) => {
      const points = (value: string) => Array.from(value).length; // the bridge counts code points
      let text = reply.text.first;
      let length = points(text);
      while (length < reply.text.total) {
        const next = await engine.call("text_window", { result_id: reply.text_result_id, field: "text", start: length, length: 20000 });
        text += next.text;
        length += points(next.text);
      }
      return text;
    };
    const run = async (key: string, fn: string, args: object = {}) => {
      const view = await engine.call(fn, args);
      out[key] = await engine.call("result_digest", { result_id: view.result_id });
      return view;
    };
    // dna.fasta: records 0..13; the 1st and 3rd are compared, the first is the selected record.
    await engine.call("load_text", { filename: "dna.fasta", text: texts.dna });
    await engine.call("select_record", { index: 0 });
    await run("mutation", "run_mutation", { reference_index: 0, variant_index: 2 });
    await run("coding", "run_coding");

    const analysis = await engine.call("variants_load", { filename: "test_variants.vcf", text: texts.variants });
    out.variants_analysis = await engine.call("result_digest", { result_id: analysis.result_id });
    const compared = await engine.call("variants_compare", { filename: "test_export.vcf", text: texts.second });
    out.variants_comparison = await engine.call("result_digest", { result_id: compared.comparison.result_id });
    for (const fmt of ["vcf", "tsv"]) {
      const exported = await engine.call("variants_export", { fmt });
      out[`export_${fmt}`] = await sha256(await readText(exported));
    }

    // pUC19 is the record after dna.fasta's 14.
    const loaded = await engine.call("load_text", { filename: "pUC19.fasta", text: texts.puc19 });
    const puc = loaded.records[loaded.records.length - 1].index;
    await engine.call("select_record", { index: puc });
    await run("crispr_spcas9", "run_crispr", { system: "SpCas9" });

    // The Reports tests' tutorial on a fresh pipeline (selecting the record again drops the results).
    await engine.call("select_record", { index: puc });
    await engine.call("run_overview");
    const orfs = await engine.call("run_orfs", { genetic_code: 11 });
    await engine.call("select_orf", { key: orfs.data.orfs[0].key });
    await engine.call("run_rna");
    await engine.call("run_protein");
    await engine.call("run_digest", { enzymes: ["EcoRI", "HindIII"] });
    await engine.call("run_primers", { target_start: 380, target_end: 480 });
    const report = await engine.call("session_report", { fmt: "json" });
    out.session_report = await engine.call("report_text_digest", { text: await readText(report) });
    return out;
  }, texts);

  const cases = Object.keys(native);
  expect(cases.length).toBe(8);
  expect(Object.keys(browser).sort()).toEqual([...cases].sort());
  for (const key of cases) {
    expect.soft(browser[key], `digest of ${key}`).toBe(native[key]);
  }
});

// The network cases need the stand-ins (fixed ports): the Playwright project "identity-network" runs them after the
// literature and BLAST specs, never in parallel with them (the title tag is the project's `grep`).
test.describe("@network", () => {
  let standins: Standins;
  let relay: Relay;
  test.beforeAll(async () => {
    standins = await startStandins({ waitingPolls: 0 });
  });
  test.afterAll(async () => {
    await standins.close();
  });
  test.beforeEach(async () => {
    standins.resetNcbi();
    relay = await startRelay();
  });
  test.afterEach(async () => {
    await relay.close();
  });

  test("literature and BLAST results, exports and the report after a collect in the browser equal the native ones", async ({ page }) => {
    test.setTimeout(420_000);
    const native = nativeNetworkDigests();
    const puc19 = readFileSync(PUC19_PATH, "utf-8");
    await page.goto("/app?test=1");
    await expect(page.locator('[data-testid="engine-status"]')).toHaveText("ready", { timeout: 60_000 });

    // Both reads below are the page's own: a file text stays in its worker and is read window by window.
    const reader = `
      const points = (value) => Array.from(value).length; // the bridge counts code points
      window.__readText = async (client, reply) => {
        let text = reply.text.first;
        let length = points(text);
        while (length < reply.text.total) {
          const next = await client.call("text_window", { result_id: reply.text_result_id, field: "text", start: length, length: 20000 });
          text += next.text;
          length += points(next.text);
        }
        return text;
      };`;
    await page.evaluate(reader);

    const browser: Record<string, string> = await page.evaluate(async (puc19) => {
      const engine = (window as any).__engine;
      const network = (window as any).__network;
      const read = (window as any).__readText;
      const out: Record<string, string> = {};
      await engine.call("load_text", { filename: "pUC19.fasta", text: puc19 });
      await engine.call("select_record", { index: 0 });
      // The search runs in the network worker (no record there), with the record's context from the analysis worker.
      const context = await engine.call("literature_context");
      const view = await network.call("literature_search", { query: "pUC19 cloning vector", consent: true, context });
      // Not vacuous: an empty result would equal an empty native one.
      if (!(view.data.run.articles.total > 0)) throw new Error("the literature search found no article");
      out.literature_search = await network.call("result_digest", { result_id: view.result_id });
      for (const fmt of ["json", "csv", "txt", "ris", "bib"]) {
        const exported = await network.call("literature_export", { result_id: view.result_id, fmt });
        out[`literature_export_${fmt}`] = await engine.call("export_text_digest", { text: await read(network, exported) });
      }
      return out;
    }, puc19);

    // BLAST: the bridge runs in the analysis worker and reaches NCBI's stand-in through the relay. The relay has its
    // own clock: each wait below moves it (the page's own time is not involved, no job loop runs here).
    const submitted: { rid: string } = await page.evaluate(async () => {
      const engine = (window as any).__engine;
      const defaults = (await engine.call("blast_options")).defaults;
      return engine.call("blast_submit", {
        source: { record: 0 }, program: "blastn", database: "refseq_genomic", consent: true,
        parameters: { evalue: defaults.evalue, max_target_seqs: defaults.max_target_seqs },
      });
    });
    expect(submitted.rid).toBeTruthy();
    let ready = false;
    for (let attempt = 0; attempt < 10 && !ready; attempt++) {
      await relay.advance(65_000);
      const reply: { status?: string } = await page.evaluate((rid) => (window as any).__engine.call("blast_status", { rid }), submitted.rid);
      ready = reply.status === "READY";
    }
    expect(ready).toBe(true);
    const blast: Record<string, string> = await page.evaluate(async (rid) => {
      const engine = (window as any).__engine;
      const read = (window as any).__readText;
      const out: Record<string, string> = {};
      const view = await engine.call("blast_collect", { rid });
      if (!(view.data.ranked_hits.total > 0)) throw new Error("the BLAST run has no hit");
      out.blast_run = await engine.call("result_digest", { result_id: view.result_id });
      for (const fmt of ["json", "csv", "txt"]) {
        const exported = await engine.call("blast_export", { result_id: view.result_id, fmt });
        out[`blast_export_${fmt}`] = await engine.call("export_text_digest", { text: await read(engine, exported) });
      }
      const report = await engine.call("session_report", { fmt: "json" });
      out.blast_session_report = await engine.call("report_text_digest", { text: await read(engine, report) });
      return out;
    }, submitted.rid);
    Object.assign(browser, blast);

    const cases = Object.keys(native);
    expect(cases.length).toBe(11);
    expect(Object.keys(browser).sort()).toEqual([...cases].sort());
    for (const key of cases) {
      expect.soft(browser[key], `digest of ${key}`).toBe(native[key]);
    }
  });
});
