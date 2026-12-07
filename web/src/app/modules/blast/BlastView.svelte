<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The BLAST module: the terminal's "BLAST search" menu, NCBI remote searches only, through the relay. The search is
  // sent only after the user confirms it in a dialog; the job loop (state/blast.svelte.ts) does all the waiting; the
  // hits, evidence, taxonomy, comparison, report and exports are the engine's.
  import { untrack } from "svelte";
  import ModuleFrame from "../../components/ModuleFrame.svelte";
  import Notice from "../../components/Notice.svelte";
  import { blast } from "../../state/blast.svelte";
  import { session } from "../../state/session.svelte";
  import { downloadText } from "../shared/download";
  import {
    BLAST_TABS, buttonOf, EXPORTS, resumeQuestion, TERMINAL_ONLY, type BlastTab, type EvidenceItem, type ExportFormat,
    type RankedHit, type SelfTestData,
  } from "./blastFormat";
  import BlastForm from "./BlastForm.svelte";
  import CompareRuns from "./CompareRuns.svelte";
  import ConsentDialog from "./ConsentDialog.svelte";
  import EvidenceProfile from "./EvidenceProfile.svelte";
  import HitDetail from "./HitDetail.svelte";
  import HitTable from "./HitTable.svelte";
  import JobStatus from "./JobStatus.svelte";
  import TaxonomyOverview from "./TaxonomyOverview.svelte";

  const uid = $props.id();
  let tab = $state<BlastTab>("search");
  let rank = $state(1);
  const options = $derived(blast.options);
  const relay = $derived(options?.relay_configured === true);
  const texts = $derived(options?.texts ?? {});
  const result = $derived(blast.result);

  // The tables and phrases of the engine, read once.
  $effect(() => {
    untrack(() => void blast.loadOptions());
  });

  // ---- the ranked hits and the evidence profile: the view's first window, then the rest with `page` -------------------
  let hits = $state.raw<RankedHit[]>([]);
  let evidence = $state.raw<EvidenceItem[]>([]);
  let hitTotal = $state(0);
  let readFor = "";
  let pageError = $state("");
  const pageFailed = (error: unknown) => {
    pageError = `The rest of the list could not be read: ${error instanceof Error ? error.message : String(error)}`;
  };

  async function readAll<T>(resultId: string, field: string, holder: { total: number; first: T[] }): Promise<T[]> {
    const items = [...holder.first];
    while (items.length < holder.total) {
      const window = await session.rawCall<{ items: T[]; total: number }>("page", { result_id: resultId, field, offset: items.length, limit: 100 });
      if (window.items.length === 0) break;
      items.push(...window.items);
    }
    return items;
  }

  $effect(() => {
    const current = result;
    untrack(() => {
      if (!current) {
        hits = [];
        evidence = [];
        hitTotal = 0;
        readFor = "";
        return;
      }
      if (readFor === current.result_id) return;
      readFor = current.result_id;
      const data = current.data as {
        ranked_hits: { total: number; first: RankedHit[] }; evidence_profile: { total: number; first: EvidenceItem[] };
      };
      hitTotal = data.ranked_hits.total;
      hits = data.ranked_hits.first;
      evidence = data.evidence_profile.first;
      rank = 1;
      tab = "summary";
      reportText = null;
      pageError = "";
      void readAll(current.result_id, "ranked_hits", data.ranked_hits).then((all) => { if (readFor === current.result_id) hits = all; }).catch(pageFailed);
      void readAll(current.result_id, "evidence_profile", data.evidence_profile).then((all) => { if (readFor === current.result_id) evidence = all; }).catch(pageFailed);
    });
  });

  // ---- resume by request ID ----------------------------------------------------------------------------------------
  let ridText = $state("");
  let resumeAsked = $state(false);
  const ridValue = $derived(ridText.trim());

  async function resume() {
    resumeAsked = false;
    const rid = ridValue;
    await blast.resumeRid(rid, true);
    if (!blast.error) {
      ridText = "";
      tab = "search";
    }
  }

  // ---- exports, report, self-test ---------------------------------------------------------------------------------
  let exporting = $state<string | null>(null);
  let exportError = $state("");
  let reportText = $state<string | null>(null);
  let reportError = $state("");
  let selfTest = $state.raw<SelfTestData | null>(null);
  let selfTestError = $state("");
  let selfTestRunning = $state(false);

  /** The engine's export of the result as the windows it is read in; null when a window failed. */
  async function exportParts(fmt: ExportFormat): Promise<{ filename: string; parts: string[] } | null> {
    if (!result) return null;
    const reply = await session.rawCall<{ filename: string; text_result_id: string; text: { total: number; first: string } }>(
      "blast_export", { result_id: result.result_id, fmt },
    );
    const parts = await session.readParts(reply);
    return parts === null ? null : { filename: reply.filename, parts };
  }

  async function download(fmt: ExportFormat) {
    exporting = fmt;
    exportError = "";
    try {
      const file = await exportParts(fmt);
      if (file === null) exportError = "The export could not be read completely.";
      else downloadText(file.filename, file.parts, EXPORTS.find((item) => item.fmt === fmt)?.mime ?? "text/plain");
    } catch (error) {
      exportError = error instanceof Error ? error.message : String(error);
    } finally {
      exporting = null;
    }
  }

  async function showReport() {
    reportError = "";
    try {
      const file = await exportParts("txt");
      if (file === null) reportError = "The report could not be read completely.";
      else reportText = file.parts.join("");
    } catch (error) {
      reportError = error instanceof Error ? error.message : String(error);
    }
  }

  async function runSelfTest() {
    selfTestRunning = true;
    selfTestError = "";
    try {
      selfTest = await session.rawCall<SelfTestData>("blast_self_test");
    } catch (error) {
      selfTestError = error instanceof Error ? error.message : String(error);
    } finally {
      selfTestRunning = false;
    }
  }
