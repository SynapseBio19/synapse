<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Digest & Gel Analysis": the terminal's digest view. The counts, the methylation notes, the Type IIS cuts, the
  // fragments and the predicted gel bands, with the gel drawn from the engine's band data.
  import Notice from "../../components/Notice.svelte";
  import type { ResultView } from "../../state/session.svelte";
  import PagedTable from "../rna/PagedTable.svelte";
  import FragmentTable from "./FragmentTable.svelte";
  import Gel from "./Gel.svelte";
  import { abundance, num, TYPE_IIS_NOTE, type EnzymeDatabase } from "./restrictionFormat";

  let { view, database }: { view: ResultView; database: EnzymeDatabase | null } = $props();
  const data = $derived(view.data as any);
  const notes = $derived(Object.entries((data.methylation_notes ?? {}) as Record<string, string>));
  const iis = $derived(data.type_iis_cuts as { total: number; first: any[] });
  const bands = $derived(data.gel_bands as { total: number; first: any[] });

  const iisColumns = [
    { label: "Enzyme", cell: (c: any) => c.enzyme },
    { label: "Strand", cell: (c: any) => c.strand },
    { label: "Site", cell: (c: any) => num(c.site_position_1based), align: "right" as const },
    { label: "Top cut", cell: (c: any) => `after ${num(c.top_cut_0based)}`, align: "right" as const },
    { label: "Bottom cut", cell: (c: any) => `after ${num(c.bottom_cut_0based)}`, align: "right" as const },
    { label: "Overhang", cell: (c: any) => c.cut_info?.overhang || "-", mono: true },
  ];
  const bandColumns = [
    { label: "Size (bp)", cell: (b: any) => num(b.size), align: "right" as const },
    { label: "Fragments", cell: (b: any) => num(b.copies), align: "right" as const },
    { label: "Relative abundance", cell: (b: any) => abundance(b.relative_abundance), align: "right" as const },
  ];
</script>

<section>
  <h2>Digest</h2>
  <dl>
    <dt>Topology</dt><dd>{data.topology === "circular" ? "Circular" : "Linear"}</dd>
    <dt>Enzymes</dt><dd>{data.enzymes.join(", ")}</dd>
    <dt>Cut events</dt><dd>{num(data.cut_count)}</dd>
    <dt>Cut boundaries</dt><dd>{num(data.unique_cut_count)}</dd>
    <dt>Fragments</dt><dd>{num(data.fragment_count)}</dd>
  </dl>
  {#if data.possible_cuts.total > 0}
    <Notice
      level="note"
      text={`${num(data.possible_cuts.total)} ambiguity-dependent site(s) (IUPAC symbols such as N inside the recognition sequence) were NOT counted as cuts.`}
    />
  {/if}
  {#each notes as [enzyme, note]}
    <Notice level="note" text={`Methylation note (${enzyme}): ${note}`} />
  {/each}
</section>

{#if iis.total > 0}
  <section>
    <h2>Type IIS cuts</h2>
    <PagedTable label="Type IIS cuts" resultId={view.result_id} field="type_iis_cuts" total={iis.total} first={iis.first} columns={iisColumns} />
    <p class="muted">{TYPE_IIS_NOTE}</p>
  </section>
{/if}

<section>
  <h2>Fragments</h2>
  <FragmentTable resultId={view.result_id} field="fragments" fragments={data.fragments} lookup={{ length: data.sequence_length, database, sites: [], cuts: [...data.cuts.first, ...iis.first] }} />
</section>

<section>
  <h2>Predicted gel bands</h2>
  {#if bands.total === 0}
    <p class="muted">No bands available.</p>
  {:else}
    <div class="gel">
      <Gel bands={bands.first} total={bands.total} />
      <div class="bands">
        <PagedTable
          label="Predicted gel bands" resultId={view.result_id} field="gel_bands" total={bands.total} first={bands.first}
          columns={bandColumns}
        />
      </div>
    </div>
  {/if}
</section>

<style>
  section { margin: 0 0 18px; }
  h2 { font-size: 15px; margin: 0 0 6px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 16px; margin: 0 0 8px; }
  dt { color: var(--muted); }
  dd { margin: 0; }
  .muted { color: var(--muted); font-size: 13px; margin: 6px 0 0; }
  .gel { display: flex; flex-wrap: wrap; gap: 16px 24px; align-items: flex-start; }
  .bands { flex: 1 1 14rem; min-width: 0; }
</style>
