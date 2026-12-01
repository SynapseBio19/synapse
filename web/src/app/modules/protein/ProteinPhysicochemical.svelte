<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Physicochemical & Structural Properties": the terminal's view (_print_physicochemical_structural). Values,
  // labels and the flexibility range are the engine's; region positions are 1-based already and shown as they are.
  import { formatFixed } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import PagedTable from "../rna/PagedTable.svelte";
  import ProteinApplicability from "./ProteinApplicability.svelte";
  import ProteinFields from "./ProteinFields.svelte";
  import {
    charge, extinctionRows, interpretationRows, keyPropertyRows, regionColumns, type ProteinData, type Row,
  } from "./proteinFormat";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as unknown as ProteinData);
  const charges = $derived<Row[]>(Object.entries(data.charges).map(([ph, value]) => [`Net charge pH ${ph}`, charge(value)]));
  const flexibility = $derived(data.interpretation.flexibility);
  const s = $derived(data.secondary_structure);
</script>

<ProteinApplicability {data} />
<ProteinFields title="Molecular properties" rows={[...keyPropertyRows(data), ...interpretationRows(data)]} />
<ProteinFields title="Charge profile" rows={charges} />
<ProteinFields title="Extinction coefficient" rows={extinctionRows(data)} />
<ProteinFields
  title="Secondary structure screening"
  rows={[
    ["Helix propensity", formatFixed(s.helix, 3)],
    ["Turn propensity", formatFixed(s.turn, 3)],
    ["Sheet propensity", formatFixed(s.sheet, 3)],
    ["Interpretation", "Chou-Fasman sequence propensity"],
    ["Limitation", "Not a 3D structure prediction"],
  ]}
/>
<section class="block">
  <h3>Hydrophobic region screening</h3>
  <PagedTable
    label="Hydrophobic regions" resultId={view.result_id} field="hydrophobic_regions"
    total={data.hydrophobic_regions.total} first={data.hydrophobic_regions.first} columns={regionColumns("Region")}
    empty="No strongly hydrophobic windows detected."
  />
</section>
<section class="block">
  <h3>Transmembrane screening</h3>
  <PagedTable
    label="TM-like regions" resultId={view.result_id} field="transmembrane_domains"
    total={data.transmembrane_domains.total} first={data.transmembrane_domains.first} columns={regionColumns("TM")}
    empty="Prediction: No strong TM-like region detected"
  />
  <p class="plain">Method: Sequence-only heuristic</p>
</section>
<ProteinFields
  title="Signal peptide screening"
  rows={[
    ...(data.signal_peptide.predicted
      ? [["Prediction", "Possible N-terminal signal peptide"] as Row, ["Heuristic evidence", data.signal_peptide.evidence] as Row]
      : [["Prediction", "No convincing pattern"] as Row]),
    ["Method", "Sequence-only heuristic"],
  ]}
/>
{#if flexibility}
  <ProteinFields
    title="Flexibility screening"
    rows={[
      ["Average", formatFixed(flexibility.average, 3)],
      ["Minimum", formatFixed(flexibility.minimum, 3)],
      ["Maximum", formatFixed(flexibility.maximum, 3)],
    ]}
  />
{:else}
  <section class="block"><h3>Flexibility screening</h3><p class="plain">Sequence too short for window-based analysis.</p></section>
{/if}
<p class="closing">Structural results are sequence-level screening outputs, not experimental structure determinations.</p>

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  .plain { margin: 6px 0 0; font-size: 13px; }
  .closing { margin: 0; font-size: 12px; color: var(--muted); }
</style>