</script>

<h1 class="module">BLAST (NCBI)</h1>
{#if options && !relay}
  <Notice level="note" text={texts.no_relay ?? ""} />
{/if}
{#if blast.error && tab !== "search"}<Notice level="error" text={blast.error} />{/if}
{#if pageError}<Notice level="error" text={pageError} />{/if}
<JobStatus />

<ModuleFrame
  tabs={BLAST_TABS} open={BLAST_TABS.map((t) => t.id)} current={tab}
  onTab={(id) => (tab = id as BlastTab)} status={result ? "done" : "idle"} view={result} onRunAgain={() => undefined}
>
  {#snippet body(id)}
    {#if id === "search"}
      {#if options && !relay}
        <p class="muted">Searching NCBI needs the relay of this web app. Programs and databases are listed under Supported Programs &amp; Databases.</p>
      {:else}
        <BlastForm />
      {/if}
    {:else if id === "resume"}
      {#if options && !relay}
        <p class="muted">Searching NCBI needs the relay of this web app.</p>
      {:else}
        <form
          class="card" aria-label="Resume a BLAST search" novalidate
          onsubmit={(event) => { event.preventDefault(); if (ridValue) resumeAsked = true; }}
        >
          <p class="help wide">{texts.resume_notice ?? ""}</p>
          <div class="field">
            <label for="{uid}-rid">Request ID (RID)</label>
            <input id="{uid}-rid" type="text" bind:value={ridText} autocomplete="off" spellcheck="false" />
          </div>
          <div class="actions">
            <button type="submit" class="btn primary" disabled={ridValue === ""}>Resume search</button>
          </div>
          {#if blast.error}<Notice level="error" text={blast.error} />{/if}
        </form>
        {#if resumeAsked}
          <ConsentDialog
            title="Resume this search?" text={resumeQuestion(texts.resume_question ?? "", ridValue)} confirmLabel="Contact NCBI"
            onConfirm={() => void resume()} onCancel={() => (resumeAsked = false)}
          />
        {/if}
      {/if}
    {:else if id === "programs"}
      <section aria-label="BLAST programs">
        <h2>BLAST programs</h2>
        <table class="plain" aria-label="Programs">
          <thead><tr><th scope="col">Program</th><th scope="col">Query</th><th scope="col">Database</th><th scope="col">Description</th></tr></thead>
          <tbody>
            {#each options?.programs ?? [] as program (program.name)}
              <tr><th scope="row">{program.name.toUpperCase()}</th><td>{program.query_type}</td><td>{program.database_type}</td><td>{program.description}</td></tr>
            {/each}
          </tbody>
        </table>
        <h2>Remote databases</h2>
        <table class="plain" aria-label="Remote databases">
          <thead><tr><th scope="col">Database</th><th scope="col">Type</th><th scope="col">Description</th></tr></thead>
          <tbody>
            {#each options?.remote_databases ?? [] as database (database.name)}
              <tr><th scope="row">{database.name}</th><td>{database.type}</td><td>{database.description}</td></tr>
            {/each}
          </tbody>
        </table>
      </section>
    {:else if id === "selftest"}
      <p class="help">The engine's own checks; none of them uses the network.</p>
      <button type="button" class="btn" disabled={selfTestRunning} onclick={() => void runSelfTest()}>Run BLAST Self-Test</button>
      {#if selfTestError}<Notice level="error" text={selfTestError} />{/if}
      {#if selfTest}
        <p class="help" data-testid="selftest-total">{selfTest.passed} of {selfTest.total} checks passed</p>
        <ul class="checks" aria-label="Self-test checks" data-testid="selftest">
          {#each selfTest.tests as check (check.name)}
            <li class={check.passed ? "pass" : "fail"}><b>{check.passed ? "PASS" : "FAIL"}</b> {check.name}{check.detail ? `: ${check.detail}` : ""}</li>
          {/each}
        </ul>
      {/if}
    {:else if !result}
      <p class="muted">No BLAST result yet. Run a search, or resume one by its request ID; nothing is sent until you confirm it.</p>
    {:else if id === "summary"}
      <HitTable {result} {hits} total={hitTotal} {evidence} {texts} onOpen={(n) => { rank = n; tab = "detail"; }} />
    {:else if id === "detail"}
      <HitDetail resultId={result.result_id} count={hitTotal} {rank} onRank={(n) => (rank = n)} none={texts.no_hits_available ?? ""} />
    {:else if id === "evidence"}
      <EvidenceProfile items={evidence} total={hitTotal} none={texts.no_hits_available ?? ""} />
    {:else if id === "taxonomy"}
      <TaxonomyOverview resultId={result.result_id} {texts} />
    {:else if id === "compare"}
      <CompareRuns resultId={result.result_id} {texts} />
    {:else if id === "export"}
      <div class="exports" role="group" aria-label="Export the result">
        <span>Export:</span>
        {#each EXPORTS as format (format.fmt)}
          <button type="button" class="btn" disabled={exporting !== null} onclick={() => void download(format.fmt)}>{format.label}</button>
        {/each}
      </div>
      {#if exportError}<Notice level="error" text={exportError} />{/if}
    {:else if id === "report"}
      <button type="button" class="btn" onclick={() => void showReport()}>Show the full report</button>
      {#if reportError}<Notice level="error" text={reportError} />{/if}
      {#if reportText !== null}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <pre class="report" role="region" tabindex="0" aria-label="Full BLAST report" data-testid="blast-report">{reportText}</pre>
      {/if}
    {/if}
  {/snippet}
</ModuleFrame>

<section class="terminal" aria-label="In the terminal version">
  <h2>In the terminal version</h2>
  <p>Local searches need BLAST+ and databases on disk, which a browser does not have.</p>
  <ul>{#each TERMINAL_ONLY as entry}<li>{entry}</li>{/each}</ul>
</section>

<style>
  .module { font-size: 20px; margin: 0 0 12px; }
  .muted { color: var(--muted); margin: 0; }
  h2 { font-size: 15px; margin: 12px 0 6px; }
  .help { margin: 0 0 8px; font-size: 12px; color: var(--muted); }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); max-width: 60rem; }
  .card .wide { flex: 1 1 100%; margin: 0; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  input[type="text"] { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; }
  input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .card :global(.notice) { flex: 1 1 100%; margin: 0; }
  .plain { border-collapse: collapse; font-size: 13px; }
  .plain th, .plain td { text-align: left; padding: 3px 16px 3px 0; font-weight: normal; vertical-align: top; }
  .plain thead th { color: var(--muted); border-bottom: 1px solid var(--line); }
  .checks { margin: 0; padding-left: 18px; font-size: 13px; }
  .checks .fail b { color: var(--red); }
  .checks .pass b { color: var(--green, var(--cyan)); }
  .exports { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; font-size: 13px; color: var(--muted); }
  .report { margin: 8px 0 0; padding: 8px 10px; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; font-size: 12px; overflow: auto; max-height: 60vh; }
  .report:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .terminal { margin-top: 18px; font-size: 13px; color: var(--muted); max-width: 46rem; }
  .terminal h2 { color: var(--text); }
  .terminal p { margin: 0 0 4px; }
  .terminal ul { margin: 0; padding-left: 18px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; padding: 6px 12px; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
