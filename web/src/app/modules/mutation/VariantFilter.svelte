<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // "Filter Variants" (terminal choice 4): the engine's `VariantFilter` fields as a form, starting from the engine's
  // own defaults. The terminal asks five questions; the page offers all fourteen. The filter view is kept beside the
  // working set (the set itself is not changed); Passed and Failed are the engine's counts, each failed variant with
  // the reasons the engine gives.
  import Notice from "../../components/Notice.svelte";
  import { formatInt } from "../../format/numbers";
  import { variants } from "../../state/variants.svelte";
  import ProteinFields from "../protein/ProteinFields.svelte";
  import VariantTable from "./VariantTable.svelte";
  import type { Listing, VariantItem } from "./variantFormat";

  const uid = $props.id();
  const busy = $derived(variants.status === "running");

  type Kind = "number" | "count" | "set" | "flag";
  const FIELDS: { key: string; label: string; kind: Kind; hint?: string }[] = [
    { key: "minimum_quality", label: "Minimum QUAL", kind: "number" },
    { key: "maximum_quality", label: "Maximum QUAL", kind: "number" },
    { key: "minimum_allele_frequency", label: "Minimum AF", kind: "number" },
    { key: "maximum_allele_frequency", label: "Maximum AF", kind: "number" },
    { key: "minimum_allele_count", label: "Minimum allele count", kind: "count" },
    { key: "maximum_allele_count", label: "Maximum allele count", kind: "count" },
    { key: "allowed_filter_statuses", label: "Allowed FILTER values", kind: "set", hint: "comma-separated, e.g. PASS" },
    { key: "variant_types", label: "Variant types", kind: "set", hint: "comma-separated, e.g. SNV, INSERTION" },
    { key: "chromosomes", label: "Chromosomes/contigs", kind: "set", hint: "comma-separated" },
    { key: "genes", label: "Genes", kind: "set", hint: "comma-separated" },
    { key: "consequences", label: "Consequences", kind: "set", hint: "comma-separated" },
    { key: "require_pass", label: "Require FILTER=PASS", kind: "flag" },
    { key: "include_unknown_quality", label: "Include variants with unknown QUAL", kind: "flag" },
    { key: "include_unknown_frequency", label: "Include variants with unknown AF", kind: "flag" },
  ];

  /** The form's text of an engine value: empty for none. */
  function textOf(value: unknown): string {
    return value === null || value === undefined ? "" : Array.isArray(value) ? value.join(", ") : String(value);
  }

  // The form starts from the engine's defaults (and keeps what the user typed after that).
  let form: Record<string, string | boolean> | null = $state(null);
  $effect(() => {
    const defaults = variants.defaults;
    if (defaults && form === null) {
      // A filter view that came back with the session (a reload) shows the criteria that made it.
      const start = { ...defaults, ...(variants.criteria ?? {}) };
      form = Object.fromEntries(
        FIELDS.map((f) => [f.key, f.kind === "flag" ? Boolean(start[f.key]) : textOf(start[f.key])]),
      );
    }
  });

  /** The typed text as the engine's field: a number, or the text itself (the engine's ERROR names the field). */
  function criteria(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const f of FIELDS) {
      const value = form?.[f.key];
      if (f.kind === "flag") out[f.key] = Boolean(value);
      else if (f.kind === "set") {
        const items = String(value ?? "").split(",").map((s) => s.trim()).filter((s) => s !== "");
        out[f.key] = items.length > 0 ? items : null;
      } else {
        const text = String(value ?? "").trim();
        out[f.key] = text === "" ? null : Number.isFinite(Number(text)) ? Number(text) : text;
      }
    }
    return out;
  }

  function run(event: Event) {
    event.preventDefault();
    void variants.filterBy(criteria());
  }

  const view = $derived(variants.filter);
  const data = $derived(view ? (view.data as unknown as { passed: Listing<VariantItem[]>; failed: Listing<VariantItem[]> }) : null);
</script>

{#if variants.count === 0}
  <Notice level="note" text="No variants loaded." />
{:else if form}
  <form class="card" aria-label="Filter Variants" novalidate onsubmit={run}>
    <div class="grid">
      {#each FIELDS.filter((f) => f.kind !== "flag") as f (f.key)}
        <div class="field">
          <label for="{uid}-{f.key}">{f.label}</label>
          <input id="{uid}-{f.key}" bind:value={form[f.key] as string} autocomplete="off" aria-describedby={f.hint ? `${uid}-${f.key}-hint` : undefined} />
          {#if f.hint}<span id="{uid}-{f.key}-hint" class="hint">{f.hint}</span>{/if}
        </div>
      {/each}
    </div>
    <div class="flags">
      {#each FIELDS.filter((f) => f.kind === "flag") as f (f.key)}
        <label class="check"><input type="checkbox" bind:checked={form[f.key] as boolean} /> {f.label}</label>
      {/each}
    </div>
    <p class="hint">Empty fields do not filter. The filter view is kept beside the loaded variants; the loaded set is not changed.</p>
    <button type="submit" class="btn primary" disabled={busy}>Filter variants</button>
  </form>
  {#if view && data}
    <ProteinFields
      title="Filter result"
      rows={[["Passed", formatInt(data.passed.total)], ["Failed", formatInt(data.failed.total)]]}
    />
    {#each view.warnings as warning}<Notice level="warning" text={warning} />{/each}
    <section class="block" aria-labelledby="{uid}-failed">
      <h3 id="{uid}-failed">Filter failures</h3>
      <VariantTable label="Filter failures" resultId={view.result_id} field="failed" list={data.failed} reasons empty="No variant failed the filter." />
    </section>
    <section class="block" aria-labelledby="{uid}-passed">
      <h3 id="{uid}-passed">Passed variants</h3>
      <VariantTable label="Passed variants" resultId={view.result_id} field="passed" list={data.passed} empty="No variant passed the filter." />
    </section>
  {/if}
{/if}

<style>
  .card { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; }
  .grid { display: flex; flex-wrap: wrap; gap: 10px 16px; }
  .field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted); }
  .field input { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; font: inherit; width: 13rem; max-width: 100%; box-sizing: border-box; }
  .field input:focus-visible, .check input:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .flags { display: flex; flex-wrap: wrap; gap: 6px 18px; }
  .check { font-size: 13px; }
  .hint { margin: 0; font-size: 12px; color: var(--muted); }
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; min-width: 0; }
  h3 { margin: 0 0 6px; font-size: 14px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn.primary { background: var(--cyan); color: #04121c; border-color: var(--cyan); font-weight: 600; }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
