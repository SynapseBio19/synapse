<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Restriction Overview" and "Complete Restriction Report": the terminal's report (print_restriction_report) of the
  // engine's analysis. The overview shows its sequence, enzyme, digest, cutter and interpretation sections; the
  // complete report adds the restriction map, gel bands, multiple-site warnings, recommended pairs and site events.
  // Every value is the engine's; positions are shown as the engine gives them (1-based).
  import Notice from "../../components/Notice.svelte";
  import type { ResultView } from "../../state/session.svelte";
  import PagedTable from "../rna/PagedTable.svelte";
  import FragmentTable from "./FragmentTable.svelte";
  import { abundance, capitalize, interpretation, num, type EnzymeDatabase } from "./restrictionFormat";

  let { view, complete, database }: { view: ResultView; complete: boolean; database: EnzymeDatabase | null } = $props();
  const data = $derived(view.data as any);
  const digest = $derived(data.digest);
  const ambiguous = $derived(data.sequence_status?.ambiguous_positions ?? { total: 0, first: [] });
  const stats = $derived(data.site_statistics);

  const mapColumns = [
    { label: "Enzyme", cell: (s: any) => s.enzyme },
    { label: "Site", cell: (s: any) => num(s.site_position), align: "right" as const },
    { label: "Cut top / bottom", cell: (s: any) => `${num(s.top_cut)} / ${num(s.bottom_cut)}`, align: "right" as const },
    { label: "Cut type", cell: (s: any) => s.cut_type },
    { label: "Overhang type", cell: (s: any) => s.overhang_type },
    { label: "Overhang", cell: (s: any) => s.overhang_sequence || "-", mono: true },
    { label: "Status", cell: (s: any) => s.match_status ?? "UNKNOWN" },
  ];
  const bandColumns = [
    { label: "Size (bp)", cell: (b: any) => num(b.size), align: "right" as const },
    { label: "Fragments", cell: (b: any) => num(b.copies), align: "right" as const },
    { label: "Relative abundance", cell: (b: any) => abundance(b.relative_abundance), align: "right" as const },
  ];
</script>

