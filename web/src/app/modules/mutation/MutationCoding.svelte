<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Coding Consequence Analysis" (terminal choice 3): the settings of the coding run (the selected ORF as the CDS,
  // or a typed reference and variant CDS) and the engine's result. Every value is the engine's.
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { session, type ResultView } from "../../state/session.svelte";
  import ProteinFields from "../protein/ProteinFields.svelte";
  import type { Row } from "../protein/proteinFormat";
  import type { CodingData, MutationData } from "./mutationFormat";
  import { mutationState as st, startCoding, type CodingParams } from "./mutationState.svelte";

  let { comparison, view, busy, orfChanged = false }: { comparison: ResultView; view: ResultView | null; busy: boolean; orfChanged?: boolean } = $props();

  const uid = $props.id();
  const reference = $derived((comparison.data as unknown as MutationData).reference_record);
  const orf = $derived(session.selectedOrf);
  /** The terminal asks "Use the selected pipeline ORF as CDS?" only for the loaded record: the reference is the selected record. */
  const orfOffered = $derived(orf !== null && session.selected?.index === reference.index);
  const orfInput = $derived(orfOffered && orf ? `${orf.key}@${orf.genetic_code}` : null);

  const paramsNow = $derived<CodingParams>({
    use_selected_orf: orfOffered && st.useOrf,
    reference_cds: st.referenceCds.trim() === "" ? null : st.referenceCds.trim(),
    variant_cds: st.variantCds.trim() === "" ? null : st.variantCds.trim(),
  });
  const changed = $derived(
    st.coding !== null && view !== null &&
      JSON.stringify(paramsNow) !== JSON.stringify(st.coding.params),
  );
  const ORF_NOTE = "The selected ORF changed since the last run. Run again to apply it.";

  function run(event: Event) {
    event.preventDefault();
    startCoding({ ...paramsNow }, paramsNow.use_selected_orf ? orfInput : null, comparison.result_id);
  }

  const data = $derived(view ? (view.data as unknown as CodingData) : null);
  const signed = (n: number) => `${n < 0 ? "-" : "+"}${formatInt(Math.abs(n))}`;
  const rows = $derived.by<Row[]>(() => {
    if (!data) return [];
    const c = data.coding;
    const out: Row[] = [];
    if (data.cds_source) out.push(["CDS source", `CDS from ${data.cds_source}`]);
    out.push(
      ["Reference protein", c.reference_protein],
      ["Variant protein", c.alternative_protein],
      ["Synonymous", formatInt(c.synonymous_count)],
      ["Missense", formatInt(c.missense_count)],
      ["Nonsense", formatInt(c.nonsense_count)],
      ["Start-loss", formatInt(c.start_loss_count)],
      ["Stop-loss", formatInt(c.stop_loss_count)],
      ["Frameshift", c.frameshift ? "YES" : "NO"],
    );
    if (c.frameshift_position !== null) out.push(["Frameshift position", `codon ${formatInt(c.frameshift_position)}`]);
    if (c.premature_stop_position !== null) out.push(["Premature stop", `codon ${formatInt(c.premature_stop_position)}`]);
    return out;
  });
  const details = $derived.by<Row[]>(() => {
    if (!data) return [];
    const c = data.coding;
    return [
      ["Affected codons", c.affected_codons.length === 0 ? "None" : c.affected_codons.map((n) => formatInt(n)).join(", ")],
      ["Protein length change", `${signed(c.protein_length_change)} aa`],
      ["Reference coding length", `${formatInt(c.reference_coding_length)} bp`],
      ["Variant coding length", `${formatInt(c.alternative_coding_length)} bp`],
    ];
  });
</script>

<form class="card settings" aria-label="Coding analysis settings" novalidate onsubmit={run}>
  {#if orfOffered && orf}
    <label class="check">
      <input type="checkbox" bind:checked={st.useOrf} />
      <span>Use the selected ORF as CDS</span>
    </label>
  {/if}
  <div class="field">
    <label for="{uid}-ref">Reference CDS (optional)</label>
    <textarea id="{uid}-ref" rows="2" spellcheck="false" autocomplete="off" bind:value={st.referenceCds} aria-describedby="{uid}-help"></textarea>
  </div>
  <div class="field">
    <label for="{uid}-var">Variant CDS (optional)</label>
    <textarea id="{uid}-var" rows="2" spellcheck="false" autocomplete="off" bind:value={st.variantCds} aria-describedby="{uid}-help"></textarea>
  </div>
  <span id="{uid}-help" class="help">Leave a field empty to use the aligned reference or variant sequence without its gaps.</span>
  <button type="submit" class="btn primary" disabled={busy}>Run coding analysis</button>
  {#if orfChanged}<p class="changed" role="status" data-testid="coding-orf-changed">{ORF_NOTE}</p>
  {:else if changed}<p class="changed" role="status">Settings changed since the last run. Run again to apply them.</p>{/if}
</form>

{#if view && data}
  {#each data.frame_warnings as warning}
    <Notice level="warning" text={`Coding frame assumption: ${warning}`} />
  {/each}
  <ProteinFields title="Coding consequence analysis" {rows} />
  <ProteinFields title="Details" rows={details} />
  {#if data.coding.notes.length > 0}
    <section class="block" aria-label="Notes">
      <h3>Notes</h3>
      {#each data.coding.notes as note}<p class="line">{note}</p>{/each}
    </section>
  {/if}
{:else if !busy}
  <p class="muted">Nothing runs until you choose Run coding analysis.</p>
{/if}

<style>
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; }
  .settings { display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: flex-end; font-size: 13px; color: var(--muted); margin-bottom: 12px; }
  .field { display: flex; flex-direction: column; gap: 4px; flex: 1 1 18rem; }
  .field textarea { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; font-family: ui-monospace, Consolas, monospace; resize: vertical; }
  .field textarea:focus-visible, .check input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .check { display: inline-flex; align-items: center; gap: 6px; color: var(--text); flex: 1 1 100%; }
  .help { flex: 1 1 100%; font-size: 12px; }
  .changed { margin: 0; font-size: 12px; color: var(--muted); flex: 1 1 100%; }
  .muted { color: var(--muted); margin: 0; font-size: 13px; }
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  .line { margin: 0 0 4px; font-size: 13px; color: var(--muted); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
