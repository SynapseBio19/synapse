<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The settings of the Cloning Analysis tab: the vector and the insert (any loaded record that is DNA) and the
  // terminal's three analyses. Nothing runs until the user chooses an entry; a result is shown only for the exact
  // settings it ran with (the store compares them and the SHA-256 of both records).
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { session, type RecordInfo } from "../../state/session.svelte";
  import { checkCloningEnzyme, cloningRecordIssue, capitalize, type EnzymeDatabase } from "./restrictionFormat";
  import { CLONING_ENTRIES, cloningState as st, DEFAULT_TOP_N, startCloning, type CloningKind } from "./restrictionState.svelte";

  let { database, busy, failed = false }: { database: EnzymeDatabase | null; busy: boolean; failed?: boolean } = $props();

  /** The page lists at most this many strategies (the terminal sets no limit; it prints them all). */
  const MAX_TOP_N = 100;
  const uid = $props.id();
  let formError: string | null = $state(null);

  const records = $derived(session.records);
  const usable = (record: RecordInfo) => cloningRecordIssue(record) === null;
  const known = (index: number | null) => {
    const record = records.find((r) => r.index === index);
    return record !== undefined && usable(record);
  };
  /** The vector: the chosen record, else the selected record, else the first record that can be one. */
  const vectorIndex = $derived(
    known(st.vector) ? st.vector : known(session.selected?.index ?? null) ? session.selected!.index : (records.find(usable)?.index ?? null),
  );
  /** The insert: the chosen record (the vector is refused on run), else the first usable record that is not the vector. */
  const insertIndex = $derived(
    known(st.insert) ? st.insert : (records.find((r) => usable(r) && r.index !== vectorIndex)?.index ?? null),
  );

  // The defaults become the user's choice, so another selected record does not move them.
  $effect(() => {
    if (st.vector === null && vectorIndex !== null) st.vector = vectorIndex;
    else if (st.insert === null && insertIndex !== null) st.insert = insertIndex;
  });

  const label = (record: RecordInfo) => {
    const issue = cloningRecordIssue(record);
    const unit = record.alphabet === "PROTEIN" ? "aa" : "bp";
    const base = `${record.index + 1}. ${record.identifier} (${formatInt(record.length)} ${unit}, ${capitalize(record.topology)})`;
    return issue ? `${base} - ${issue}` : base;
  };

  /** The settings the form holds for each analysis, as the bridge call takes them. */
  function paramsFor(kind: CloningKind, topN: number): Record<string, unknown> {
    const pair = { vector_index: vectorIndex, insert_index: insertIndex };
    if (kind === "cloning") return { ...pair, top_n: topN };
    if (kind === "cloning_design") return { ...pair, vector_enzyme: st.enzyme.trim(), insert_enzyme: st.enzyme.trim() };
    return {
      ...pair, vector_left: st.vectorLeft.trim(), vector_right: st.vectorRight.trim(),
      insert_left: st.insertLeft.trim(), insert_right: st.insertRight.trim(),
    };
  }

  /** The form differs from the settings of the result on show (the planner's count is chosen by its button). */
  const changed = $derived.by(() => {
    const applied = st.applied[st.kind];
    if (!applied) return false;
    const now = paramsFor(st.kind, 0);
    return Object.keys(now).some((key) => JSON.stringify(now[key]) !== JSON.stringify(applied[key]) && key !== "top_n");
  });

  function pairProblem(): string | null {
    if (vectorIndex === null || insertIndex === null) return "Load at least two DNA records to plan a cloning.";
    if (vectorIndex === insertIndex) return "The insert must be another record than the vector.";
    return null;
  }

  function enzymeProblem(raws: string[]): string | null {
    if (!database) return failed ? "The enzyme list could not be loaded." : "The enzyme list is still loading.";
    const problems = raws.map((raw) => checkCloningEnzyme(raw, database).error).filter((p) => p !== null);
    return problems[0] ?? null;
  }

  function topN(): number | null {
    const raw = st.topN.trim();
    if (raw === "") return DEFAULT_TOP_N;
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= MAX_TOP_N ? n : null;
  }

  function run(kind: CloningKind, count = 0) {
    formError = pairProblem();
    if (!formError && kind === "cloning_design") formError = enzymeProblem([st.enzyme]);
    if (!formError && kind === "cloning_evaluation") {
      formError = enzymeProblem([st.vectorLeft, st.vectorRight, st.insertLeft, st.insertRight]);
      if (!formError && st.vectorLeft.trim() === st.vectorRight.trim()) formError = "The two enzymes must be different.";
      if (!formError && st.insertLeft.trim() === st.insertRight.trim()) formError = "The two enzymes must be different.";
    }
    if (formError) return;
    startCloning(kind, paramsFor(kind, count));
  }

  function best(event: Event) {
    event.preventDefault();
    run("cloning", 1);
  }

  function top() {
    const n = topN();
    if (n === null) {
      formError = `Please enter a number from 1 to ${MAX_TOP_N}.`;
      return;
    }
    run("cloning", n);
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (st.kind === "cloning") best(event);
    else run(st.kind);
  }
</script>

