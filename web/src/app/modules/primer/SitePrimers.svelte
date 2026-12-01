<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The result of Design Primers Around a Restriction Site (print_restriction_site_design): the site, the regions the
  // primers are searched in, the amplicons with their predicted digest, and the design report of the pairs.
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import type { ResultView } from "../../state/session.svelte";
  import DesignReport from "./DesignReport.svelte";
  import { ampliconText, regionText } from "./primerFormat";

  let { view }: { view: ResultView } = $props();
  const data = $derived(view.data as any);
  const digests = $derived(data.amplicon_digests.first as any[]);
  const warnings = $derived((data.warnings as string[]).filter((w) => !view.warnings.includes(w)));
  const fragments = (item: any) => {
    const list = item.fragment_lengths;
    return `${list.first.map(formatInt).join(" + ")}${list.total > list.first.length ? " + …" : ""}`;
  };
</script>

<section aria-label="Restriction site design">
  <dl class="facts" data-testid="site-summary">
    <dt>Enzyme</dt><dd>{data.enzyme}</dd>
    <dt>Site</dt><dd>{regionText([data.site_start, data.site_end])} (1-based)</dd>
    <dt>Forward primers in</dt><dd data-testid="site-forward-region">{regionText(data.forward_region)}</dd>
    <dt>Reverse primers in</dt><dd data-testid="site-reverse-region">{regionText(data.reverse_region)}</dd>
  </dl>

  <h3>Amplicons and predicted digest</h3>
  {#if digests.length === 0}
    <p class="muted">No amplicon containing the site was designed.</p>
  {:else}
    <div class="wrap" role="region" aria-label="Amplicons and predicted digest, scrollable" tabindex="0">
      <table aria-label="Amplicons and predicted digest">
        <thead>
          <tr><th scope="col">Rank</th><th scope="col">Amplicon</th><th scope="col" class="right">Length</th><th scope="col" class="right">Sites</th><th scope="col">Fragments (bp)</th></tr>
        </thead>
        <tbody>
          {#each digests as item}
            <tr>
              <th scope="row">{item.rank}</th>
              <td>{ampliconText(item)}</td>
              <td class="right">{formatInt(item.amplicon_length)} bp</td>
              <td class="right">{item.sites_in_amplicon}</td>
              <td>{fragments(item)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
  {#each warnings as text}<Notice level="warning" {text} />{/each}

  <h3>Primer pairs</h3>
  <DesignReport {view} report={data.report} notes={data.thermodynamic_notes} />
</section>

<style>
  section { display: flex; flex-direction: column; gap: 6px; }
  h3 { font-size: 15px; margin: 12px 0 4px; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; font-size: 13px; }
  dt { color: var(--muted); }
  dd { margin: 0; }
  .muted { color: var(--muted); margin: 0; font-size: 13px; }
  .wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 8px; }
  .wrap:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 4px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; font-weight: normal; }
  thead th { background: var(--panel2); color: var(--muted); font-weight: 600; }
  .right { text-align: right; }
</style>
