<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { onMount } from "svelte";
  import { EngineClient } from "./engine/client";
  import type { EngineStatus } from "./engine/protocol";

  let status: EngineStatus = $state("loading");

  onMount(() => {
    const client = new EngineClient(
      () => new Worker(new URL("./engine/engine.worker.ts", import.meta.url), { type: "module" }),
    );
    const off = client.onStatus((next) => (status = next));
    if (import.meta.env.DEV || new URLSearchParams(location.search).get("test") === "1") {
      (window as unknown as { __engine: EngineClient }).__engine = client;
    }
    client.boot().catch(() => undefined);
    return off;
  });
</script>

<div data-testid="app-root">
  SYNAPSE app <span data-testid="engine-status">{status}</span>
</div>
