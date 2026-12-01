<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The reports of the two other cloning analyses: Single-Enzyme Analysis (terminal: _print_single_enzyme_report) and
  // Two-Enzyme Strategy Analysis (_print_single_strategy_report). Every value is the engine's.
  import { num, passFail, yesNo } from "./restrictionFormat";
  import StrategyCard from "./StrategyCard.svelte";

  let { kind, data }: { kind: "cloning_design" | "cloning_evaluation"; data: any } = $props();

  const molecules = $derived(
    kind === "cloning_design"
      ? ([["Vector", data.vector_site, data.vector], ["Insert", data.insert_site, data.insert]] as [string, any, any][])
      : [],
  );
  const validity = $derived(data.validity);
  const SEQUENCE_LEVEL_NOTE =
    "This is a sequence-level design assessment. It does not guarantee experimental cleavage, ligation, enzyme activity, methylation behavior, buffer compatibility, or wet-lab success.";
</script>

{#if kind === "cloning_design"}
  <div class="single">
    <div class="two">
      {#each molecules as [title, site, molecule] (title)}
        <section aria-label={title}>
          <h3>{title}</h3>
          <div class="line">Enzyme: {site.enzyme}</div>
          <div class="line">Sites found: {num(molecule.site_count)}</div>
          <div class="line">First site position: {site.position === null ? "-" : num(site.position)}</div>
          <div class="line">Recognition: {site.recognition_sequence}</div>
          <div class="line">Overhang: {site.overhang || "-"} ({site.overhang_type})</div>
        </section>
      {/each}
    </div>
    <section data-testid="cloning-junction" aria-label="Cloning junction">
      <h3>Cloning junction</h3>
      <div class="line">Status: {data.compatibility.status}</div>
      <div class="line">Ends: {data.compatibility.vector_end || "-"} → {data.compatibility.insert_end || "-"}</div>
      <div class="line">Mechanism: {data.compatibility.mechanism}</div>
    </section>
    <section aria-label="Orientation">
      <h3>Orientation</h3>
      <div class="line">Strategy: {data.strategy.strategy}</div>
      <div class="line">Orientation: {data.strategy.orientation}</div>
      <div class="line">Directional: {yesNo(data.strategy.directional)}</div>
      <div class="line">Self-ligation risk: {data.strategy.self_ligation_risk ? "POSSIBLE" : "REDUCED"}</div>
    </section>
    <section aria-label="Design score">
      <h3>Design score</h3>
      <p class="facts"><span data-testid="strategy-score">{data.score.score}/{data.score.maximum} {data.score.category}</span></p>
      {#each data.score.reasons as reason (reason)}<div class="line">{reason}</div>{/each}
    </section>
    <section aria-label="Validation">
      <h3>Validation</h3>
      <div class="line">Required sites: {passFail(validity.all_required_sites)}</div>
      <div class="line">Vector site unique: {passFail(validity.vector_unique)}</div>
      <div class="line">Insert site unique: {passFail(validity.insert_unique)}</div>
      <div class="line">Junction: {passFail(validity.junctions_compatible)}</div>
      <div class="line">Overall valid: {yesNo(validity.valid)}</div>
    </section>
    {#if data.warnings?.length}
      <section aria-label="Warnings">
        <h3>Warnings</h3>
        {#each data.warnings as warning (warning)}<div class="line">{warning}</div>{/each}
      </section>
    {/if}
    <section aria-label="Interpretation">
      <h3>Interpretation</h3>
      <p class="line">
        {validity.valid
          ? "The selected design passes the implemented sequence-level cloning checks."
          : "The selected design does not pass all implemented sequence-level cloning checks."}
      </p>
      <p class="line">{SEQUENCE_LEVEL_NOTE}</p>
    </section>
  </div>
{:else if data.junctions}
  <StrategyCard strategy={data} reasons={data.design_reasons} detailed={true} />
  <p class="line note">{validity.valid ? "The selected design passes the implemented sequence-level cloning checks." : "The selected design does not pass all implemented sequence-level cloning checks."}</p>
  <p class="line note">{SEQUENCE_LEVEL_NOTE}</p>
{:else}
  <section aria-label="Invalid architecture">
    <h3>Invalid architecture</h3>
    <div class="line">Status: {data.status}</div>
    <div class="line">{data.reason}</div>
  </section>
{/if}

<style>
  h3 { font-size: 16px; margin: 14px 0 6px; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
  .line { margin: 0 0 2px; font-size: 14px; }
  .facts { margin: 0 0 6px; font-weight: 600; }
  .note { color: var(--muted); margin-top: 8px; }
</style>
