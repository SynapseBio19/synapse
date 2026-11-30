<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import ModuleFrame from "../../src/app/components/ModuleFrame.svelte";
  import type { ResultView, RunStatus } from "../../src/app/state/session.svelte";

  let { tabs, current, status, view, onRunAgain, onTab }: {
    tabs: { id: string; label: string }[]; current: string; status: RunStatus; view: ResultView | null;
    onRunAgain: () => void; onTab?: (id: string) => void;
  } = $props();
</script>

<ModuleFrame {tabs} {current} {status} {view} {onRunAgain} {onTab}>
  {#snippet settings()}<p>the settings</p>{/snippet}
  {#snippet kpis()}<p>the kpis</p>{/snippet}
  {#snippet body(tab)}<p data-testid="body">body of {tab}</p>{/snippet}
</ModuleFrame>
