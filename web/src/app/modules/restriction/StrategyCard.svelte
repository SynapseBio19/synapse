<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // One two-enzyme cloning strategy as the engine reports it: its enzymes, score, orientation, explanation text,
  // junction ends and, when `detailed`, the terminal's orientation check, validation and design evaluation.
  import JunctionEnds from "./JunctionEnds.svelte";
  import { num, passFail, yesNo } from "./restrictionFormat";

  let {
    strategy, reasons = null, detailed = false,
  }: {
    strategy: any;
    /** The engine's design evaluation (`design_reasons`): reasons and warnings. */
    reasons?: { positive: string[]; warnings: string[] } | null;
    detailed?: boolean;
  } = $props();

  const score = $derived(strategy.score);
  const validity = $derived(strategy.validity);
  const pair = (side: any) => `${side.left.enzyme} + ${side.right.enzyme}`;
  const site = (end: any) => `${end.enzyme} at ${num(end.position)}: ${end.recognition_sequence}, overhang ${end.overhang || "-"}`;
</script>

<div class="strategy">
  <p class="head">
    <span data-testid="strategy-enzymes">Vector {pair(strategy.vector)} · Insert {pair(strategy.insert)}</span>
  </p>
  <p class="facts">
    <span data-testid="strategy-score">{score.score}/{score.maximum} {score.category}</span>
    <span>{strategy.strategy.directional ? "Directional" : "Non-directional"}</span>
    <span class:bad={!validity.valid}>{validity.valid ? "Valid" : "Rejected"}</span>
  </p>
  <p class="why"><b>Explanation:</b> {strategy.strategy.status}</p>
  {#each score.reasons as reason (reason)}<div class="line">{reason}</div>{/each}
  <JunctionEnds junctions={strategy.junctions} />
  {#if detailed}
    <h4>Sites</h4>
    <div class="line">Vector left: {site(strategy.vector.left)}</div>
    <div class="line">Vector right: {site(strategy.vector.right)}</div>
    <div class="line">Insert left: {site(strategy.insert.left)}</div>
    <div class="line">Insert right: {site(strategy.insert.right)}</div>
    <h4>Orientation check</h4>
    <div class="line">Intended orientation: {validity.junctions_compatible ? "COMPATIBLE" : "NOT VALID"}</div>
    <div class="line">Reverse orientation: {validity.reverse_orientation_compatible ? "COMPATIBLE" : "BLOCKED"}</div>
    <div class="line">Orientation: {strategy.strategy.orientation}</div>
    <div class="line">Self-ligation risk: {strategy.strategy.self_ligation_risk ? "POSSIBLE" : "REDUCED"}</div>
    <h4>Validation</h4>
    <div class="line">Required sites: {passFail(validity.required_sites)}</div>
    <div class="line">Vector architecture: {passFail(validity.vector_unique)}</div>
    <div class="line">Insert architecture: {passFail(validity.insert_unique)}</div>
    <div class="line">Junctions: {passFail(validity.junctions_compatible)}</div>
    <div class="line">No internal sites: {passFail(validity.no_internal_sites)}</div>
    <div class="line">Overall valid: {yesNo(validity.valid)}</div>
    {#if score.components}
      <h4>Score components</h4>
      {#each Object.entries(score.components) as [name, points] (name)}
        <div class="line">{name.replaceAll("_", " ")}: {num(points as number)} pts</div>
      {/each}
    {/if}
    {#if reasons}
      <h4>Design evaluation</h4>
      {#each reasons.positive as text (text)}<div class="line">{text}</div>{/each}
      {#each reasons.warnings as text (text)}<div class="line warn">Warning: {text}</div>{/each}
    {/if}
  {/if}
</div>

<style>
  .strategy { font-size: 14px; flex: 1 1 auto; min-width: 0; }
  .head { margin: 0 0 2px; font-weight: 600; }
  .facts { margin: 0 0 6px; display: flex; gap: 14px; flex-wrap: wrap; color: var(--muted); }
  .facts .bad { color: var(--red); }
  .why { margin: 0 0 4px; }
  h4 { margin: 10px 0 4px; font-size: 13px; color: var(--muted); }
  .line { margin: 0 0 2px; }
  .warn { color: var(--yellow); }
</style>
