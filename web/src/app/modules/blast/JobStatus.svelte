<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The searches of the session: request ID (copyable), what NCBI last reported, elapsed time, the time of the next
  // status request and "Stop waiting" (the request ID is kept). The waiting itself is the job loop's (blast.svelte.ts).
  import { onMount } from "svelte";
  import Notice from "../../components/Notice.svelte";
  import { blast, type BlastStore } from "../../state/blast.svelte";
  import { clockText, elapsedText, STATE_TEXT } from "./blastFormat";

  let { store = blast }: { store?: BlastStore } = $props();
  let copied = $state<string | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  // The panel's time is the store's clock (the page's, or a test's), ticking once a second.
  onMount(() => {
    const stop = store.startTicking();
    return () => {
      stop();
      clearTimeout(copyTimer);
    };
  });

  async function copy(rid: string) {
    try {
      await navigator.clipboard.writeText(rid);
      copied = rid;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copied = null), 2000);
    } catch {
      copied = null;
    }
  }

  function elapsed(submittedAt: string | null): string {
    const started = submittedAt ? Date.parse(submittedAt) : NaN;
    return Number.isNaN(started) ? "not known" : elapsedText(store.tickNow - started);
  }
</script>

{#if store.busy}
  <p class="busy" role="status" data-testid="blast-busy">{store.busy.text}</p>
  <button type="button" class="btn" onclick={() => store.cancelSubmission()}>Give up this submission</button>
{/if}

{#if store.jobs.length > 0}
  <ul class="jobs" aria-label="BLAST searches" data-testid="blast-jobs">
    {#each store.jobs as job (job.rid)}
      <li class="job" data-testid="blast-job" data-state={job.state}>
        <div class="line">
          <span>Request ID: <code class="rid" data-testid="blast-rid">{job.rid}</code></span>
          <button type="button" class="btn small" onclick={() => void copy(job.rid)} aria-label={`Copy request ID ${job.rid}`}>
            {copied === job.rid ? "Copied" : "Copy"}
          </button>
          <span data-testid="blast-state">{STATE_TEXT[job.state] ?? job.state}</span>
          {#if store.statuses[job.rid]}<span>NCBI status: <b data-testid="blast-ncbi-status">{store.statuses[job.rid]}</b></span>{/if}
        </div>
        <div class="line muted">
          <span>Elapsed: <span data-testid="blast-elapsed">{elapsed(job.submitted_at)}</span></span>
          {#if job.state === "WAITING" && job.next_check_at !== null}
            <span>Next status request: <span data-testid="blast-next">{clockText(job.next_check_at)}</span></span>
          {/if}
          {#if job.program}<span>{job.program} against {job.database}{job.query_name ? `, query ${job.query_name}` : ""}</span>{/if}
        </div>
        {#if store.waits[job.rid]}<p class="busy" role="status" data-testid="blast-job-busy">{store.waits[job.rid].text}</p>{/if}
        {#if job.state === "ERROR" && job.message}<Notice level="error" text={job.message} />{/if}
        <div class="line">
          {#if job.state === "WAITING"}
            <button type="button" class="btn" onclick={() => void store.stop(job.rid)}>Stop waiting</button>
          {:else if job.state === "DONE"}
            <button type="button" class="btn" onclick={() => void store.resume(job.rid)}>Collect again</button>
          {:else}
            <button type="button" class="btn" onclick={() => void store.resume(job.rid)}>Wait again</button>
          {/if}
          <button type="button" class="btn" onclick={() => void store.remove(job.rid)}>Remove</button>
        </div>
      </li>
    {/each}
  </ul>
  {#if store.jobs.some((job) => job.state === "STOPPED")}
    <Notice level="note" text="Waiting was stopped. The request ID is kept; NCBI keeps a search for a limited time." />
  {/if}
{/if}

<style>
  .busy { margin: 0 0 8px; font-size: 13px; color: var(--yellow); }
  .jobs { list-style: none; margin: 0 0 12px; padding: 0; display: flex; flex-direction: column; gap: 8px; max-width: 60rem; }
  .job { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 8px 12px; font-size: 13px; }
  .line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; margin: 2px 0; }
  .muted { color: var(--muted); }
  .rid { font-family: ui-monospace, monospace; user-select: all; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 12px; font: inherit; cursor: pointer; }
  .btn.small { padding: 0 8px; font-size: 12px; }
  .btn:focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
</style>
