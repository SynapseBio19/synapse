<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "RNA Features": the screening score, the sequence features and the start/stop landscape
  // (print_rna_feature_report), with the lists behind the counts paged through the bridge.
  import { formatFixed, formatInt } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import PagedTable from "./PagedTable.svelte";
  import RnaFields from "./RnaFields.svelte";
  import { CODON_COLUMNS, HAIRPIN_COLUMNS, REGION_COLUMNS, type RnaData } from "./rnaFormat";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as unknown as RnaData);
  const id = $derived(view.result_id);
  const score = $derived(data.feature_score);
  const profileWindow = $derived(Number(view.parameters.profile_window ?? 0));
  const profileStep = $derived(Number(view.parameters.profile_step ?? 0));
</script>

<RnaFields
  title="Sequence feature screening"
  rows={[
    ["Screening score", `${score.score}/100`],
    ["Screening band", score.classification],
  ]}
/>
<RnaFields
  title="Sequence features"
  rows={[
    ["Complexity", formatFixed(data.complexity, 3)],
    ["Homopolymers", formatInt(data.homopolymers.total)],
    ["Hairpin candidates", formatInt(data.structure.hairpin_count)],
    ["Poly-A regions", formatInt(data.poly_a.total)],
    ["Poly-U regions", formatInt(data.poly_u.total)],
  ]}
/>
<RnaFields
  title="Structure screening"
  rows={[["Method", "Heuristic stem-loop screening"], ["Thermodynamics", "Not calculated"]]}
/>
<RnaFields
  title="Start / stop landscape"
  rows={[["AUG starts", formatInt(data.start_stop.start_count)], ["Stop codons", formatInt(data.start_stop.stop_count)]]}
/>
<section class="block">
  <h3>Interpretation</h3>
  <ul>{#each score.reasons as reason}<li>{reason}</li>{/each}</ul>
  <p class="note">
    The screening score describes sequence-level feature detection. It is not a measure of biological quality,
    expression, stability or biological function.
  </p>
</section>

<section class="block">
  <h3>Hairpin screen</h3>
  <PagedTable
    label="Hairpin screen" resultId={id} field="structure.hairpins" total={data.structure.hairpins.total}
    first={data.structure.hairpins.first} columns={HAIRPIN_COLUMNS}
  />
</section>
<section class="block">
  <h3>Homopolymer regions</h3>
  <PagedTable
    label="Homopolymer regions" resultId={id} field="homopolymers" total={data.homopolymers.total}
    first={data.homopolymers.first} columns={REGION_COLUMNS} empty="None detected (minimum length: 4)."
  />
</section>
<section class="block">
  <h3>Poly-A regions</h3>
  <PagedTable label="Poly-A regions" resultId={id} field="poly_a" total={data.poly_a.total} first={data.poly_a.first} columns={REGION_COLUMNS} />
</section>
<section class="block">
  <h3>Poly-U regions</h3>
  <PagedTable label="Poly-U regions" resultId={id} field="poly_u" total={data.poly_u.total} first={data.poly_u.first} columns={REGION_COLUMNS} />
</section>
<section class="block">
  <h3>AUG start codons</h3>
  <PagedTable
    label="AUG start codons" resultId={id} field="start_stop.starts" total={data.start_stop.starts.total}
    first={data.start_stop.starts.first} columns={CODON_COLUMNS}
  />
</section>
<section class="block">
  <h3>Stop codons</h3>
  <PagedTable
    label="Stop codons" resultId={id} field="start_stop.stops" total={data.start_stop.stops.total}
    first={data.start_stop.stops.first} columns={CODON_COLUMNS}
  />
</section>
<section class="block">
  <h3>Profiles (window {formatInt(profileWindow)} nt, step {formatInt(profileStep)} nt)</h3>
  <details>
    <summary>GC content profile</summary>
    <PagedTable
      label="GC content profile" resultId={id} field="gc_profile" total={data.gc_profile.total} first={data.gc_profile.first}
      empty="The sequence is shorter than the window."
      columns={[
        { label: "Window", cell: (w: any) => `${formatInt(w.start_1_based)}–${formatInt(w.end_1_based)}` },
        { label: "GC content (%)", cell: (w: any) => formatFixed(w.gc_content, 1), align: "right" },
      ]}
    />
  </details>
  <details>
    <summary>Complexity profile</summary>
    <PagedTable
      label="Complexity profile" resultId={id} field="complexity_profile" total={data.complexity_profile.total}
      first={data.complexity_profile.first} empty="The sequence is shorter than the window."
      columns={[
        { label: "Window", cell: (w: any) => `${formatInt(w.start_1_based)}–${formatInt(w.end_1_based)}` },
        { label: "Normalized entropy", cell: (w: any) => formatFixed(w.complexity, 3), align: "right" },
      ]}
    />
  </details>
</section>

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 8px; font-size: 14px; }
  ul { margin: 0; padding-left: 18px; font-size: 13px; }
  .note { margin: 8px 0 0; font-size: 12px; color: var(--muted); }
  details { margin-top: 6px; }
  summary { cursor: pointer; color: var(--cyan); font-size: 13px; margin-bottom: 6px; }
  summary:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
