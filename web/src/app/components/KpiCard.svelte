<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  let { label, value, note }: { label: string; value: string; note?: string } = $props();
</script>

<div class="kpi">
  <div class="l">{label}</div>
  <div class="v">{value}</div>
  {#if note}<div class="n">{note}</div>{/if}
</div>

<style>
  .kpi { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; min-width: 0; }
  .l { font-size: 12px; color: var(--muted); }
  .v { font-size: 20px; font-weight: 600; margin-top: 2px; overflow-wrap: anywhere; }
  .n { font-size: 12px; color: var(--muted); margin-top: 2px; }
</style>
