<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The report of a primer design as the terminal prints it (print_professional_primer_report): target, conditions,
  // candidate counts, the screening policy, the ranked pairs and the engine's limiting factors and warnings. Shared by
  // Design Primers and Design Primers Around a Restriction Site.
  import Notice from "../../components/Notice.svelte";
  import { formatFixed, formatInt } from "../../format/numbers";
  import { session, type PrimerFeature, type ResultView } from "../../state/session.svelte";
  import BindingStrip from "./BindingStrip.svelte";
  import PairTable from "./PairTable.svelte";
  import { regionText } from "./primerFormat";

  let { view, report, notes }: { view: ResultView; report: any; notes: any } = $props();

  /** The strip draws the binding sites of this many top pairs (the engine's default of `binding_features`). */
  const TOP_PAIRS = 5;
  const pairs = $derived(report.ranked_pairs.first as any[]);
  const total = $derived(report.ranked_pairs.total as number);
  const conditions = $derived(report.thermodynamic_conditions);
  const warnings = $derived((report.warnings as string[]).filter((w) => !view.warnings.includes(w)));

  let features: PrimerFeature[] = $state.raw([]);
  $effect(() => {
    const id = view.result_id;
    features = [];
    if (total === 0) return;
    let live = true;
    void session.primerBindingSites(id, TOP_PAIRS).then((found) => {
      if (live && found) features = found;
    });
    return () => {
      live = false;
    };
  });
</script>

<section aria-label="Design report">
  <dl class="facts">
    <dt>Sequence length</dt><dd>{formatInt(report.sequence_length)} bp</dd>
    <dt>Target region</dt><dd data-testid="target-region">{regionText([report.target_start, report.target_end])} (1-based; {formatInt(report.target_length)} bp)</dd>
    <dt>Tm method</dt><dd>{report.tm_method}</dd>
    <dt>Na+ / salt</dt><dd>{conditions.sodium_mM} mM</dd>
    <dt>Mg2+</dt><dd>{conditions.magnesium_mM} mM</dd>
    <dt>dNTPs</dt><dd>{conditions.dntp_mM} mM</dd>
    <dt>Primer concentration</dt><dd>{conditions.primer_nM} nM</dd>
    <dt>Concentration mode</dt><dd>{conditions.dna_concentration_mode}</dd>
    <dt>Salt model</dt><dd>{conditions.salt_model}{notes.salt_model_note ? ` (${notes.salt_model_note})` : ""}</dd>
    <dt>Effective salt</dt><dd>{formatFixed(notes.effective_salt_mM, 2)} mM</dd>
    <dt>NN parameters</dt><dd>{conditions.nn_parameter_set} ({notes.nn_reference})</dd>
  </dl>

  <h3>Candidate generation</h3>
  <dl class="facts">
    <dt>Forward evaluated</dt><dd>{formatInt(report.forward_candidates_evaluated)}</dd>
    <dt>Forward selected</dt><dd>{formatInt(report.forward_candidates_accepted)}</dd>
    <dt>Reverse evaluated</dt><dd>{formatInt(report.reverse_candidates_evaluated)}</dd>
    <dt>Reverse selected</dt><dd>{formatInt(report.reverse_candidates_accepted)}</dd>
  </dl>

  <h3>Screening policy</h3>
  <ul class="policy">
    <li>Tier 1: strict preferred criteria</li>
    <li>Tier 2: relaxed Tm window (+/- 2 °C)</li>
    <li>Tier 3: best measured fallback candidates</li>
    <li>3′ GC clamp and secondary structure are scored, not blindly discarded.</li>
  </ul>

  <h3>Pair evaluation</h3>
  <dl class="facts">
    <dt>Pairs evaluated</dt><dd>{formatInt(report.pairs_evaluated)}</dd>
    <dt>Pairs accepted/ranked</dt><dd>{formatInt(report.pairs_accepted)}</dd>
  </dl>

  {#if total === 0}
    <Notice level="warning" text="No acceptable primer pair was found." />
    {#if report.failure_reasons.length > 0}
      <h3>Main limiting factors</h3>
      <ul class="reasons">{#each report.failure_reasons as reason}<li>{reason}</li>{/each}</ul>
    {/if}
  {:else}
    <h3>Ranked pairs</h3>
    <PairTable {pairs} {total} />
    <BindingStrip {features} />
  {/if}

  {#if warnings.length > 0}
    <h3>Warnings and diagnostics</h3>
    {#each warnings as text}<Notice level="warning" {text} />{/each}
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 6px; }
  h3 { font-size: 15px; margin: 12px 0 4px; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; font-size: 13px; }
  dt { color: var(--muted); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .policy, .reasons { margin: 0; padding-left: 18px; font-size: 13px; color: var(--muted); }
  .reasons { color: var(--text); }
</style>
