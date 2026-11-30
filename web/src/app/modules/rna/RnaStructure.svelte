<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Secondary Structure": the engine's MFE structure (ViennaRNA, which the browser version does not ship, so the
  // engine reports why it is unavailable) and the hairpin screen of the CURRENT RNA analysis, paged read-only
  // (ruling R8). This tab never runs the RNA analysis by itself: without a current result it offers to.
  import { untrack } from "svelte";
  import Notice from "../../components/Notice.svelte";
  import { formatFixed, formatInt } from "../../format/numbers";
  import { session, type ResultView } from "../../state/session.svelte";
  import PagedTable from "./PagedTable.svelte";
  import RnaFields from "./RnaFields.svelte";
  import { HAIRPIN_COLUMNS, region, type RnaData } from "./rnaFormat";

  /** The current RNA result (null when there is none for the selected record and ORF). */
  let { rnaView, onRunRna }: { rnaView: ResultView | null; onRunRna?: () => void } = $props();
  const rnaStatus = $derived(session.statusOf("rna"));

  const VIENNA = "Energy-based folding (ViennaRNA) is available in the desktop/terminal version.";
  // The user guide's wording (docs/USER_GUIDE.md, step 3, "Hairpin screen versus folding").
  const CAUTION =
    "The hairpin screen lists stretches that could pair with each other (stems of 4-7 nt, loops of 3-12 nt). " +
    "It knows no energies, and most of its candidates are not stable on their own. " +
    "Entry 6 computes the minimum-free-energy structure with ViennaRNA (Turner 2004 parameters), which is the better guide. " +
    "Both describe one molecule in isolation, not the RNA in a cell.";

  const status = $derived(session.statusOf("rna_structure"));
  const current = $derived(session.hasCurrent("rna_structure"));
  const result = $derived(current ? session.results.rna_structure : null);
  const folding = $derived(result ? (result.data as Record<string, any>) : null);
  const hairpins = $derived(rnaView ? (rnaView.data as unknown as RnaData).structure.hairpins : null);

  // Opening the tab folds the selected ORF or record (not for a cancelled or failed run: "Run again" does).
  $effect(() => {
    if (session.loading || current) return;
    if (status === "idle" || status === "done") untrack(() => void session.ensureRnaStructure());
  });

  const lines = $derived.by(() => {
    const dots: string | null = folding?.structure ?? null;
    if (!dots) return [];
    const out: { range: string; dots: string }[] = [];
    for (let at = 0; at < dots.length; at += 60) {
      out.push({ range: `${formatInt(at + 1)}–${formatInt(Math.min(at + 60, dots.length))}`, dots: dots.slice(at, at + 60) });
    }
    return out;
  });
</script>

<div data-testid="rna-structure">
  {#if folding}
    <RnaFields
      title="RNA secondary structure (MFE)"
      rows={[
        ["Tool", folding.version ? `ViennaRNA ${folding.version}` : "ViennaRNA"],
        ["Energy model", folding.energy_model],
        ["Temperature", `${formatFixed(folding.temperature_c, 1)} °C`],
        ["Length", `${formatInt(folding.length)} nt`],
        ...(folding.available
          ? ([
              ["MFE", `${formatFixed(folding.mfe_kcal_per_mol)} kcal/mol`],
              ["Paired positions", `${formatFixed(folding.paired_fraction * 100, 1)}%`],
              ["MFE hairpins", formatInt(folding.mfe_hairpins.length)],
            ] as [string, string][])
          : []),
      ]}
    />
    {#if !folding.available}
      <Notice level="note" text={VIENNA} />
      {#if folding.reason}<p class="reason">{folding.reason}</p>{/if}
    {:else}
      <section class="block">
        <h3>MFE structure</h3>
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="dots" role="region" aria-label="MFE structure lines, scrollable" tabindex="0">
          {#each lines as line}<div class="line"><span class="rng">{line.range}</span><span>{line.dots}</span></div>{/each}
        </div>
        {#if folding.mfe_hairpins.length > 0}
          <h3>MFE hairpins</h3>
          <ul>
            {#each folding.mfe_hairpins.slice(0, 10) as hairpin}
              <li>{region(hairpin.start, hairpin.end)} (stem {hairpin.stem_length} bp, loop {hairpin.loop_length} nt)</li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}
    <!-- Like the terminal, an unavailable folding ends with the reason: no warnings or limitations then. -->
    {#if folding.available}
      {#each folding.warnings as text}<Notice level="warning" {text} />{/each}
      {#if folding.limitations.length > 0}
        <ul class="limits">{#each folding.limitations as text}<li>{text}</li>{/each}</ul>
      {/if}
    {/if}
  {:else if status === "cancelled" || status === "error"}
    <p class="muted">The structure could not be computed.</p>
    <button type="button" class="btn" onclick={() => void session.run("rna_structure")}>Run again</button>
  {:else}
    <p class="muted" role="status">Computing the structure…</p>
  {/if}

  <section class="block">
    <h3>Hairpin screen</h3>
    <p class="lead">From the user guide (terminal version):</p>
    <p class="caution">{CAUTION}</p>
    {#if rnaView && hairpins}
      <PagedTable
        label="Hairpin screen" resultId={rnaView.result_id} field="structure.hairpins" total={hairpins.total}
        first={hairpins.first} columns={HAIRPIN_COLUMNS}
      />
    {:else}
      {#if rnaStatus === "running"}
        <p class="muted" role="status">The RNA analysis is running; the hairpin screen follows it.</p>
      {:else}
        <p class="muted">The hairpin screen belongs to the RNA analysis of this input, which is not available.</p>
        <button type="button" class="btn" onclick={() => (onRunRna ? onRunRna() : void session.ensureRna())}>Run the RNA analysis</button>
      {/if}
    {/if}
  </section>
</div>

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 8px; font-size: 14px; }
  .reason { margin: 0 0 12px; font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
  .lead { margin: 0 0 4px; font-size: 12px; color: var(--muted); }
  .caution { margin: 0 0 10px; font-size: 13px; border-left: 3px solid var(--line); padding-left: 10px; }
  .muted { color: var(--muted); font-size: 13px; margin: 0 0 8px; }
  .limits { margin: 0 0 12px; padding-left: 18px; font-size: 13px; color: var(--muted); }
  .dots { overflow: auto; max-height: 24rem; font-family: ui-monospace, Consolas, monospace; font-size: 13px; }
  .dots:focus-visible { outline: 2px solid var(--cyan); }
  .line { display: flex; gap: 14px; white-space: pre; }
  .rng { min-width: 8.5rem; text-align: right; color: var(--muted); }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 12px; font: inherit; cursor: pointer; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
