<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Complete RNA Report": every section of the terminal's report (print_rna_report). The DNA preview comes from
  // the bridge (ruling R9); the terminal's own report prints it empty.
  import { frameLabel, strandLabel } from "../../format/coords";
  import { formatFixed, formatInt, formatPercent } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import PagedTable from "./PagedTable.svelte";
  import RnaFields from "./RnaFields.svelte";
  import { HAIRPIN_COLUMNS, REGION_COLUMNS, orfName, qualityStatus, signed, type RnaData } from "./rnaFormat";

  type Rows = [string, string][];

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as unknown as RnaData);
  const id = $derived(view.result_id);
  const orf = $derived(data.source_label === "Selected ORF" ? data.selected_orf : null);
  const ranges = $derived(data.content_ranges);
  const mw = $derived(data.molecular_weight);
  const codons = $derived(data.codon_usage);
  const kozak = $derived(data.kozak);
  const shine = $derived(data.shine_dalgarno);
  const quality = $derived(data.quality);
  const landscape = $derived(data.start_stop);
  const positions = (items: { position_1_based: number }[]) =>
    items.slice(0, 20).map((p) => formatInt(p.position_1_based)).join(", ");

  const inputRows = $derived<Rows>(
    orf
      ? [
          ["Source", data.source_label],
          ["ORF", orfName(orf.rank)],
          ["ORF length", `${formatInt(data.length)} bp`],
          ["Strand", strandLabel(orf.strand)],
          ["Reading frame", frameLabel(orf.frame)],
          ["ORF status", orf.status],
          ["Analysis scope", "Selected ORF"],
        ]
      : [
          ["Source", data.source_label],
          ["Sequence length", `${formatInt(data.length)} bp`],
          ["Analysis scope", "Entire DNA sequence"],
        ],
  );
  const transcriptionRows = $derived<Rows>([
    ["Input source", orf ? "Selected ORF" : "Full DNA Sequence"],
    ["Input", orf ? orfName(orf.rank) : "Complete DNA sequence"],
    ["Interpretation", "Coding / sense strand"],
    ["DNA Direction", "5' -> 3'"],
    ["RNA Direction", "5' -> 3'"],
    ["Transcription Rule", "T -> U"],
  ]);
  const contentRows = $derived<Rows>(
    ranges.ambiguous
      ? [
          ["GC Content Range", `${formatFixed(ranges.gc_min)}% - ${formatFixed(ranges.gc_max)}%`],
          ["AU Content Range", `${formatFixed(ranges.au_min)}% - ${formatFixed(ranges.au_max)}%`],
        ]
      : [
          ["GC Content", formatPercent(data.gc_content)],
          ["AU Content", formatPercent(data.au_content)],
        ],
  );
  const infoRows = $derived<Rows>([
    ["RNA Length", `${formatInt(data.length)} nt`],
    ...contentRows,
    ["GC Skew", signed(data.gc_skew, 3)],
    ["AU Skew", signed(data.au_skew, 3)],
  ]);
  const kozakRows = $derived<Rows>(
    kozak.available
      ? [
          ["Kozak Context", String(kozak.context)],
          ["Kozak Score", `${kozak.score}/3`],
          ["Kozak Classification", kozak.classification],
        ]
      : [["Kozak Context", "Unavailable"]],
  );
  const shineRows = $derived<Rows>(
    shine.detected
      ? [["Shine-Dalgarno", String(shine.motif)], ["SD Distance", `${shine.distance_to_start} nt`]]
      : [["Shine-Dalgarno", "Not detected"]],
  );
  const landscapeRows = $derived<Rows>([
    ["AUG Start Codons", formatInt(landscape.start_count)],
    ["Stop Codons", formatInt(landscape.stop_count)],
    ...(landscape.starts.first.length > 0 ? ([["AUG Positions", positions(landscape.starts.first)]] as Rows) : []),
    ...(landscape.stops.first.length > 0 ? ([["Stop Positions", positions(landscape.stops.first)]] as Rows) : []),
  ]);
</script>