<form class="card settings" aria-label="Cloning settings" novalidate onsubmit={submit}>
  <div class="field">
    <label for="{uid}-vector">Vector</label>
    <select id="{uid}-vector" value={String(vectorIndex ?? "")} onchange={(e) => { st.vector = Number(e.currentTarget.value); formError = null; }}>
      {#each records as record (record.index)}
        <option value={String(record.index)} disabled={!usable(record)}>{label(record)}</option>
      {/each}
    </select>
  </div>
  <div class="field">
    <label for="{uid}-insert">Insert</label>
    <select id="{uid}-insert" value={String(insertIndex ?? "")} onchange={(e) => { st.insert = Number(e.currentTarget.value); formError = null; }}>
      {#each records as record (record.index)}
        <option value={String(record.index)} disabled={!usable(record)}>{label(record)}</option>
      {/each}
    </select>
  </div>

  <fieldset class="entries">
    <legend>Analysis</legend>
    {#each CLONING_ENTRIES as entry (entry.kind)}
      <label><input type="radio" name="{uid}-kind" value={entry.kind} bind:group={st.kind} onchange={() => (formError = null)} /> <span>{entry.label}</span></label>
    {/each}
  </fieldset>

  {#if st.kind === "cloning"}
    <p class="intro">Synapse evaluates the available enzyme architectures and ranks the resulting sequence-level strategies.</p>
    <div class="field">
      <label for="{uid}-topn">Number of strategies to display</label>
      <input id="{uid}-topn" type="text" inputmode="numeric" autocomplete="off" bind:value={st.topN} oninput={() => (formError = null)} aria-describedby="{uid}-topn-help" />
      <span id="{uid}-topn-help" class="help">Default {DEFAULT_TOP_N}.</span>
    </div>
    <button type="button" class="btn primary" disabled={busy} onclick={() => run("cloning", 1)}>Find best strategy</button>
    <button type="button" class="btn" disabled={busy} onclick={top}>Show top strategies</button>
  {:else if st.kind === "cloning_design"}
    <p class="intro">The same restriction enzyme is evaluated for vector and insert.</p>
    <div class="field">
      <label for="{uid}-enzyme">Enzyme</label>
      <input id="{uid}-enzyme" type="text" list="{uid}-enzymes" autocomplete="off" spellcheck="false" bind:value={st.enzyme} oninput={() => (formError = null)} placeholder="EcoRI" />
    </div>
    <button type="submit" class="btn primary" disabled={busy}>Select enzyme</button>
  {:else}
    <p class="intro">Vector and insert are configured independently. The two enzymes of each must be different.</p>
    <div class="field">
      <label for="{uid}-vl">Vector left enzyme</label>
      <input id="{uid}-vl" type="text" list="{uid}-enzymes" autocomplete="off" spellcheck="false" bind:value={st.vectorLeft} oninput={() => (formError = null)} placeholder="EcoRI" />
    </div>
    <div class="field">
      <label for="{uid}-vr">Vector right enzyme</label>
      <input id="{uid}-vr" type="text" list="{uid}-enzymes" autocomplete="off" spellcheck="false" bind:value={st.vectorRight} oninput={() => (formError = null)} placeholder="BamHI" />
    </div>
    <div class="field">
      <label for="{uid}-il">Insert left enzyme</label>
      <input id="{uid}-il" type="text" list="{uid}-enzymes" autocomplete="off" spellcheck="false" bind:value={st.insertLeft} oninput={() => (formError = null)} placeholder="EcoRI" />
    </div>
    <div class="field">
      <label for="{uid}-ir">Insert right enzyme</label>
      <input id="{uid}-ir" type="text" list="{uid}-enzymes" autocomplete="off" spellcheck="false" bind:value={st.insertRight} oninput={() => (formError = null)} placeholder="BamHI" />
    </div>
    <button type="submit" class="btn primary" disabled={busy}>Run analysis</button>
  {/if}
  <datalist id="{uid}-enzymes">
    {#each database?.type_ii ?? [] as entry (entry.name)}<option value={entry.name}></option>{/each}
  </datalist>

  {#if failed && !database}<Notice level="error" text="The enzyme list could not be loaded." />{/if}
  {#if changed}<p class="changed" role="status">Settings changed since the last run. Run again to apply them.</p>{/if}
  {#if formError}<Notice level="error" text={formError} />{/if}
</form>

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
  .settings { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); margin-bottom: 8px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field select, .field input { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; }
  .field select { max-width: 340px; }
  .help { font-size: 12px; }
  .entries { border: 1px solid var(--line); border-radius: 8px; margin: 0; padding: 4px 10px 6px; display: flex; gap: 14px; flex-wrap: wrap; }
  .entries legend { padding: 0 4px; font-size: 12px; }
  .entries label { display: inline-flex; align-items: center; gap: 6px; color: var(--text); }
  .intro { flex: 1 1 100%; margin: 0; }
  select:focus-visible, input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .settings :global(.notice) { margin: 0; padding: 4px 8px; font-size: 12px; flex: 1 1 100%; }
  .changed { margin: 0; font-size: 12px; color: var(--muted); flex: 1 1 100%; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
