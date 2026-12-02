<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Variants in binding sites" after a primer or guide design (ui/variant_check.py `print_variant_check`): the variants
  // of the VCF contig mapped onto the loaded sequence that fall into the binding sites of the top designs. The engine
  // decides everything (the mapping, the sites, the severity); the page lists what the bridge returns. Nothing shows
  // while the sequence has no mapping. It reads again when the design result or the variant mapping changes, and
  // never shows the check of an older result.
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { session, type BindingCheck } from "../../state/session.svelte";
  import { variants } from "../../state/variants.svelte";

  let { resultId }: { resultId: string } = $props();

  let check: { id: string; contig: string | null; set: string | null; value: BindingCheck } | null = $state.raw(null);

  $effect(() => {
    const id = resultId;
    const contig = variants.mappedContig;
    // The set of variants itself (a new load, an added variant, a normalize) changes the mapping's variants too.
    const set = variants.view?.result_id ?? null;
    let live = true;
    void session.variantsInBindingSites(id).then((value) => {
      if (!live) return;
      check = value ? { id, contig, set, value } : null;
    });
    return () => {
      live = false;
    };
  });

  // A check is shown only for the design result, contig and variant set it was read for: it is hidden as soon as
  // one of them changes, before the new reply arrives.
  const shown = $derived(
    check && check.id === resultId && check.contig === variants.mappedContig && check.set === (variants.view?.result_id ?? null)
      ? check.value : null,
  );
</script>

{#if shown}
  <section class="check" aria-labelledby="{resultId}-variants" data-testid="binding-variants">
    <h3 id="{resultId}-variants">Variants in binding sites</h3>
    <dl class="facts">
      <dt>VCF contig</dt><dd data-testid="binding-contig">{shown.contig}</dd>
      <dt>Variants on the contig</dt><dd>{formatInt(shown.variants_on_contig)}</dd>
      <dt>Designs checked</dt><dd>{shown.designs_checked}</dd>
    </dl>
    {#if shown.findings.length === 0}
      <Notice level="note" text="No variant lies in a binding site of these designs." />
    {:else}
      <div class="wrap" role="region" aria-label="Variants in binding sites, scrollable" tabindex="0">
        <table aria-label="Variants in binding sites">
          <thead><tr><th scope="col">Design</th><th scope="col">Variant</th><th scope="col">Severity</th><th scope="col">Region</th></tr></thead>
          <tbody>
            {#each shown.findings as item, i (i)}
              <tr data-testid="binding-finding">
                <td>{item.feature}</td>
                <td class="mono" data-testid="finding-variant">{formatInt(item.position)} {item.reference}&gt;{item.alternative}</td>
                <td data-testid="finding-severity">{item.severity}</td>
                <td>{item.region}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <Notice level="warning" text="A variant in a binding site can reduce binding or cutting; HIGH means the primer's 3' end or the guide's seed or PAM." />
    {/if}
  </section>
{/if}

<style>
  .check { margin-top: 18px; }
  h3 { font-size: 15px; margin: 0 0 8px; }
  .facts { display: grid; grid-template-columns: max-content 1fr; gap: 2px 14px; margin: 0 0 10px; font-size: 13px; }
  .facts dt { color: var(--muted); }
  .facts dd { margin: 0; }
  .wrap { overflow-x: auto; margin-bottom: 10px; }
  table { border-collapse: collapse; font-size: 13px; width: 100%; }
  th, td { text-align: left; padding: 4px 10px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  th { color: var(--muted); font-weight: 600; }
  .mono { font-family: ui-monospace, Consolas, monospace; }
  .wrap:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
