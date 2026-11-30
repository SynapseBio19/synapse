<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script lang="ts">
  // The virtualized sequence viewer: only the lines in view are in the document, the bases come from the engine in
  // windows of at most 20,000 (a cache of 50 windows), the whole sequence is never held by the page.
  import { untrack } from "svelte";
  import Notice from "../../components/Notice.svelte";
  import { strandLabel } from "../../format/coords";
  import { formatBp, formatInt } from "../../format/numbers";
  import { session, type RecordInfo } from "../../state/session.svelte";
  import {
    LruCache, MAX_COPY_BASES, WINDOW_BASES, fastaText, hitCovers, lineIndexOf, lineLabel, lineLayout, lineRange,
    markLine, rangeLabel, selectionToRange, visibleLines, windowOfLine, type BaseRange, type MotifHit,
  } from "./viewer";

  let { record, hits, jumpTo, onOpenModule }: {
    record: RecordInfo;
    hits: MotifHit[];
    /** Scrolls to a base (0-based); a new `nonce` repeats the jump to the same base. */
    jumpTo: { position0: number; nonce: number } | null;
    onOpenModule: (id: "primers") => void;
  } = $props();

  const uid = $props.id();
  const layout = $derived(lineLayout(record.length));
  let showComplement = $state(false);
  const lineHeight = $derived(showComplement ? 46 : 26);

  let scroller: HTMLDivElement | undefined = $state();
  let scrollTop = $state(0);
  let viewportHeight = $state(440);
  const view = $derived(visibleLines(scrollTop, lineHeight, viewportHeight, 6, layout.lineCount));
  const lines = $derived(
    view.last < view.first ? [] : Array.from({ length: view.last - view.first + 1 }, (_, k) => view.first + k),
  );

  // ---- Windows: fetched on demand, 50 kept.
  interface Win { sequence: string; complement?: string }
  const cache = new LruCache<number, Win>(50);
  const inflight = new Map<string, Promise<void>>();
  const failed = new Set<string>();
  /** Bumped whenever a window arrives, so the lines read again. */
  let version = $state(0);

  async function fetchWindow(index: number, withComplement: boolean): Promise<void> {
    const have = cache.get(index);
    if (have && (!withComplement || have.complement !== undefined)) return;
    const key = `${index}:${withComplement}`;
    if (failed.has(key)) return;
    let pending = inflight.get(key);
    if (!pending) {
      pending = (async () => {
        const got = await session.sequenceWindow(index * WINDOW_BASES, WINDOW_BASES, withComplement ? "both" : "+");
        if (got) {
          cache.set(index, { sequence: got.sequence, complement: got.complement });
          version += 1;
        } else failed.add(key);
      })().finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    return pending;
  }

  $effect(() => {
    if (lines.length === 0) return;
    const first = windowOfLine(lines[0], layout.lineWidth);
    const last = windowOfLine(lines[lines.length - 1], layout.lineWidth);
    const withComplement = showComplement;
    untrack(() => {
      for (let w = first; w <= last; w++) void fetchWindow(w, withComplement);
    });
  });

  interface LineData { text: string | null; comp: string | null }
  function lineData(line: number): LineData {
    void version;
    const { start0, length } = lineRange(layout, line);
    const index = windowOfLine(line, layout.lineWidth);
    const win = cache.get(index);
    if (!win) return { text: null, comp: null };
    const offset = start0 - index * WINDOW_BASES;
    return {
      text: win.sequence.slice(offset, offset + length),
      comp: win.complement === undefined ? null : win.complement.slice(offset, offset + length),
    };
  }

  const groupStarts = (length: number) => Array.from({ length: Math.ceil(length / layout.group) }, (_, k) => k * layout.group);

  /** The hits that touch this line (the marks and titles of its bases). */
  function lineHits(start0: number, length: number): MotifHit[] {
    const end = start0 + length - 1;
    return hits.filter((hit) =>
      hit.end_0based_inclusive >= hit.start_0based
        ? hit.start_0based <= end && hit.end_0based_inclusive >= start0
        : hit.start_0based <= end || hit.end_0based_inclusive >= start0,
    );
  }

  function hitTitle(at: MotifHit[], position0: number): string | undefined {
    const here = at.filter((hit) => hitCovers(hit, position0, layout.totalLength));
    if (here.length === 0) return undefined;
    return here
      .map((hit) => `Hit ${formatInt(hit.start_1_based)}–${formatInt(hit.end_1_based)}, ${strandLabel(hit.strand)} strand`)
      .join("; ");
  }

  // ---- Selection: click and drag over the bases, or a range typed in.
  let selection: { anchor0: number; focus0: number } | null = $state(null);
  const range: BaseRange | null = $derived(selection ? selectionToRange(selection.anchor0, selection.focus0) : null);
  const selectedCount = $derived(range ? range.end0Inclusive - range.start0 + 1 : 0);
  const tooLong = $derived(selectedCount > MAX_COPY_BASES);
  let dragging = false;

  function baseAt(x: number, y: number): number | null {
    const element = document.elementFromPoint(x, y);
    const base = element instanceof Element ? element.closest("[data-p]") : null;
    return base instanceof HTMLElement ? Number(base.dataset.p) : null;
  }

  function onDown(event: PointerEvent) {
    if (event.button !== 0) return;
    const position = baseAt(event.clientX, event.clientY);
    if (position === null) return;
    dragging = true;
    selection = { anchor0: position, focus0: position };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  function onMove(event: PointerEvent) {
    if (!dragging || !scroller || !selection) return;
    const box = scroller.getBoundingClientRect();
    if (event.clientY < box.top + 16) scroller.scrollTop -= 20;
    else if (event.clientY > box.bottom - 16) scroller.scrollTop += 20;
    const position = baseAt(event.clientX, event.clientY);
    if (position !== null) selection = { anchor0: selection.anchor0, focus0: position };
  }

  function onUp(event: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
  }

  // Number inputs bind to a number, or to null/undefined while empty.
  let fromText: number | string | null = $state("");
  let toText: number | string | null = $state("");
  let rangeError = $state("");
  function selectTyped(event: SubmitEvent) {
    event.preventDefault();
    const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
    const from = Number(fromText), to = Number(toText);
    const whole = (n: number) => Number.isInteger(n) && n >= 1 && n <= record.length;
    if (blank(fromText) || blank(toText) || !whole(from) || !whole(to) || from > to) {
      rangeError = `Enter whole positions from 1 to ${formatInt(record.length)}, with From not after To.`;
      return;
    }
    rangeError = "";
    selection = { anchor0: from - 1, focus0: to - 1 };
    goTo(from - 1);
  }

  function clearSelection() {
    selection = null;
    rangeError = "";
  }

  // ---- Moving around.
  function goTo(position0: number) {
    if (!scroller) return;
    const top = lineIndexOf(layout, position0) * lineHeight - viewportHeight / 2 + lineHeight;
    scroller.scrollTop = Math.max(0, top);
    scrollTop = scroller.scrollTop;
  }

  $effect(() => {
    const target = jumpTo;
    if (target) untrack(() => goTo(target.position0));
  });

  let gotoText: number | string | null = $state("");
  function goToTyped(event: SubmitEvent) {
    event.preventDefault();
    const position = Number(gotoText);
    if (gotoText === null || String(gotoText).trim() === "" || !Number.isInteger(position) || position < 1 || position > record.length) {
      rangeError = `Enter a position from 1 to ${formatInt(record.length)}.`;
      return;
    }
    rangeError = "";
    goTo(position - 1);
  }

  function toggleComplement() {
    // Keep the first visible line in place when the line height changes.
    const top = Math.floor(scrollTop / lineHeight);
    showComplement = !showComplement;
    queueMicrotask(() => {
      if (scroller) {
        scroller.scrollTop = top * lineHeight;
        scrollTop = scroller.scrollTop;
      }
    });
  }

  // ---- What the selection offers: copy, FASTA, primer target.
  let status = $state("");

  /** The selected bases, fetched in windows of at most 20,000 (not through the cache). */
  async function selectedSequence(): Promise<string | null> {
    if (!range) return null;
    const parts: string[] = [];
    for (let from = range.start0; from <= range.end0Inclusive; from += 20_000) {
      const length = Math.min(20_000, range.end0Inclusive - from + 1);
      const got = await session.sequenceWindow(from, length, "+");
      if (!got) return null;
      parts.push(got.sequence);
    }
    return parts.join("");
  }

  async function copy() {
    const text = await selectedSequence();
    if (text === null || !range) return;
    try {
      await navigator.clipboard.writeText(text);
      status = `Copied ${formatBp(text.length)} (${rangeLabel(range.start0, range.end0Inclusive)}).`;
    } catch {
      status = "";
      session.addNotice({ level: "warning", text: "The sequence could not be copied; this browser did not allow clipboard access." });
    }
  }

  async function downloadFasta() {
    const text = await selectedSequence();
    if (text === null || !range) return;
    const body = fastaText(record.identifier, range.start0, range.end0Inclusive, text);
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${record.identifier}_${range.start0 + 1}-${range.end0Inclusive + 1}.fasta`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    status = `Downloaded ${link.download}.`;
  }

  function usePrimerTarget() {
    if (!range) return;
    session.primerTarget = { start0: range.start0, end0Inclusive: range.end0Inclusive };
    onOpenModule("primers");
  }
</script>

<section class="viewer" data-testid="sequence-viewer" aria-label="Sequence viewer">
  <div class="bar">
    <form class="inline" aria-label="Go to a position" onsubmit={goToTyped}>
      <label for="{uid}-goto">Go to</label>
      <input id="{uid}-goto" type="number" min="1" max={record.length} step="1" bind:value={gotoText} />
      <button type="submit" class="btn">Go</button>
    </form>
    <label class="check"><input type="checkbox" checked={showComplement} onchange={toggleComplement} /> Show the complementary strand</label>
    <span class="muted">{formatBp(record.length)}, {record.topology}. 1-based positions; groups of {layout.group}.</span>
  </div>

  <div
    class="scroll" data-testid="sequence-scroll" role="region" aria-label="Sequence" tabindex="0"
    bind:this={scroller} bind:clientHeight={viewportHeight}
    onscroll={(event) => (scrollTop = (event.currentTarget as HTMLElement).scrollTop)}
    onpointerdown={onDown} onpointermove={onMove} onpointerup={onUp} onpointercancel={onUp}
  >
    <div class="canvas" style:height="{layout.lineCount * lineHeight}px">
      {#each lines as line (line)}
        {@const r = lineRange(layout, line)}
        {@const data = lineData(line)}
        {@const near = lineHits(r.start0, r.length)}
        {@const marks = markLine(near, r.start0, r.length, layout.totalLength)}
        <div class="line" data-line={line} style:top="{line * lineHeight}px">
          <span class="ruler">{lineLabel(layout, line)}</span>
          <div class="seq">
            <div class="bases">{#each groupStarts(r.length) as g (g)}<span class="grp">{#each Array.from({ length: Math.min(layout.group, r.length - g) }, (_, k) => g + k) as k (k)}{@const p = r.start0 + k}{@const strands = (marks.plus[k] ? "+" : "") + (marks.minus[k] ? "-" : "")}<span
              class="b" class:miss={data.text === null} class:sel={range !== null && p >= range.start0 && p <= range.end0Inclusive}
              class:hp={marks.plus[k]} class:hm={marks.minus[k]}
              data-p={data.text === null ? undefined : p} data-hit={strands || undefined} title={strands ? hitTitle(near, p) : undefined}
            >{data.text === null ? "·" : data.text[k]}</span>{/each}</span>{/each}</div>
            {#if showComplement}<div class="comp">{#each groupStarts(r.length) as g (g)}<span class="grp">{data.comp === null ? "·".repeat(Math.min(layout.group, r.length - g)) : data.comp.slice(g, g + layout.group)}</span>{/each}</div>{/if}
          </div>
        </div>
      {/each}
    </div>
  </div>

  <div class="selbar">
    <form class="inline" aria-label="Select a range" onsubmit={selectTyped}>
      <span class="lead">Select a range</span>
      <label for="{uid}-from">From</label>
      <input id="{uid}-from" type="number" min="1" max={record.length} step="1" bind:value={fromText} />
      <label for="{uid}-to">To</label>
      <input id="{uid}-to" type="number" min="1" max={record.length} step="1" bind:value={toText} />
      <button type="submit" class="btn">Select</button>
    </form>
    <span class="muted">or drag over the bases.</span>
  </div>
  {#if rangeError}<Notice level="note" text={rangeError} />{/if}

  {#if range}
    <div class="selection" role="group" aria-label="Selection">
      <span>Selection: <b data-testid="selection-label">{rangeLabel(range.start0, range.end0Inclusive)}</b> <span class="muted">({formatBp(selectedCount)})</span></span>
      <button type="button" class="btn" onclick={copy} disabled={tooLong}>Copy</button>
      <button type="button" class="btn" onclick={downloadFasta} disabled={tooLong}>Download FASTA</button>
      <button type="button" class="btn" onclick={usePrimerTarget}>Use as primer target</button>
      <button type="button" class="btn" onclick={clearSelection}>Clear selection</button>
    </div>
    {#if tooLong}
      <Notice level="note" text={`Copy and FASTA download are limited to ${formatBp(MAX_COPY_BASES)}; select a shorter range.`} />
    {/if}
  {/if}
  <p class="muted live" role="status">{status}</p>
</section>

<style>
  .viewer { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; min-width: 0; }
  .bar, .selbar, .selection { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-bottom: 8px; font-size: 13px; color: var(--muted); }
  .inline { display: flex; align-items: center; gap: 8px; }
  .lead { color: var(--text); }
  .selection { color: var(--text); }
  .selection b { font-variant-numeric: tabular-nums; }
  .check { display: flex; align-items: center; gap: 6px; }
  input[type="number"] { width: 6.5rem; background: var(--panel2); border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 8px; font: inherit; }
  :focus-visible { outline: 2px solid var(--cyan); outline-offset: 2px; }
  .muted { color: var(--muted); }
  .live { margin: 4px 0 0; font-size: 12px; min-height: 1em; }
  .btn { background: transparent; border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 4px 12px; font: inherit; cursor: pointer; }
  .btn:hover:not(:disabled) { background: var(--panel2); }
  .btn:disabled { opacity: 0.6; cursor: default; }

  .scroll { height: 440px; overflow-y: auto; overflow-x: auto; position: relative; background: var(--bg); border: 1px solid var(--line); border-radius: 8px; user-select: none; touch-action: pan-y; font-family: ui-monospace, Consolas, monospace; font-size: 14px; }
  .canvas { position: relative; min-width: 62ch; }
  .line { position: absolute; left: 0; right: 0; display: flex; gap: 14px; padding: 0 10px; align-items: flex-start; line-height: 22px; }
  .ruler { flex: none; width: 7ch; text-align: right; color: var(--muted); font-variant-numeric: tabular-nums; }
  .bases, .comp { white-space: nowrap; }
  .comp { color: var(--muted); line-height: 18px; }
  .grp { display: inline-block; margin-right: 1ch; letter-spacing: 0; }
  .b { display: inline-block; width: 1ch; text-align: center; cursor: text; }
  .b.miss { color: var(--line); }
  /* A + strand hit is marked below the bases, a - strand hit above them (and named in the tooltip). */
  .b.hp { background: rgba(34, 211, 238, 0.2); box-shadow: inset 0 -3px 0 var(--cyan); }
  .b.hm { background: rgba(167, 139, 250, 0.22); box-shadow: inset 0 3px 0 var(--violet); }
  .b.hp.hm { box-shadow: inset 0 -3px 0 var(--cyan), inset 0 3px 0 var(--violet); }
  .b.sel { background: rgba(251, 191, 36, 0.35); outline: 1px solid var(--yellow); outline-offset: -1px; }
</style>
