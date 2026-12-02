<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Compare Sequences" (terminal choice 1): two loaded records (any file) are compared; the page shows the engine's
  // mutations with their HGVS c. / p. text and the two rows of the global alignment. Nothing runs until the user
  // chooses "Compare sequences".
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { session, type RecordInfo, type ResultView, type RunStatus } from "../../state/session.svelte";
  import PagedTable from "../rna/PagedTable.svelte";
  import { mutationRecordIssue, type MutationData, type MutationItem } from "./mutationFormat";
  import { hgvsOf, mutationState as st, startMutation } from "./mutationState.svelte";

  let { view, status, busy }: { view: ResultView | null; status: RunStatus; busy: boolean } = $props();

  const uid = $props.id();
  const records = $derived(session.records);
  const usable = (record: RecordInfo) => mutationRecordIssue(record) === null;
  const known = (index: number | null) => {
    const record = records.find((r) => r.index === index);
    return record !== undefined && usable(record);
  };
  /** The reference: the chosen record, else the selected record, else the first record that can be one. */
  const referenceIndex = $derived(
    known(st.reference) ? st.reference : known(session.selected?.index ?? null) ? session.selected!.index : (records.find(usable)?.index ?? null),
  );
  /** The variant: the chosen record, else the first usable record that is not the reference (else the reference). */
  const variantIndex = $derived(
    known(st.variant) ? st.variant : (records.find((r) => usable(r) && r.index !== referenceIndex)?.index ?? referenceIndex),
  );

  // The defaults become the user's choice, so another selected record does not move them.
  $effect(() => {
    if (st.reference === null && referenceIndex !== null) st.reference = referenceIndex;
    else if (st.variant === null && variantIndex !== null) st.variant = variantIndex;
  });

  const label = (record: RecordInfo) => {
    const issue = mutationRecordIssue(record);
    const unit = record.alphabet === "PROTEIN" ? "aa" : "bp";
    const base = `${record.index + 1}. ${record.identifier} (${formatInt(record.length)} ${unit})`;
    return issue ? `${base} - ${issue}` : base;
  };

  const params = $derived(referenceIndex === null || variantIndex === null ? null : { reference_index: referenceIndex, variant_index: variantIndex });
  const changed = $derived(st.applied !== null && params !== null && JSON.stringify(params) !== JSON.stringify($state.snapshot(st.applied)));
  /** The chosen records whose type the engine cannot determine: its refusal asks for the type to be declared. */
  const undetermined = $derived(
    status === "error" ? [referenceIndex, variantIndex].flatMap((i) => records.filter((r) => r.index === i && r.type_evidence === "AMBIGUOUS")) : [],
  );

  function run(event: Event) {
    event.preventDefault();
    if (params) startMutation(params);
  }

  const data = $derived(view ? (view.data as unknown as MutationData) : null);
  const hgvs = $derived(view ? hgvsOf(view.result_id) : null);
  const COLUMNS = $derived([
    { label: "#", cell: (m: MutationItem) => String(m.mutation_id), align: "right" as const },
    { label: "Type", cell: (m: MutationItem) => m.mutation_type },
    {
      label: "Position", align: "right" as const,
      cell: (m: MutationItem) => (m.end_position > m.position ? `${formatInt(m.position)}–${formatInt(m.end_position)}` : formatInt(m.position)),
    },
    { label: "HGVS c.", mono: true, cell: (m: MutationItem) => (hgvs ? (hgvs[m.mutation_id]?.c ?? "-") : "…") },
    { label: "Effect", cell: (m: MutationItem) => m.effect || "-" },
    { label: "HGVS p.", mono: true, cell: (m: MutationItem) => (hgvs ? (hgvs[m.mutation_id]?.p ?? "-") : "…") },
  ]);

  // ---- The global alignment: two rows read from the worker in windows of 20 lines of 60 columns ----
  const LINE = 60;
  const WINDOW = LINE * 20;
  const total = $derived(data?.aligned_reference.total ?? 0);
  let at: { id: string; start: number } = $state({ id: "", start: 0 });
  const start = $derived(view && at.id === view.result_id ? at.start : 0);
  let rows: { id: string; start: number; reference: string; variant: string } | null = $state.raw(null);

  $effect(() => {
    if (!view || total === 0) return;
    const wanted = { id: view.result_id, start };
    void Promise.all([
      session.textWindow(wanted.id, "aligned_reference", wanted.start, WINDOW),
      session.textWindow(wanted.id, "aligned_variant", wanted.start, WINDOW),
    ]).then(([reference, variant]) => {
      if (reference && variant) rows = { ...wanted, reference: reference.text, variant: variant.text };
    });
  });

  const shown = $derived(rows && view && rows.id === view.result_id && rows.start === start ? rows : null);
  const end = $derived(Math.min(start + WINDOW, total));
  const blocks = $derived.by(() => {
    if (!shown) return [];
    const out: { range: string; reference: string; variant: string }[] = [];
    for (let offset = 0; offset < shown.reference.length; offset += LINE) {
      const reference = shown.reference.slice(offset, offset + LINE);
      out.push({
        range: `${formatInt(start + offset + 1)}–${formatInt(start + offset + reference.length)}`,
        reference, variant: shown.variant.slice(offset, offset + LINE),
      });
    }
    return out;
  });

  function move(next: number) {
    if (view) at = { id: view.result_id, start: Math.max(0, Math.min(next, Math.max(total - 1, 0))) };
  }