<RnaFields title="Input context" rows={inputRows} />
<RnaFields title="Transcription information" rows={transcriptionRows} />
<RnaFields title="RNA sequence information" rows={infoRows} />

<section class="block">
  <h3>RNA base composition</h3>
  <table aria-label="RNA base composition">
    <thead><tr><th scope="col">Base</th><th scope="col" class="right">Count</th><th scope="col" class="right">Share</th></tr></thead>
    <tbody>
      {#each ["A", "U", "C", "G"] as base}
        <tr>
          <td>{base}</td>
          <td class="right">{formatInt(data.base_counts[base])}</td>
          <td class="right">{formatPercent(data.base_percentages[base])}</td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<RnaFields
  title="Molecular weight"
  rows={[
    ["Estimated ssRNA MW", mw.ambiguous ? `${formatInt(mw.min)} - ${formatInt(mw.max)} Da` : `${formatInt(mw.min)} Da`],
    ["Method", "Composition-based estimate"],
  ]}
/>
<RnaFields title="RNA sequence complexity" rows={[["Normalized Entropy", formatFixed(data.complexity, 3)]]} />
<RnaFields
  title="Codon statistics"
  rows={[
    ["Reading Frame", "Frame 0"],
    ["Resolved Codons", formatInt(codons.total_codons)],
    ["Unique Codons", formatInt(codons.unique_codons)],
    ["Codon Diversity", formatFixed(data.codon_diversity, 3)],
    ["GC3 Content", codons.gc3_content === null ? "Not available" : formatPercent(codons.gc3_content)],
    ["Interpretation", "Frame-dependent; coding relevance requires a valid CDS context"],
  ]}
/>
<RnaFields title="Translation initiation context" rows={[...kozakRows, ...shineRows]} />

<section class="block">
  <h3>Homopolymer regions</h3>
  <PagedTable
    label="Homopolymer regions" resultId={id} field="homopolymers" total={data.homopolymers.total}
    first={data.homopolymers.first} columns={REGION_COLUMNS} empty="None detected (minimum length: 4)."
  />
</section>
<RnaFields
  title="Poly-A / Poly-U regions"
  rows={[["Poly-A Regions", formatInt(data.poly_a.total)], ["Poly-U Regions", formatInt(data.poly_u.total)]]}
/>

<section class="block">
  <h3>RNA secondary structure screening</h3>
  <dl>
    <dt>Potential Hairpins</dt><dd>{formatInt(data.structure.hairpin_count)}</dd>
    <dt>Including G-U pairs</dt><dd>{formatInt(data.structure.hairpin_count_with_gu)}</dd>
    <dt>Method</dt><dd>Heuristic stem-loop screening</dd>
    <dt>Thermodynamics</dt><dd>Not calculated</dd>
  </dl>
  <PagedTable
    label="Hairpin screen" resultId={id} field="structure.hairpins" total={data.structure.hairpins.total}
    first={data.structure.hairpins.first.slice(0, 5)} columns={HAIRPIN_COLUMNS}
  />
</section>

<RnaFields
  title="RNA sequence quality"
  rows={[
    ["Standard Bases", formatInt(quality.standard_count)],
    ["Ambiguous Bases", formatInt(quality.ambiguous_count)],
    ["Invalid Symbols", formatInt(quality.invalid_count)],
    ["Ambiguous Content", `${formatFixed(quality.ambiguous_percentage)}%`],
    ["Status", qualityStatus(quality, true)],
  ]}
/>
{#if Object.keys(data.ambiguity.ambiguous_counts).length > 0}
  <RnaFields
    title="IUPAC ambiguous base composition"
    rows={Object.entries(data.ambiguity.ambiguous_counts).map(([code, count]) => [code, `${formatInt(count)} (${data.iupac_meanings[code] ?? ""})`])}
  />
{/if}
{#if data.ambiguity.ambiguous_positions.total > 0}
  <section class="block">
    <h3>Ambiguous positions</h3>
    <PagedTable
      label="Ambiguous positions" resultId={id} field="ambiguity.ambiguous_positions"
      total={data.ambiguity.ambiguous_positions.total} first={data.ambiguity.ambiguous_positions.first}
      columns={[
        { label: "Position", cell: (p: any) => formatInt(p.position_1_based), align: "right" },
        { label: "Base", cell: (p: any) => p.base },
        { label: "Could be", cell: (p: any) => (p.possibilities ?? []).join("/") },
      ]}
    />
  </section>
{/if}
{#if quality.invalid_positions.total > 0}
  <section class="block">
    <h3>Invalid symbols</h3>
    <PagedTable
      label="Invalid symbols" resultId={id} field="quality.invalid_positions" total={quality.invalid_positions.total}
      first={quality.invalid_positions.first}
      columns={[
        { label: "Position", cell: (p: any) => formatInt(p.position_1_based), align: "right" },
        { label: "Symbol", cell: (p: any) => p.symbol },
      ]}
    />
  </section>
{/if}

<RnaFields
  title="RNA strand transformations"
  rows={[
    ["Complement", data.complement.preview ?? data.complement.first],
    ["Reverse Complement", data.reverse_complement.preview ?? data.reverse_complement.first],
  ]}
/>
<RnaFields
  title="Sequence preview"
  rows={[
    ["DNA 5' -> 3'", data.dna_preview],
    ["RNA 5' -> 3'", data.rna.preview ?? data.rna.first],
  ]}
/>
<RnaFields
  title="Start / stop landscape"
  rows={landscapeRows}
  note="The first 20 positions are listed; the RNA Features tab lists them all."
/>
<RnaFields
  title="Three-frame translation preview"
  rows={data.translation_frames.frames.map((frame) => [`Frame +${frame.frame}`, frame.protein.first.slice(0, 60) || "-"])}
/>
<RnaFields
  title="Sequence feature screening"
  rows={[["Screening Score", `${data.feature_score.score}/100`], ["Screening Band", data.feature_score.classification]]}
/>
<RnaFields
  title="RNA summary"
  rows={[
    ["Length", `${formatInt(data.summary.length)} nt`],
    ["GC Content", formatPercent(data.summary.gc_content)],
    ["AU Content", formatPercent(data.summary.au_content)],
    ["Ambiguous Bases", formatInt(data.summary.ambiguous_count)],
    ["Invalid Symbols", formatInt(data.summary.invalid_count)],
    ["AUG Starts", formatInt(data.summary.start_count)],
    ["Stop Codons", formatInt(data.summary.stop_count)],
  ]}
/>

<section class="block">
  <h3>Scientific interpretation</h3>
  <ul>
    <li>The supplied DNA is interpreted as the coding (sense) strand in 5' -> 3' orientation.</li>
    <li>RNA is generated by replacing T with U while preserving IUPAC ambiguity.</li>
    <li>GC/AU content, skew and complexity are sequence-level descriptors.</li>
    <li>Codon statistics are frame-dependent and should only be interpreted as coding information when the RNA represents a CDS.</li>
    <li>Kozak and Shine-Dalgarno detection are sequence-based heuristics and do not prove translation initiation.</li>
    <li>
      Hairpin detection identifies candidate stem-loop motifs from Watson-Crick pairing (the G-U count also accepts
      wobble pairs) but does not calculate thermodynamic stability or minimum free energy.
    </li>
    <li>Poly-A/Poly-U regions are sequence motifs and do not by themselves prove RNA processing, termination or transcript stability.</li>
  </ul>
</section>

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 8px; font-size: 14px; }
  dl { display: grid; grid-template-columns: minmax(10rem, max-content) minmax(0, 1fr); gap: 3px 16px; margin: 0 0 8px; font-size: 13px; }
  dt { color: var(--muted); }
  dd { margin: 0; }
  table { border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 3px 14px 3px 0; border-bottom: 1px solid var(--line); }
  thead th { color: var(--muted); }
  .right { text-align: right; }
  ul { margin: 0; padding-left: 18px; font-size: 13px; }
  li { margin-bottom: 3px; }
</style>
