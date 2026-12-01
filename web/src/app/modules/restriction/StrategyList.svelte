<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The Automatic Cloning Planner's report (terminal: print_planner_report): counts, the best strategy, and the
  // ranked strategies, or the engine's diagnostics when no strategy could be evaluated.
  import { num } from "./restrictionFormat";
  import StrategyCard from "./StrategyCard.svelte";

  let { data, showList }: { data: any; showList: boolean } = $props();

  const ranked: any[] = $derived(data.strategies?.first ?? []);
  const unlisted = $derived((data.strategies?.total ?? 0) - ranked.length);
  const roles = $derived(
    (["vector", "insert"] as const).filter((role) => (data.diagnostics?.[role]?.enzyme_diagnostics ?? []).length > 0),
  );
</script>

<p class="counts">
  <span>Status: {data.status}</span> ·
  <span>Strategies evaluated: {num(data.evaluated_count)}</span> ·
  <span>Valid strategies: {num(data.valid_count)}</span> ·
  <span>Rejected strategies: {num(data.rejected_count)}</span>
</p>

{#if data.best}
  <section data-testid="best-strategy" aria-labelledby="best-heading">
    <h3 id="best-heading">Best strategy</h3>
    <StrategyCard strategy={data.best} reasons={data.design_reasons} detailed={true} />
  </section>
  {#if showList}
    <section aria-labelledby="ranked-heading">
      <h3 id="ranked-heading">Ranked strategies</h3>
      <ol data-testid="strategy-list" class="ranked">
        {#each ranked as strategy, i (i)}
          <li><span class="rank">{i + 1}.</span><StrategyCard {strategy} /></li>
        {/each}
      </ol>
      {#if unlisted > 0}
        <p class="more">Showing the first {num(ranked.length)} of {num(data.strategies.total)} strategies.</p>
      {/if}
    </section>
  {/if}
{:else}
  <section aria-labelledby="none-heading">
    <h3 id="none-heading">No strategy available</h3>
    <p>{data.diagnostics?.primary_reason ?? "No cloning strategy could be evaluated."}</p>
    {#if (data.diagnostics?.recommendations ?? []).length > 0}
      <h4>Recommendations</h4>
      {#each data.diagnostics.recommendations as recommendation (recommendation)}<p class="line">{recommendation}</p>{/each}
    {/if}
    {#each roles as role (role)}
      <table class="diag" aria-label={`${role === "vector" ? "Vector" : "Insert"} site diagnostics`}>
        <thead><tr><th scope="col">Enzyme</th><th scope="col">Sites</th><th scope="col">Status</th><th scope="col">Site positions</th></tr></thead>
        <tbody>
          {#each data.diagnostics[role].enzyme_diagnostics as row (row.enzyme)}
            <tr>
              <th scope="row">{row.enzyme}</th><td>{num(row.site_count)}</td><td>{row.status}</td>
              <td>{row.sites.first.map(num).join(", ") || "-"}{row.sites.total > row.sites.first.length ? ` (first ${num(row.sites.first.length)} of ${num(row.sites.total)})` : ""}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/each}
  </section>
{/if}

<style>
  .counts { color: var(--muted); font-size: 13px; margin: 0 0 8px; }
  h3 { font-size: 16px; margin: 14px 0 6px; }
  h4 { font-size: 13px; margin: 10px 0 4px; color: var(--muted); }
  .ranked { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .ranked li { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; display: flex; gap: 10px; }
  .rank { font-weight: 600; color: var(--muted); }
  .more { color: var(--muted); font-size: 13px; }
  .diag { border-collapse: collapse; margin: 8px 0; font-size: 13px; }
  .diag th, .diag td { text-align: left; padding: 4px 10px; border-bottom: 1px solid var(--line); }
  .line { margin: 0 0 2px; }
</style>
