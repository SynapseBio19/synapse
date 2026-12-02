<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // A module's self-test as the terminal prints it: "[PASS] name" or "[FAIL] name" per check, then "N/N tests passed."
  // The names and the numbers are the engine's.
  let { tests, passed, total }: { tests: { name: string; passed: boolean }[]; passed: number; total: number } = $props();
</script>

<section class="block" aria-label="Self-test results" data-testid="self-test">
  <ul class="rows">
    {#each tests as test (test.name)}
      <li class:fail={!test.passed}>{`[${test.passed ? "PASS" : "FAIL"}] ${test.name}`}</li>
    {/each}
  </ul>
  <p class="total" class:fail={passed !== total}>{passed}/{total} tests passed.</p>
</section>

<style>
  .block { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; min-width: 0; }
  .rows { list-style: none; margin: 0; padding: 0; font-family: ui-monospace, Consolas, monospace; font-size: 13px; columns: 2 18rem; }
  .rows li { padding: 1px 0; overflow-wrap: anywhere; }
  .fail { color: var(--red); }
  .total { margin: 8px 0 0; font-weight: 600; }
</style>
