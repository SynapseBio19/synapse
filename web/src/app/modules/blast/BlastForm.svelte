<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's "Run BLAST Search" prompts as a form: the query (a loaded record or the selected ORF), the program
  // and the remote database from the engine's tables, E-value, maximum hits and word size with the engine's defaults.
  // "Review and send" opens the consent dialog; nothing is sent until its "Send this query to NCBI".
  import { untrack } from "svelte";
  import Notice from "../../components/Notice.svelte";
  import { NO_QUERY } from "./blastFormat";
  import { blast, type BlastRequest, type BlastSource } from "../../state/blast.svelte";
  import { session } from "../../state/session.svelte";
  import { buttonOf, EVALUE_HELP, NAME_NOTICE, type QueryInfo } from "./blastFormat";
  import ConsentDialog from "./ConsentDialog.svelte";

  const uid = $props.id();
  const options = $derived(blast.options);
  const relay = $derived(options?.relay_configured === true);
  const texts = $derived(options?.texts ?? {});

  let sourceKey = $state("");
  let touched = false;
  let query = $state.raw<QueryInfo | null>(null);
  let queryError = $state("");
  let program = $state("");
  let database = $state("");
  let evalue = $state("");
  let maxHits = $state("");
  let wordSize = $state("");
  let defaultsApplied = false;
  let consentOpen = $state(false);

  const choices = $derived([
    ...(session.selectedOrf ? [{ key: "orf", label: `Selected ORF (${session.selectedOrf.key})` }] : []),
    ...session.records.map((record) => ({
      key: `record:${record.index}`,
      label: `Record ${record.index + 1}: ${record.identifier}`,
    })),
  ]);

  function sourceOf(key: string): BlastSource | null {
    if (key === "orf") return { selected_orf: true };
    if (key.startsWith("record:")) return { record: Number(key.slice(7)) };
    return null;
  }

  // The source follows the selected ORF and record until the user picks one.
  $effect(() => {
    const keys = choices.map((choice) => choice.key);
    const wanted = session.selectedOrf ? "orf" : session.selected ? `record:${session.selected.index}` : (keys[0] ?? "");
    untrack(() => {
      if (!keys.includes(sourceKey) || (!touched && wanted !== sourceKey)) sourceKey = keys.includes(wanted) ? wanted : (keys[0] ?? "");
    });
  });

  $effect(() => {
    void blast.options;
    untrack(() => void blast.loadOptions());
  });

  $effect(() => {
    if (!options || defaultsApplied) return;
    defaultsApplied = true;
    evalue = String(options.defaults.evalue);
    maxHits = String(options.defaults.max_target_seqs);
    wordSize = options.defaults.word_size === null ? "" : String(options.defaults.word_size);
  });

  let token = 0;
  $effect(() => {
    const source = sourceOf(sourceKey);
    void session.selected?.sha256;
    untrack(() => void loadQuery(source));
  });

  async function loadQuery(source: BlastSource | null) {
    const mine = ++token;
    queryError = "";
    if (!source) {
      query = null;
      return;
    }
    try {
      const reply = await session.rawCall<QueryInfo>("blast_query", { source });
      if (mine !== token) return;
      query = reply;
    } catch (error) {
      if (mine !== token) return;
      query = null;
      queryError = error instanceof Error ? error.message : String(error);
    }
  }

  const programs = $derived(options && query ? options.programs.filter((item) => query!.compatible_programs.includes(item.name)) : []);
  const chosenProgram = $derived(programs.find((item) => item.name === program) ?? programs[0]);
  const databases = $derived(options && chosenProgram ? options.remote_databases.filter((item) => item.type === chosenProgram.database_type) : []);
  const chosenDatabase = $derived(databases.find((item) => item.name === database) ?? databases[0]);

  const evalueNumber = $derived(evalue.trim() === "" ? NaN : Number(evalue));
  const maxNumber = $derived(maxHits.trim() === "" ? NaN : Number(maxHits));
  const wordNumber = $derived(wordSize.trim() === "" ? null : Number(wordSize));
  const valid = $derived(
    Number.isFinite(evalueNumber) && Number.isInteger(maxNumber) && maxNumber >= 1 &&
    (wordNumber === null || (Number.isInteger(wordNumber) && wordNumber >= 1)),
  );
  const canSend = $derived(relay && !!query && !!chosenProgram && !!chosenDatabase && valid && !blast.starting);

  function request(): BlastRequest | null {
    const source = sourceOf(sourceKey);
    if (!source || !chosenProgram || !chosenDatabase) return null;
    return {
      source, program: chosenProgram.name, database: chosenDatabase.name, consent: true,
      parameters: { evalue: evalueNumber, max_target_seqs: maxNumber, word_size: wordNumber },
    };
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!canSend) return;
    consentOpen = true;
  }

  function close() {
    consentOpen = false;
  }

  async function send() {
    const body = request();
    consentOpen = false;
    if (body) await blast.start(body);
  }
