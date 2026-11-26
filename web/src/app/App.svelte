<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { onMount } from "svelte";
  import Shell from "./components/Shell.svelte";
  import { isComputer, readDeviceEnv } from "./device/gate";
  import { EngineClient } from "./engine/client";
  import type { EngineStatus } from "./engine/protocol";
  import RecordSwitcher from "./components/RecordSwitcher.svelte";
  import StartPage from "./components/StartPage.svelte";
  import { labelOf, type ModuleId } from "./modules";
  import { session } from "./state/session.svelte";

  let device: "unknown" | "phone" | "computer" = $state("unknown");
  let status: EngineStatus = $state("loading");
  let current: ModuleId = $state("overview");
  let startOpen = $state(false);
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
    session.attach(client);
    const off = client.onStatus((next) => (status = next));
    if (import.meta.env.DEV || new URLSearchParams(location.search).get("test") === "1") {
      (window as unknown as { __engine: EngineClient }).__engine = client;
    }
    client.boot().catch(() => undefined);
    return off;
  });

  /** After the first load the app opens Sequence overview, as the terminal does. */
  async function load(action: () => Promise<unknown>) {
    const first = session.records.length === 0;
    await action();
    if (session.records.length > 0) {
      startOpen = false;
      if (first) {
        current = "overview";
        // Like the terminal, run the overview right away; an engine error shows as a notice.
        await session.run("overview");
      }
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
  <Shell
    {status}
    bind:current
    notices={session.notices}
    onCancel={() => session.cancel()}
    onDismiss={(notice) => session.dismissNotice(notice)}
    onLoad={() => (startOpen = true)}
    {recordSwitcher}
    {view}
  />
{/if}

{#snippet recordSwitcher()}
  <RecordSwitcher records={session.records} selected={session.selected} onSelect={(i) => session.selectRecord(i)} />
{/snippet}

{#snippet view(id: ModuleId)}
  {#if session.records.length === 0 || startOpen}
    <StartPage
      onFiles={(files) => load(() => session.loadFiles(files))}
      onPaste={(text) => load(() => session.loadText("pasted-sequence.txt", text))}
      onExample={(file) => load(() => session.loadExample(file))}
    />
  {:else}
    <h1 class="module">{labelOf(id)}</h1>
    <p class="muted">Available in a coming version of the web app</p>
  {/if}
{/snippet}

<style>
  .module { font-size: 20px; margin: 0 0 8px; }
  .muted { color: var(--muted); margin: 0; }
  .gate { max-width: 32rem; margin: 0 auto; padding: 48px 20px; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { color: var(--muted); line-height: 1.5; }
  a { color: var(--cyan); }
</style>