<section>
  <h2>Sequence</h2>
  <dl>
    <dt>Length</dt><dd>{num(data.sequence_length)} bp</dd>
    <dt>Topology</dt><dd>{capitalize(data.topology)}</dd>
    <dt>Enzymes analyzed</dt><dd>{num(data.enzymes.length)}</dd>
    {#if ambiguous.total > 0}
      <dt>IUPAC ambiguous bases</dt>
      <dd>{num(ambiguous.total)} (positions: {ambiguous.first.slice(0, 20).map(num).join(", ")}{ambiguous.total > 20 ? "…" : ""})</dd>
    {/if}
  </dl>
</section>

<section>
  <h2>Restriction enzymes</h2>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="wrap" role="region" aria-label="Restriction enzymes, scrollable" tabindex="0">
    <table aria-label="Restriction enzymes">
      <thead>
        <tr><th scope="col">Enzyme</th><th scope="col">Recognition</th><th scope="col" class="right">Sites</th><th scope="col" class="right">Confirmed</th><th scope="col" class="right">Possible</th><th scope="col">Type</th></tr>
      </thead>
      <tbody>
        {#each data.enzymes as name}
          {@const e = data.enzyme_results[name]}
          <tr>
            <td>{name}</td><td class="mono">{e.recognition_sequence}</td>
            <td class="right">{num(e.site_count)}</td><td class="right">{num(e.confirmed_site_count)}</td><td class="right">{num(e.possible_site_count)}</td>
            <td>{e.cut_type}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>

{#if complete}
  <section>
    <h2>Restriction map</h2>
    <PagedTable
      label="Restriction map" resultId={view.result_id} field="restriction_map" total={data.restriction_map.total}
      first={data.restriction_map.first} columns={mapColumns} empty="No restriction sites detected."
    />
  </section>
{/if}

<section>
  <h2>Digest</h2>
  <dl>
    <dt>Enzyme cut events</dt><dd>{num(digest.cut_count)}</dd>
    <dt>Physical cut boundaries</dt><dd>{num(digest.unique_cut_count)}</dd>
    <dt>Expected fragments</dt><dd>{num(digest.fragment_count)}</dd>
  </dl>
  <FragmentTable resultId={view.result_id} field="digest.fragments" fragments={digest.fragments} lookup={{ length: data.sequence_length, database, sites: data.restriction_map.first, cuts: digest.cuts.first }} />
</section>

{#if complete}
  <section>
    <h2>Predicted gel bands</h2>
    <PagedTable
      label="Predicted gel bands" resultId={view.result_id} field="gel_bands" total={data.gel_bands.total}
      first={data.gel_bands.first} columns={bandColumns} empty="No bands available."
    />
  </section>
{/if}

<section>
  <h2>Unique cutters</h2>
  <p>{data.unique_cutters.join(", ") || "None detected."}</p>
  <h2>Non-cutting enzymes</h2>
  <p>{data.non_cutters.join(", ") || "None detected."}</p>
</section>

{#if complete}
  <section>
    <h2>Multiple-site warnings</h2>
    {#if data.internal_sites.length === 0}
      <p>No multiple-site warnings detected.</p>
    {:else}
      {#each data.internal_sites as site}
        <Notice
          level="warning"
          text={`${site.enzyme} has ${num(site.site_count)} sites at ${site.positions.first.map(num).join(", ")}${site.positions.total > site.positions.first.length ? ` (${num(site.positions.first.length)} of ${num(site.positions.total)} positions shown)` : ""}`}
        />
      {/each}
    {/if}
  </section>

  <section>
    <h2>Recommended enzyme pairs</h2>
    {#if data.recommended_pairs.length === 0}
      <p>No suitable enzyme pairs detected.</p>
    {:else}
      <ol class="pairs">
        {#each data.recommended_pairs as pair}
          <li>
            <span class="pair">{pair.enzyme_a} + {pair.enzyme_b} ({pair.score}/{pair.maximum})</span>
            <ul>
              {#each pair.reasons as reason}<li><span class="mark">+</span> {reason}</li>{/each}
              {#each pair.warnings as warning}<li><span class="mark">!</span> {warning}</li>{/each}
            </ul>
          </li>
        {/each}
      </ol>
    {/if}
  </section>
{/if}

<section>
  <h2>Interpretation</h2>
  <p>{interpretation(digest.cut_count, data.topology)}</p>
  {#if complete && stats}
    <p>Site events: {num(stats.total_site_events)} | confirmed: {num(stats.confirmed_site_events)} | possible: {num(stats.possible_site_events)}</p>
  {/if}
  <p class="muted">
    This is sequence-level in-silico analysis. Experimental digestion depends on enzyme-specific conditions, DNA
    context, methylation and other laboratory factors.
  </p>
</section>

<style>
  section { margin: 0 0 18px; }
  h2 { font-size: 15px; margin: 0 0 6px; }
  p { margin: 0 0 8px; }
  .muted { color: var(--muted); font-size: 13px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 16px; margin: 0 0 8px; }
  dt { color: var(--muted); }
  dd { margin: 0; }
  .wrap { overflow-x: auto; max-height: 24rem; overflow-y: auto; border: 1px solid var(--line); border-radius: 8px; }
  .wrap:focus-visible { outline: 2px solid var(--cyan); }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 4px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  thead th { position: sticky; top: 0; background: var(--panel2); color: var(--muted); font-weight: 600; }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .pairs { margin: 0; padding-left: 20px; }
  .pair { font-weight: 600; }
  .pairs ul { list-style: none; margin: 4px 0 8px; padding-left: 4px; }
  .mark { display: inline-block; width: 1em; font-weight: 700; font-family: ui-monospace, Consolas, monospace; }
</style>