</script>

{#if options && !relay}
  <Notice level="note" text={texts.no_relay ?? ""} />
{/if}
{#if choices.length === 0}
  <Notice level="note" text={NO_QUERY} />
{/if}
<form class="card" aria-label="BLAST search settings" novalidate onsubmit={submit}>
  <div class="field wide">
    <label for="{uid}-source">Query sequence</label>
    <select id="{uid}-source" value={sourceKey} onchange={(event) => { touched = true; sourceKey = event.currentTarget.value; }} disabled={choices.length === 0 || blast.starting}>
      {#each choices as choice (choice.key)}<option value={choice.key}>{choice.label}</option>{/each}
    </select>
    {#if query}
      <p class="help" data-testid="blast-query">{query.name} | {query.sequence_type} | {query.length} {query.sequence_type === "PROTEIN" ? "aa" : "bp"}</p>
      {#each query.notes as note}<p class="help">{note}</p>{/each}
    {/if}
    {#if queryError}<Notice level="error" text={queryError} />{/if}
  </div>
  <div class="field">
    <label for="{uid}-program">Program</label>
    <select id="{uid}-program" value={chosenProgram?.name} onchange={(event) => (program = event.currentTarget.value)} disabled={programs.length === 0 || blast.starting}>
      {#each programs as item (item.name)}<option value={item.name}>{item.name}</option>{/each}
    </select>
    {#if chosenProgram}<p class="help">{chosenProgram.description}</p>{/if}
  </div>
  <div class="field">
    <label for="{uid}-database">NCBI database</label>
    <select id="{uid}-database" value={chosenDatabase?.name} onchange={(event) => (database = event.currentTarget.value)} disabled={databases.length === 0 || blast.starting}>
      {#each databases as item (item.name)}<option value={item.name}>{item.name}</option>{/each}
    </select>
    {#if chosenDatabase}<p class="help">{chosenDatabase.description}</p>{/if}
  </div>
  <div class="field">
    <label for="{uid}-evalue">E-value threshold</label>
    <input id="{uid}-evalue" type="text" inputmode="decimal" bind:value={evalue} disabled={blast.starting} aria-describedby="{uid}-evalue-help" />
  </div>
  <div class="field">
    <label for="{uid}-max">Maximum hits</label>
    <input id="{uid}-max" type="text" inputmode="numeric" bind:value={maxHits} disabled={blast.starting} />
  </div>
  <div class="field">
    <label for="{uid}-word">Word size (empty: BLAST default)</label>
    <input id="{uid}-word" type="text" inputmode="numeric" bind:value={wordSize} disabled={blast.starting} />
  </div>
  <p class="help wide" id="{uid}-evalue-help" data-testid="evalue-help">{EVALUE_HELP}</p>
  {#if relay}
    <div class="actions">
      <button type="submit" class="btn primary" disabled={!canSend}>Review and send</button>
      {#if !valid}<span class="help">The E-value must be a number; hits and word size whole numbers of at least 1.</span>{/if}
    </div>
  {/if}
  {#if blast.error}<Notice level="error" text={blast.error} />{/if}
</form>

{#if consentOpen && relay && query && chosenProgram && chosenDatabase}
  <ConsentDialog
    title={texts.confirm_question ?? ""} text={texts.privacy_notice ?? ""} confirmLabel={buttonOf(texts.confirm_question ?? "")}
    onConfirm={() => void send()} onCancel={close}
  >
    {#snippet details()}
      Query: <b>{query!.name}</b> ({query!.sequence_type}, {query!.length}). {chosenProgram!.name} against {chosenDatabase!.name}.
      <p class="name-notice" data-testid="name-notice">{NAME_NOTICE}</p>
    {/snippet}
  </ConsentDialog>
{/if}

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-start; font-size: 13px; color: var(--muted); max-width: 60rem; }
  .field { display: flex; flex-direction: column; gap: 4px; max-width: 22rem; }
  .field.wide { flex: 1 1 100%; max-width: none; }
  input[type="text"], select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; }
  input:focus-visible, select:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .help { margin: 0; font-size: 12px; color: var(--muted); }
  .help.wide { flex: 1 1 100%; }
  .actions { flex: 1 1 100%; display: flex; align-items: center; gap: 12px; }
  .card :global(.notice) { flex: 1 1 100%; margin: 0; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
