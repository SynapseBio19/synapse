<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  import { onMount } from "svelte";
  import Shell from "./components/Shell.svelte";
  import { isComputer, readDeviceEnv } from "./device/gate";
  import { EngineClient } from "./engine/client";
  import { NetworkClient } from "./engine/networkClient";
  import type { EngineStatus } from "./engine/protocol";
  import RecordSwitcher from "./components/RecordSwitcher.svelte";
  import StartPage from "./components/StartPage.svelte";
  import OverviewTabs from "./modules/overview/OverviewTabs.svelte";
  import OrfView from "./modules/orf/OrfView.svelte";
  import RnaView from "./modules/rna/RnaView.svelte";
  import ProteinView from "./modules/protein/ProteinView.svelte";
  import PrimerView from "./modules/primer/PrimerView.svelte";
  import MutationVariantView from "./modules/mutation/MutationVariantView.svelte";
  import CrisprView from "./modules/crispr/CrisprView.svelte";
  import BlastView from "./modules/blast/BlastView.svelte";
  import LiteratureView from "./modules/literature/LiteratureView.svelte";
  import ReportsView from "./modules/reports/ReportsView.svelte";
  import HelpView from "./modules/help/HelpView.svelte";
  import RestrictionView from "./modules/restriction/RestrictionView.svelte";
  import SelectedOrfBar from "./components/SelectedOrfBar.svelte";
  import { labelOf, needsSequenceText, worksWithoutSequence, type ModuleId, type NoticeItem } from "./modules";
  import { clearAllData, createAutosave, type SaveStatus } from "./persistence/autosave";
  import * as db from "./persistence/db";
  import {
    buildProjectFile,
    fetchSynapseVersion,
    parseProjectFile,
    projectFileName,
    type SessionState,
  } from "./persistence/projectFile";
  import { session, type RecordInfo } from "./state/session.svelte";
  import { variants } from "./state/variants.svelte";
  import "./state/blast.svelte"; // registers the re-arming of BLAST waits after a restore

  let device: "unknown" | "phone" | "computer" = $state("unknown");
  let status: EngineStatus = $state("loading");
  let current: ModuleId = $state("overview");
  let startOpen = $state(false);
  let client: EngineClient | null = null;
  /** False until the browser's saved session has been read; the load actions wait for it. */
  let storageChecked = $state(false);
  let recentNames: string[] = $state([]);
  let saveStatus: SaveStatus = $state("saved");
  const autosave = createAutosave<SessionState>(
    (state) => db.saveSession(state),
    500,
    (error) =>
      session.addNotice({
        level: "warning",
        text: `The session could not be saved in this browser: ${errorText(error)}`,
      }),
    (next) => (saveStatus = next),
  );

  function errorText(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  /** The module the terminal would open for this record: the overview, or Protein for a protein record. */
  function moduleFor(record: RecordInfo): ModuleId {
    const usable = record.type_evidence !== "INVALID" && record.type_evidence !== "AMBIGUOUS";
    return usable && record.alphabet === "PROTEIN" ? "protein" : "overview";
  }

  async function refreshRecent() {
    recentNames = await db.recentProjects().catch(() => []);
  }

  /** Reads the browser's saved session and restores it; any failure is shown, never a silent blank. */
  async function restoreSaved() {
    try {
      let saved: SessionState | null = null;
      try {
        saved = await db.loadSession();
      } catch (error) {
        const detail = errorText(error);
        session.addNotice({
          level: "error",
          text: `The saved session could not be restored: ${detail}${/[.!?]$/.test(detail) ? "" : "."} Synapse starts with an empty session.`,
        });
      }
      await refreshRecent();
      session.onState = (state) => autosave.push(state);
      if (saved && saved.records.length > 0) {
        storageChecked = true;
        await showRestored(() => session.restoreFrom(saved));
      }
    } finally {
      storageChecked = true;
    }
  }

  async function showRestored(restore: () => Promise<boolean>) {
    if ((await restore()) && session.selected) {
      startOpen = false;
      current = moduleFor(session.selected);
    }
  }

  async function saveProject() {
    try {
      const state = await session.currentState();
      if (!state || state.records.length === 0) return;
      const results = Object.values(session.results).map((r) => ({
        module: r.module,
        parameters: r.parameters,
        input_sha256: r.input_sha256,
        synapse_version: r.synapse_version,
      }));
      const file = await buildProjectFile(state, { synapseVersion: await fetchSynapseVersion(), results });
      const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = projectFileName(session.records[0]?.identifier ?? "");
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      session.addNotice({ level: "error", text: `The project could not be saved: ${errorText(error)}` });
    }
  }

  /** A parsed project waiting for the user's confirmation to replace the current session. */
  let pendingProject: { name: string; state: SessionState; notices: NoticeItem[] } | null = $state(null);

  async function applyProject(name: string, state: SessionState, notices: NoticeItem[]) {
    await db.addRecentProject(name).catch(() => undefined);
    await refreshRecent();
    variants.reset(); // the Variants page forgets the old session's outputs and notes
    await showRestored(() => session.restoreFrom(state, "project"));
    for (const notice of notices) session.addNotice(notice);
  }

  async function openProject(file: File) {
    const leaves = startLeaves;
    let parsed;
    try {
      const version = await fetchSynapseVersion().catch(() => undefined);
      parsed = await parseProjectFile(await file.text(), version);
    } catch (error) {
      session.addNotice({ level: "error", text: errorText(error) });
      return;
    }
    // A file that parses is valid; the current session is replaced only after the user agrees.
    if (session.records.length > 0) {
      // Left while the file was being read: dropped, as an unanswered question is.
      if (leaves === startLeaves) pendingProject = { name: file.name, state: parsed.state, notices: parsed.notices };
      return;
    }
    await applyProject(file.name, parsed.state, parsed.notices);
  }

  async function confirmOpen() {
    const project = pendingProject;
    pendingProject = null;
    if (project) await applyProject(project.name, project.state, project.notices);
  }

  async function clearAll() {
    const cleared = await clearAllData(session, autosave, () => db.clearAll(), (error) =>
      session.addNotice({ level: "error", text: `The saved data could not be cleared: ${errorText(error)}` }),
    );
    if (cleared) {
      variants.reset();
      location.reload();
    }
  }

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
    const network = new NetworkClient(
      () => new Worker(new URL("./engine/network.worker.ts", import.meta.url), { type: "module" }),
    );
    session.attachNetwork(network);
    // After the first load the app opens a module, as the terminal does: the overview for
    // nucleotide records, the Protein module for a protein record.
    // The start page itself is closed by load() when the load finishes.
    // A load started from a module that asked for a sequence stays in that module.
    session.onFirstLoad = (record) => {
      if (startOpen || current === "overview" || worksWithoutSequence(current)) current = moduleFor(record);
    };
    const off = client.onStatus((next) => (status = next));
    // The test hooks exist only in the dev server and in a test build (PUBLIC_SYNAPSE_TEST_BUILD=1), never in production.
    if (import.meta.env.DEV || import.meta.env.PUBLIC_SYNAPSE_TEST_BUILD === "1") {
      (window as unknown as { __engine: EngineClient; __session: typeof session }).__engine = client;
      (window as unknown as { __session: typeof session }).__session = session;
      (window as unknown as { __network: NetworkClient }).__network = network;
    }
    // The restore call waits in the engine queue until the engine has booted.
    client.boot().catch(() => undefined);
    void restoreSaved();
    const flush = () => {
      if (document.visibilityState === "hidden") void autosave.flush();
    };
    document.addEventListener("visibilitychange", flush);
    return () => {
      off();
      document.removeEventListener("visibilitychange", flush);
    };
  });

  /** Counts the user's openings of the start page ("Load sequence"). */
  let startOpenings = 0;

  function openStart() {
    startOpenings += 1;
    startOpen = true;
  }

  /** Counts the leavings of the start page without opening a project. */
  let startLeaves = 0;

  /** Leaves the start page without opening a project; an unanswered "Open this project?" is dropped. */
  function closeStart() {
    startLeaves += 1;
    startOpen = false;
    pendingProject = null;
  }

  /** A module opened from inside another one starts at its top, as one chosen in the menu does. */
  function openFromModule(module: ModuleId) {
    current = module;
    window.scrollTo(0, 0);
  }

  /** Choosing a loaded record shows it, also from the start page. */
  function selectRecord(index: number) {
    closeStart();
    void session.selectRecord(index);
  }

  /**
   * A load that leaves records behind closes the start page, unless the user opened the start
   * page again while the load was still running (they want to load something else). Closing it
   * drops an open project question and a project file that is still being read.
   */
  async function load(action: () => Promise<unknown>) {
    const openings = startOpenings;
    await action();
    if (session.records.length > 0 && startOpenings === openings) closeStart();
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
    onSelect={closeStart}
    notices={session.notices}
    onCancel={() => session.cancel()}
    onDismiss={(notice) => session.dismissNotice(notice)}
    onLoad={openStart}
    onSave={saveProject}
    canSave={session.records.length > 0}
    {saveStatus}
    {recordSwitcher}
    {view}
  />
{/if}

{#snippet recordSwitcher()}
  <RecordSwitcher records={session.records} selected={session.selected} onSelect={selectRecord} />
{/snippet}

{#snippet recentList()}
  {#if recentNames.length > 0}
    <ul class="recent">
      {#each recentNames as name}<li>{name}</li>{/each}
    </ul>
  {:else}
    <p class="muted">No saved projects yet.</p>
  {/if}
{/snippet}

{#snippet view(id: ModuleId)}
  {#if id === "help" && !startOpen}
    <HelpView />
  {:else if startOpen || (session.records.length === 0 && !worksWithoutSequence(id))}
    {#if startOpen && (session.records.length > 0 || worksWithoutSequence(id))}
      <button class="btn back" type="button" onclick={closeStart}>← Back to {labelOf(id)}</button>
    {/if}
    {#if !startOpen && id !== "overview"}
      <h1 class="module">{labelOf(id)}</h1>
      <p class="needs" data-testid="needs-sequence">{needsSequenceText(id)}</p>
    {/if}
    {#if pendingProject}
      <div class="confirm" role="alertdialog" aria-labelledby="open-title" aria-describedby="open-text">
        <h3 id="open-title">Open this project?</h3>
        <p id="open-text">Open this project? It replaces the sequences in this browser session.</p>
        <div class="row">
          <button class="btn" type="button" onclick={confirmOpen}>Open</button>
          <button class="btn" type="button" onclick={() => (pendingProject = null)}>Cancel</button>
        </div>
      </div>
    {/if}
    <StartPage
      onFiles={(files) => load(() => session.loadFiles(files))}
      onPaste={(text) => load(() => session.loadText("pasted-sequence.txt", text))}
      onExample={(file) => load(() => session.loadExample(file))}
      onOpenProject={openProject}
      onClear={clearAll}
      recent={recentList}
      disabled={session.loading || !storageChecked}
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
    {#if session.selectedOrf && session.selected}
      <SelectedOrfBar orf={session.selectedOrf} length={session.selected.length} onClear={() => session.selectOrf(null)} />
    {/if}
    {#if id === "overview"}
      <OverviewTabs onOpenModule={openFromModule} />
    {:else if id === "orfs"}
      <OrfView />
    {:else if id === "rna"}
      <RnaView />
    {:else if id === "protein"}
      <ProteinView />
    {:else if id === "restriction"}
      <RestrictionView />
    {:else if id === "primers"}
      <PrimerView />
    {:else if id === "mutation"}
      <MutationVariantView />
    {:else if id === "crispr"}
      <CrisprView />
    {:else if id === "blast"}
      <BlastView />
    {:else if id === "literature"}
      <LiteratureView />
    {:else if id === "reports"}
      <ReportsView />
    {:else}
      <h1 class="module">{labelOf(id)}</h1>
      <p class="muted">Available in a coming version of the web app</p>
    {/if}
  {/if}
{/snippet}

<style>
  .module { font-size: 20px; margin: 0 0 8px; }
  .declare { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; }
  .btn:hover { background: var(--panel2); }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .back { margin-bottom: 14px; }
  .muted { color: var(--muted); margin: 0; }
  .needs { margin: 0 0 14px; color: var(--text); }
  .confirm { max-width: 46rem; margin-bottom: 14px; border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; background: var(--panel2); }
  .confirm h3 { font-size: 15px; margin: 0 0 6px; }
  .confirm p { margin: 0 0 10px; color: var(--muted); }
  .row { display: flex; gap: 8px; }
  .recent { margin: 0; padding-left: 18px; }
  .gate { max-width: 32rem; margin: 0 auto; padding: 48px 20px; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { color: var(--muted); line-height: 1.5; }
  a { color: var(--cyan); }
</style>
