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
    // After the first load the app opens a module, as the terminal does: the overview for
    // nucleotide records, the Protein module for a protein record.
    session.onFirstLoad = (record) => {
      startOpen = false;
      const usable = record.type_evidence !== "INVALID" && record.type_evidence !== "AMBIGUOUS";
      current = usable && record.alphabet === "PROTEIN" ? "protein" : "overview";
    };
    const off = client.onStatus((next) => (status = next));
    if (import.meta.env.DEV || new URLSearchParams(location.search).get("test") === "1") {
      (window as unknown as { __engine: EngineClient; __session: typeof session }).__engine = client;
      (window as unknown as { __session: typeof session }).__session = session;
    }
    client.boot().catch(() => undefined);
    return off;
  });

  /** A load that leaves records behind closes the start page. */
  async function load(action: () => Promise<unknown>) {
    await action();
    if (session.records.length > 0) startOpen = false;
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
      disabled={session.loading}
    />
  {:else}
    {#if session.selected?.type_evidence === "AMBIGUOUS"}
      {@const target = session.selected.index}
      <div class="declare" role="group" aria-label="Declare the type">
        <span>Declare the type:</span>
        <button type="button" class="btn" onclick={() => session.declareType(target, "DNA")}>DNA</button>
        <button type="button" class="btn" onclick={() => session.declareType(target, "RNA")}>RNA</button>
        <button type="button" class="btn" onclick={() => session.declareType(target, "PROTEIN")}>Protein</button>
      </div>
    {/if}
    <h1 class="module">{labelOf(id)}</h1>
    <p class="muted">Available in a coming version of the web app</p>
  {/if}
{/snippet}

<style>
  .module { font-size: 20px; margin: 0 0 8px; }
  .declare { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn:hover { background: var(--panel2); }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .muted { color: var(--muted); margin: 0; }
  .gate { max-width: 32rem; margin: 0 auto; padding: 48px 20px; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { color: var(--muted); line-height: 1.5; }
  a { color: var(--cyan); }
</style>
