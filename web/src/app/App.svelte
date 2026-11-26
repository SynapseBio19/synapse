<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { onMount } from "svelte";
  import Shell from "./components/Shell.svelte";
  import { isComputer, readDeviceEnv } from "./device/gate";
  import { EngineClient } from "./engine/client";
  import type { EngineStatus } from "./engine/protocol";
  import type { NoticeItem } from "./modules";

  let device: "unknown" | "phone" | "computer" = $state("unknown");
  let status: EngineStatus = $state("loading");
  let notices: NoticeItem[] = $state([]);
  let client: EngineClient | null = null;

  onMount(() => {
    // The gate decides before any Worker exists: phones never boot the engine.
    if (!isComputer(readDeviceEnv())) {
      device = "phone";
      return;
    }
    device = "computer";
    client = new EngineClient(
      () => new Worker(new URL("./engine/engine.worker.ts", import.meta.url), { type: "module" }),
    );
    const off = client.onStatus((next) => (status = next));
    if (import.meta.env.DEV || new URLSearchParams(location.search).get("test") === "1") {
      (window as unknown as { __engine: EngineClient }).__engine = client;
    }
    client.boot().catch(() => undefined);
    return off;
  });

  async function cancel() {
    try {
      await client?.cancel();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      notices = [...notices, { level: "error", text: message }];
    }
  }
</script>

{#if device === "phone"}
  <main class="gate" data-testid="app-root">
    <h1>Synapse is designed for use on a computer</h1>
    <p>
      The analysis workbench needs a larger screen and a mouse or trackpad. You can read about Synapse, its
      methods and its validation on this device.
    </p>
    <a href="/">Back to synapse-gen.com</a>
  </main>
{:else if device === "computer"}
  <Shell {status} {notices} onCancel={cancel} />
{/if}

<style>
  .gate { max-width: 32rem; margin: 0 auto; padding: 48px 20px; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { color: var(--muted); line-height: 1.5; }
  a { color: var(--cyan); }
</style>