</script>

<form class="card settings" aria-label="Mutation settings" novalidate onsubmit={run}>
  <div class="field">
    <label for="{uid}-reference">Reference</label>
    <select id="{uid}-reference" value={String(referenceIndex ?? "")} onchange={(e) => (st.reference = Number(e.currentTarget.value))}>
      {#each records as record (record.index)}
        <option value={String(record.index)} disabled={!usable(record)}>{label(record)}</option>
      {/each}
    </select>
  </div>
  <div class="field">
    <label for="{uid}-variant">Variant</label>
    <select id="{uid}-variant" value={String(variantIndex ?? "")} onchange={(e) => (st.variant = Number(e.currentTarget.value))}>
      {#each records as record (record.index)}
        <option value={String(record.index)} disabled={!usable(record)}>{label(record)}</option>
      {/each}
    </select>
  </div>
  <button type="submit" class="btn primary" disabled={busy || params === null}>Compare sequences</button>
  {#if changed}<p class="changed" role="status">Settings changed since the last run. Run again to apply them.</p>{/if}
  {#if undetermined.length > 0}
    <div class="hint" data-testid="declare-hint">
      <Notice
        level="note"
        text={`${undetermined.map((r) => `Record ${r.index + 1} (${r.identifier})`).join(" and ")} ${undetermined.length === 1 ? "has" : "have"} no determined sequence type. Select ${undetermined.length === 1 ? "it" : "each"} in the record list and use "Declare the type" at the top of the page, then compare again.`}
      />
    </div>
  {/if}
</form>

{#if view && data}
  <p class="source" data-testid="mutation-source">
    Reference: {data.reference_name} · {formatInt(data.reference_length)} bp · Variant: {data.variant_name} · {formatInt(data.variant_length)} bp
  </p>
  {#each view.warnings as warning}<Notice level="warning" text={warning} />{/each}
  <section class="block" aria-labelledby="{uid}-table">
    <h3 id="{uid}-table">Mutations</h3>
    <PagedTable
      label="Mutations" resultId={view.result_id} field="mutations" total={data.mutations.total} first={data.mutations.first}
      columns={COLUMNS} empty="No mutations detected."
    />
  </section>
  <section class="block" aria-labelledby="{uid}-alignment">
    <h3 id="{uid}-alignment">Global alignment</h3>
    {#if total > WINDOW}
      <div class="nav">
        <button type="button" class="btn" disabled={start === 0} onclick={() => move(start - WINDOW)}>Previous window</button>
        <span class="muted">Alignment columns {formatInt(start + 1)}–{formatInt(end)} of {formatInt(total)}</span>
        <button type="button" class="btn" disabled={end >= total} onclick={() => move(start + WINDOW)}>Next window</button>
      </div>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="lines mono" role="region" aria-label="Global alignment, scrollable" tabindex="0">
      {#if total === 0}
        <span class="muted">[empty]</span>
      {:else if !shown}
        <span class="muted">Reading the alignment…</span>
      {:else}
        {#each blocks as block, index (index)}
          <div class="pair">
            <div class="rng">Alignment columns {block.range}</div>
            <div class="row"><span class="who">Reference</span><span class="bases">{block.reference}</span></div>
            <div class="row"><span class="who">Variant</span><span class="bases">{block.variant}</span></div>
          </div>
        {/each}
      {/if}
    </div>
  </section>
{:else if status === "idle"}
  <p class="muted">Choose a reference and a variant. Nothing runs until you choose Compare sequences.</p>
{/if}

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
  .settings { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); margin-bottom: 12px; }
  .field { display: flex; flex-direction: column; gap: 4px; }
  .field select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; max-width: 340px; }
  select:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .changed { margin: 0; font-size: 12px; color: var(--muted); flex: 1 1 100%; }
  .hint { flex: 1 1 100%; }
  .hint :global(.notice) { margin: 0; padding: 4px 8px; font-size: 12px; }
  .source { margin: 0 0 10px; font-size: 13px; color: var(--muted); }
  .muted { color: var(--muted); margin: 0; font-size: 13px; }
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  .nav { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 8px; }
  .lines { overflow: auto; max-height: 30rem; border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; font-size: 13px; }
  .pair { margin-bottom: 10px; }
  .rng { color: var(--muted); font-size: 12px; }
  .row { display: flex; gap: 14px; white-space: pre; }
  .who { min-width: 5.5rem; color: var(--muted); }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible, .lines:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
