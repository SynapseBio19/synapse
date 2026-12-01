<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The terminal's ANALYSIS APPLICABILITY block; the level and its reason are the engine's.
  import ProteinFields from "./ProteinFields.svelte";
  import type { ProteinData } from "./proteinFormat";

  let { data }: { data: ProteinData } = $props();
</script>

<ProteinFields
  title="Analysis applicability"
  rows={[
    ["Level", data.interpretation.applicability.level],
    ["Reason", data.interpretation.applicability.reason],
  ]}
/>
<p class="lines">
  Applicability level is qualitative; it is not a statistical confidence probability.<br />
  All predictions are sequence-level descriptors or heuristics.<br />
  They do not establish biological function, experimental stability, 3D structure, cellular localization or biological activity.
</p>

<style>
  .lines { margin: -4px 0 12px; font-size: 12px; color: var(--muted); line-height: 1.5; }
</style>
