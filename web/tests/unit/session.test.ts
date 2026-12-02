// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from "vitest";
import { EngineError } from "../../src/app/engine/protocol";
import { Session, type RecordInfo } from "../../src/app/state/session.svelte";

function info(index: number, identifier: string, over: Partial<RecordInfo> = {}): RecordInfo {
  return {
    index, identifier, description: "", length: 100 + index, topology: "linear", alphabet: "DNA",
    type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0,
    sha256: "x", source_name: "f.fasta", ...over,
  };
}

/** Record infos from FASTA-ish text; names starting prot/bad/amb get that type. */
function parse(text: string, start: number, filename: string): RecordInfo[] {
  const names = [...text.matchAll(/^>(\S+)/gm)].map((m) => m[1]);
  if (names.length === 0) names.push(`${filename}-1`);
  return names.map((name, i) => {
    const index = start + i;
    if (name.startsWith("prot")) return info(index, name, { alphabet: "PROTEIN" });
    if (name.startsWith("amb"))
      return info(index, name, { alphabet: "", type_evidence: "AMBIGUOUS", type_reasons: ["it could be DNA or protein"] });
    if (name.startsWith("bad")) {
      const symbols: [number, string][] = Array.from({ length: 23 }, (_, k) => [k + 1, "!"]);
      return info(index, name, {
        alphabet: "", type_evidence: "INVALID", type_reasons: ["contains '!': symbols of no sequence alphabet"],
        invalid_symbols: symbols.slice(0, 20), invalid_symbol_count: 23,
      });
    }
    return info(index, name);
  });
}

/** A fake client that numbers records like the bridge does and records every call. */
function fakeClient(opts: { failLoadWith?: string; failRun?: string; failDeclare?: string } = {}) {
  let records: RecordInfo[] = [];
  let selectedIndex: number | null = null;
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const restore = vi.fn();
  const client = {
    calls,
    restore,
    /** Test hook: what the engine holds after a cancel and restore. */
    setEngineRecords(next: RecordInfo[], sel: number | null) { records = next; selectedIndex = sel; },
    setRestoreState: restore,
    cancel: vi.fn(async () => {}),
    async call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
      calls.push({ fn, args });
      await Promise.resolve();
      if (fn === "load_text") {
        if (opts.failLoadWith) throw new EngineError("input", opts.failLoadWith);
        const added = parse(String(args.text), records.length, String(args.filename));
        records.push(...added);
        return { records: added };
      }
      if (fn === "select_record") { selectedIndex = args.index as number; return records[args.index as number]; }
      if (fn === "session_state") return { records: records.length, selected_orf_key: null };
      if (fn === "list_records") return { records: [...records], selected_record: selectedIndex };
      if (fn === "declare_type") {
        if (opts.failDeclare) throw new EngineError("input", opts.failDeclare);
        const i = args.index as number;
        records[i] = { ...records[i], alphabet: String(args.declared), type_evidence: "DECLARED", type_reasons: [] };
        return records[i];
      }
      if (fn === "run_overview" || fn === "run_orfs") {
        if (opts.failRun) throw new EngineError("input", opts.failRun);
        return { result_id: `${fn}-1`, module: fn, data: {} };
      }
      if (fn === "select_orf") return args.key === null ? null : { key: args.key };
      throw new Error(`unexpected ${fn}`);
    },
  };
  return client;
}

describe("Session loading", () => {
  it("appends the records of two files and selects record 1 after the first load", async () => {
    const client = fakeClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    expect(session.records).toHaveLength(1);
    expect(session.selected?.index).toBe(0);
    await session.loadText("b.fasta", ">b1\nAC\n>b2\nGT\n");
    expect(session.records.map((r) => r.index)).toEqual([0, 1, 2]);
    expect(session.selected?.index).toBe(0);
    expect(client.restore).toHaveBeenCalled();
  });

  it("loadFiles reads every file and loads them in order", async () => {
    const session = new Session(fakeClient());
    const file = (name: string, body: string) => new File([body], name);
    await session.loadFiles([file("one.fasta", ">x\nAC\n"), file("two.gb", "LOCUS y\n")]);
    expect(session.records).toHaveLength(2);
  });

  it("rejects an unsupported file type with an ERROR notice and loads the others", async () => {
    const session = new Session(fakeClient());
    await session.loadFiles([new File(["x"], "paper.pdf"), new File([">x\nAC\n"], "ok.FA")]);
    expect(session.records).toHaveLength(1);
    expect(session.notices).toHaveLength(1);
    expect(session.notices[0].level).toBe("error");
    expect(session.notices[0].text).toContain("paper.pdf");
  });

  it("turns an engine input error into an ERROR notice with the engine's own message", async () => {
    const session = new Session(fakeClient({ failLoadWith: "Sequence contains invalid characters: 1, 2, 3, !" }));
    const ok = await session.loadText("pasted.txt", "ACGT123!");
    expect(ok).toBe(false);
    expect(session.notices).toEqual([
      { level: "error", text: "Sequence contains invalid characters: 1, 2, 3, !" },
    ]);
    expect(session.records).toEqual([]);
  });

  it("stays usable after an error", async () => {
    const client = fakeClient();
    const session = new Session(client);
    client.call = ((orig) => async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "load_text" && args.filename === "bad.txt") throw new EngineError("input", "bad");
      return orig(fn, args);
    })(client.call.bind(client));
    await session.loadText("bad.txt", "!");
    await session.loadText("good.fasta", ">g\nAC\n");
    expect(session.records).toHaveLength(1);
    expect(session.notices).toHaveLength(1);
  });

  it("loadExample fetches the self-hosted file", async () => {
    const fetchMock = vi.fn(async () => new Response(">p\nACGT\n"));
    vi.stubGlobal("fetch", fetchMock);
    const session = new Session(fakeClient());
    await session.loadExample("pUC19.fasta");
    expect(fetchMock).toHaveBeenCalledWith("/app/examples/pUC19.fasta");
    expect(session.records).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});

describe("Session selection and runs", () => {
  it("selectRecord changes the selection and clears results and the selected ORF", async () => {
    const session = new Session(fakeClient());
    await session.loadText("a.fasta", ">a\nAC\n>b\nGT\n");
    await session.run("orfs", {});
    await session.selectOrf("k1");
    expect(session.selectedOrf?.key).toBe("k1");
    await session.selectRecord(1);
    expect(session.selected?.index).toBe(1);
    expect(session.results).toEqual({});
    expect(session.selectedOrf).toBeNull();
  });

  it("run stores the result under its module", async () => {
    const client = fakeClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nAC\n");
    await session.run("overview", { profile_window: 50, profile_step: 5 });
    expect(session.results.overview.result_id).toBe("run_overview-1");
    const runs = client.calls.filter((c) => c.fn === "run_overview");
    expect(runs.at(-1)).toEqual({ fn: "run_overview", args: { profile_window: 50, profile_step: 5 } });
  });

  it("run turns an engine error into an ERROR notice", async () => {
    const session = new Session(fakeClient({ failRun: "No sequence is selected." }));
    await session.loadText("a.fasta", ">a\nAC\n");
    expect(await session.run("orfs", {})).toBeNull();
    expect(session.notices).toEqual([{ level: "error", text: "No sequence is selected." }]);
  });
});

describe("Session notices", () => {
  it("a dismissal during a pending cancel is not reverted", async () => {
    const client = fakeClient();
    let reject!: (e: Error) => void;
    client.cancel = vi.fn(() => new Promise<void>((_, r) => (reject = r)));
    const session = new Session(client);
    session.addNotice({ level: "warning", text: "Old warning" });
    const pending = session.cancel();
    session.dismissNotice(session.notices[0]);
    reject(new Error("restore failed"));
    await pending;
    expect(session.notices).toEqual([{ level: "error", text: "restore failed" }]);
  });

  it("does not add the same notice twice", () => {
    const session = new Session(fakeClient());
    session.addNotice({ level: "note", text: "x" });
    session.addNotice({ level: "note", text: "x" });
    expect(session.notices).toHaveLength(1);
  });
});

describe("Session record types", () => {
  it("selecting an INVALID record shows the terminal's ERROR with at most 20 symbol lines", async () => {
    const session = new Session(fakeClient());
    await session.loadText("p.txt", ">bad1\n!!!\n");
    expect(session.notices).toHaveLength(1);
    const [notice] = session.notices;
    expect(notice.level).toBe("error");
    expect(notice.text.startsWith("Contains '!': symbols of no sequence alphabet.")).toBe(true);
    expect(notice.text).toContain("Invalid character '!' at position 1");
    expect(notice.text).toContain("Invalid character '!' at position 20");
    expect(notice.text).not.toContain("at position 21");
    expect(notice.text).toContain("... and 3 more");
  });

  it("the error also appears when the record is selected later, and goes away with another record", async () => {
    const session = new Session(fakeClient());
    await session.loadText("a.fasta", ">ok\nACGT\n>bad2\n!!\n");
    expect(session.notices).toEqual([]);
    await session.selectRecord(1);
    expect(session.notices).toHaveLength(1);
    await session.selectRecord(0);
    expect(session.notices).toEqual([]);
  });

  it("an AMBIGUOUS record gets the NOTE; declaring a type re-selects it and runs the overview", async () => {
    const client = fakeClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">amb1\nACGT\n");
    expect(session.notices).toHaveLength(1);
    expect(session.notices[0].level).toBe("note");
    expect(session.notices[0].text).toBe(
      "The type of this sequence cannot be determined from its letters: it could be DNA or protein.",
    );
    expect(client.calls.some((c) => c.fn === "run_overview")).toBe(false);
    await session.declareType(0, "DNA");
    expect(client.calls.find((c) => c.fn === "declare_type")?.args).toEqual({ index: 0, declared: "DNA" });
    expect(session.selected?.alphabet).toBe("DNA");
    expect(session.records[0].alphabet).toBe("DNA");
    expect(session.notices).toEqual([]);
    expect(session.results.overview).toBeDefined();
  });

  it("an impossible declaration becomes the engine's ERROR and the NOTE stays", async () => {
    const session = new Session(fakeClient({ failDeclare: "Not possible: it contains T." }));
    await session.loadText("a.fasta", ">amb1\nACGT\n");
    await session.declareType(0, "RNA");
    expect(session.notices.map((n) => n.level)).toEqual(["note", "error"]);
    expect(session.notices[1].text).toBe("Not possible: it contains T.");
  });

  it("runs the overview after the first load only for DNA or RNA records", async () => {
    const dna = fakeClient();
    await new Session(dna).loadText("a.fasta", ">a\nACGT\n");
    expect(dna.calls.filter((c) => c.fn === "run_overview")).toHaveLength(1);
    for (const text of [">prot1\nMKV\n", ">bad1\n!\n", ">amb1\nAC\n"]) {
      const client = fakeClient();
      const session = new Session(client);
      await session.loadText("x.fasta", text);
      expect(client.calls.some((c) => c.fn === "run_overview")).toBe(false);
    }
  });

  it("calls onFirstLoad once with the selected record", async () => {
    const session = new Session(fakeClient());
    const seen: string[] = [];
    session.onFirstLoad = (record) => seen.push(record.identifier);
    await session.loadText("a.fasta", ">prot1\nMKV\n");
    await session.loadText("b.fasta", ">b\nAC\n");
    expect(seen).toEqual(["prot1"]);
  });
});

describe("Session concurrency and cancel", () => {
  it("concurrent loads select record 1 once and run the overview once", async () => {
    const client = fakeClient();
    const session = new Session(client);
    let firsts = 0;
    session.onFirstLoad = () => firsts++;
    await Promise.all([
      session.loadText("a.fasta", ">a\nAC\n"),
      session.loadText("b.fasta", ">b\nGT\n"),
    ]);
    expect(session.records.map((r) => r.identifier)).toEqual(["a", "b"]);
    expect(session.selected?.index).toBe(0);
    expect(firsts).toBe(1);
    expect(client.calls.filter((c) => c.fn === "run_overview")).toHaveLength(1);
    expect(client.calls.filter((c) => c.fn === "select_record")).toHaveLength(1);
  });

  it("reports pending loads", async () => {
    const session = new Session(fakeClient());
    const done = session.loadText("a.fasta", ">a\nAC\n");
    expect(session.loading).toBe(true);
    await done;
    expect(session.loading).toBe(false);
  });

  it("stores the restore state right after load_text, before select_record", async () => {
    const client = fakeClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nAC\n");
    const order = client.calls.map((c) => c.fn);
    expect(order.indexOf("session_state")).toBeGreaterThan(order.indexOf("load_text"));
    expect(order.indexOf("session_state")).toBeLessThan(order.indexOf("select_record"));
  });

  it("after a cancel the records, selection and selected ORF follow the engine", async () => {
    const client = fakeClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nAC\n>b\nGT\n");
    await session.selectOrf("k1");
    // The restore lost the second record.
    client.setEngineRecords([info(0, "a")], 0);
    await session.cancel();
    expect(session.records.map((r) => r.identifier)).toEqual(["a"]);
    expect(session.selected?.identifier).toBe("a");
    expect(session.selectedOrf).toBeNull();
  });

  it("after a cancel or a restart the restore's warnings are shown as WARNING notices, once", async () => {
    const client = fakeClient();
    let pending = ["The variant set could not be fully restored (step 3: variants_normalize)."];
    Object.assign(client, { takeRestoreWarnings: () => pending.splice(0) });
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    await session.cancel();
    expect(session.notices).toEqual([
      { level: "warning", text: "The variant set could not be fully restored (step 3: variants_normalize)." },
    ]);
    await session.cancel();
    expect(session.notices).toHaveLength(1);
  });

  it("after a failed restore the store is empty like the engine", async () => {
    const client = fakeClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nAC\n");
    client.cancel = vi.fn(async () => { throw new Error("restore failed"); });
    client.setEngineRecords([], null);
    await session.cancel();
    expect(session.records).toEqual([]);
    expect(session.selected).toBeNull();
    expect(session.notices.some((n) => n.text === "restore failed")).toBe(true);
  });
});

describe("Session: report texts kept in the worker", () => {
  it("assembles a report from its windows; a failing window gives null with an ERROR", async () => {
    const full = "x".repeat(20_000) + "y".repeat(20_000) + "z".repeat(7);
    const calls: Record<string, unknown>[] = [];
    let failAt: number | null = null;
    const client = {
      async call(fn: string, args: Record<string, unknown> = {}) {
        if (fn === "session_report" || fn === "result_json") {
          return { filename: "synapse_report.json", text_result_id: "session_report-3", text: { total: full.length, first: full.slice(0, 20_000) } };
        }
        if (fn === "text_window") {
          calls.push(args);
          if (failAt === args.start) throw new EngineError("input", "No result with id session_report-3.");
          const start = args.start as number;
          return { start, text: full.slice(start, start + (args.length as number)), total_length: full.length };
        }
        throw new Error(`unexpected ${fn}`);
      },
      cancel: async () => undefined,
      setRestoreState: () => undefined,
    };
    const session = new Session(client);
    const file = await session.sessionReport("json");
    expect(file?.filename).toBe("synapse_report.json");
    expect(file?.parts.join("")).toBe(full);
    expect(calls.map((c) => [c.field, c.start, c.length])).toEqual([["text", 20_000, 20_000], ["text", 40_000, 20_000]]);
    expect((await session.resultJson("protein-1"))?.parts.join("")).toBe(full);
    failAt = 40_000;
    expect(await session.sessionReport("md")).toBeNull();
    expect(session.notices.at(-1)).toEqual({ level: "error", text: "No result with id session_report-3." });
  });
});

describe("Session: report windows count code points", () => {
  it("reassembles a text with characters outside the BMP exactly, also across a window boundary", async () => {
    // The bridge counts, indexes and cuts Python code points; an emoji is two UTF-16 units in JavaScript.
    const points = Array.from("ab".repeat(9_999) + "\u{1F600}" + "x".repeat(25_000) + "\u{1F9EC}" + "end");
    const full = points.join("");
    const calls: number[] = [];
    const client = {
      async call(fn: string, args: Record<string, unknown> = {}) {
        if (fn === "session_report") {
          return { filename: "r.json", text_result_id: "session_report-1", text: { total: points.length, first: points.slice(0, 20_000).join("") } };
        }
        const start = args.start as number;
        calls.push(start);
        return { start, text: points.slice(start, start + (args.length as number)).join(""), total_length: points.length };
      },
      cancel: async () => undefined,
      setRestoreState: () => undefined,
    };
    const file = await new Session(client).sessionReport("json");
    // The emoji is the 19,999th code point: the first window holds it, and its UTF-16 length is 20,001.
    expect(points[19_998]).toBe("\u{1F600}");
    expect(points.slice(0, 20_000).join("").length).toBe(20_001);
    expect(file?.parts.join("")).toBe(full);
    expect(calls).toEqual([20_000, 40_000]);
  });
});

describe("Session persistence", () => {
  const saved = {
    records: [{ filename: "a.fasta", text: ">a\nACGT\n" }],
    selected_record: 0, selected_orf_key: "+1:1-9", params: {}, declared: {},
  };
  function restoring(result: unknown) {
    const client = fakeClient();
    const call = client.call.bind(client);
    client.call = (async (fn: string, args: Record<string, unknown> = {}) =>
      fn === "restore" ? result : call(fn, args)) as typeof client.call;
    return client;
  }

  it("passes every synced state to onState", async () => {
    const client = fakeClient();
    const session = new Session(client);
    const states: unknown[] = [];
    session.onState = (s) => states.push(s);
    await session.loadText("a.fasta", ">a\nACGT\n");
    expect(states.length).toBeGreaterThan(0);
  });

  it("restoreFrom takes records, selection, ORF and warnings from the engine", async () => {
    const session = new Session(restoring({
      records: [info(0, "a")], selected_record: 0, selected_orf: { key: "+1:1-9" },
      warnings: ["The selected ORF +1:1-9 was not found again with the stored parameters."],
    }));
    await session.restoreFrom(saved);
    expect(session.records.map((r) => r.identifier)).toEqual(["a"]);
    expect(session.selected?.index).toBe(0);
    expect(session.selectedOrf?.key).toBe("+1:1-9");
    expect(session.notices).toEqual([
      { level: "warning", text: "The selected ORF +1:1-9 was not found again with the stored parameters." },
    ]);
  });

  it("a failing restore shows an ERROR and leaves an empty session", async () => {
    const client = fakeClient();
    client.call = (async (fn: string) => {
      if (fn === "restore") throw new EngineError("internal", "boom");
      return { records: [], selected_record: null };
    }) as typeof client.call;
    const session = new Session(client);
    await session.restoreFrom(saved);
    expect(session.records).toEqual([]);
    expect(session.notices).toHaveLength(1);
    expect(session.notices[0].level).toBe("error");
    expect(session.notices[0].text).toContain("boom");
    expect(session.notices[0].text).toContain("empty session");
  });
});

describe("Session run status", () => {
  it("tracks idle, running, done, cancelled and error per module", async () => {
    const client = fakeClient();
    const session = new Session(client);
    expect(session.statusOf("overview")).toBe("idle");
    await session.loadText("a.fasta", ">a\nACGT\n");
    expect(session.statusOf("overview")).toBe("done");

    const original = client.call.bind(client);
    client.call = async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "run_overview") throw new EngineError("cancelled", "The run was cancelled.");
      return original(fn, args);
    };
    await session.run("overview");
    expect(session.statusOf("overview")).toBe("cancelled");
    expect(session.notices).toEqual([]);

    client.call = async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "run_overview") throw new EngineError("input", "No sequence is selected.");
      return original(fn, args);
    };
    await session.run("overview");
    expect(session.statusOf("overview")).toBe("error");
    expect(session.notices[0].level).toBe("error");
  });

  it("ensureOverview does not start a second run while one is in flight", async () => {
    const client = fakeClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const before = client.calls.filter((c) => c.fn === "run_overview").length;
    session.results = {};
    const first = session.ensureOverview();
    const second = session.ensureOverview();
    await Promise.all([first, second]);
    expect(client.calls.filter((c) => c.fn === "run_overview").length).toBe(before + 1);
  });

  it("selecting another record resets the status", async () => {
    const session = new Session(fakeClient());
    await session.loadText("a.fasta", ">a\nACGT\n>b\nACGT\n");
    expect(session.statusOf("overview")).toBe("done");
    await session.selectRecord(1);
    expect(session.statusOf("overview")).toBe("idle");
  });
});

describe("Session overview while switching records", () => {
  it("gives the newly selected record its own run when the previous run is still in flight", async () => {
    const client = fakeClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n>b\nACGT\n");
    const original = client.call.bind(client);
    let release: () => void = () => {};
    let holdNext = true;
    client.call = async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "run_overview" && holdNext) {
        holdNext = false;
        await new Promise<void>((resolve) => (release = resolve));
      }
      return original(fn, args);
    };
    const before = client.calls.filter((c) => c.fn === "run_overview").length;
    await session.selectRecord(0);
    const first = session.ensureOverview();
    await session.selectRecord(1);
    const second = session.ensureOverview();
    release();
    await Promise.all([first, second]);
    expect(client.calls.filter((c) => c.fn === "run_overview").length).toBe(before + 2);
    expect(session.statusOf("overview")).toBe("done");
  });
});

describe("Session results of an RNA record", () => {
  it("the overview of an RNA record is current although the engine hashes its DNA-alphabet sequence", async () => {
    const client = fakeClient();
    const original = client.call.bind(client);
    client.call = (async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "load_text") {
        await original(fn, args);
        return { records: [info(0, "rna", { alphabet: "RNA", sha256: "rna-record-sha" })] };
      }
      if (fn === "select_record") return info(0, "rna", { alphabet: "RNA", sha256: "rna-record-sha" });
      if (fn === "run_overview") {
        return { result_id: "overview-1", module: "sequence_overview", input_sha256: "dna-alphabet-sha", parameters: {}, data: {} };
      }
      return original(fn, args);
    }) as typeof client.call;
    const session = new Session(client);
    await session.loadText("r.fasta", ">rna\nAUGGCU\n");
    expect(session.selected?.sha256).toBe("rna-record-sha");
    expect(session.results.overview?.input_sha256).toBe("dna-alphabet-sha");
    expect(session.hasCurrent("overview")).toBe(true);
    // Another record: the result belongs to the previous one.
    session.selected = { ...session.selected!, sha256: "other" };
    expect(session.hasCurrent("overview")).toBe(false);
  });
});

describe("Session ORF search", () => {
  /** A fake engine that remembers the ORF params of the last run like the bridge's session_state. */
  function orfClient(opts: { selectedKey?: string | null; storedParams?: Record<string, unknown> } = {}) {
    const client = fakeClient();
    const original = client.call.bind(client);
    let stored: Record<string, unknown> | undefined = opts.storedParams;
    let selectedKey: string | null = opts.selectedKey ?? null;
    let hold: Promise<void> | null = null;
    /** The ORF result the fake engine holds, like the bridge's session.orf_run. */
    let current: string | null = null;
    let restores = 0;
    // A cancel restarts the engine and restores it: the ORF result survives only as a re-run when an ORF was
    // selected, and then under a new result id (synapse_bridge/session.py restore).
    client.cancel = vi.fn(async () => {
      restores += 1;
      current = selectedKey ? `orfs-restored-${restores}` : null;
    });
    const control = {
      client,
      holdNextOrfRun() {
        let release: () => void = () => {};
        hold = new Promise<void>((resolve) => (release = resolve));
        return () => release();
      },
    };
    client.call = (async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "session_state") {
        return { records: [], selected_record: 0, selected_orf_key: selectedKey, params: stored ? { orfs: stored } : {}, declared: {} };
      }
      if (fn === "restore") {
        await original("load_text", { filename: "a.fasta", text: ">a\nACGT\n" });
        return { records: [info(0, "a")], selected_record: 0, selected_orf: selectedKey ? { key: selectedKey } : null, warnings: [] };
      }
      if (fn === "run_orfs") {
        if (hold) { const wait = hold; hold = null; await wait; }
        client.calls.push({ fn, args });
        stored = { ...args };
        selectedKey = null;
        current = `orfs-${client.calls.length}`;
        return { result_id: current, module: "orf", input_sha256: "x", parameters: {}, data: { orfs: [], orf_total: 0 } };
      }
      if (fn === "select_orf") {
        client.calls.push({ fn, args });
        if (args.key !== null && current === null) {
          throw new EngineError("input", `No ORF with key ${String(args.key)} in the current ORF search.`);
        }
        selectedKey = (args.key as string | null) ?? null;
        return selectedKey === null ? null : { key: selectedKey };
      }
      if (fn === "genetic_codes") {
        client.calls.push({ fn, args });
        return { genetic_codes: [{ id: 1, name: "Standard" }], start_codon_policies: ["atg_only"], rankings: ["length"], defaults: { genetic_code: 1 } };
      }
      if (fn === "page") {
        client.calls.push({ fn, args });
        if (args.result_id !== current) throw new EngineError("input", `No ORF result with id ${String(args.result_id)}.`);
        return { items: [], total: 0 };
      }
      return original(fn, args);
    }) as typeof client.call;
    return control;
  }
  const saved = {
    records: [{ filename: "a.fasta", text: ">a\nACGT\n" }],
    selected_record: 0, selected_orf_key: "--3:1625-2485", params: { orfs: { genetic_code: 11, min_length: 300 } }, declared: {},
  };
  const runs = (client: { calls: { fn: string; args: Record<string, unknown> }[] }) => client.calls.filter((c) => c.fn === "run_orfs");

  it("after a restore, ensureOrfs re-runs with the restored params and keeps the selected ORF", async () => {
    const { client } = orfClient({ selectedKey: "--3:1625-2485", storedParams: { genetic_code: 11, min_length: 300 } });
    const session = new Session(client);
    await session.restoreFrom(saved);
    expect(session.selectedOrf?.key).toBe("--3:1625-2485");
    expect(session.hasCurrentOrfs()).toBe(false);
    expect(session.orfParams()).toEqual({ genetic_code: 11, min_length: 300 });
    await session.ensureOrfs();
    expect(runs(client).map((c) => c.args)).toEqual([{ genetic_code: 11, min_length: 300 }]);
    expect(session.selectedOrf?.key).toBe("--3:1625-2485");
    expect(client.calls.at(-1)).toEqual({ fn: "select_orf", args: { key: "--3:1625-2485" } });
    expect(session.hasCurrentOrfs()).toBe(true);
    expect(session.statusOf("orfs")).toBe("done");
  });

  it("an explicit run replaces the ORF list and clears the selection", async () => {
    const { client } = orfClient({ selectedKey: "--3:1625-2485", storedParams: { genetic_code: 11 } });
    const session = new Session(client);
    await session.restoreFrom(saved);
    await session.run("orfs", { genetic_code: 4 });
    expect(session.selectedOrf).toBeNull();
    expect(session.orfParams()).toEqual({ genetic_code: 4 });
    expect(session.hasCurrentOrfs()).toBe(true);
  });

  it("a result is not current for another record or when the stored params differ", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    expect(session.hasCurrentOrfs()).toBe(false);
    await session.run("orfs", { genetic_code: 11 });
    expect(session.hasCurrentOrfs()).toBe(true);
    session.selected = { ...session.selected!, sha256: "other" };
    expect(session.hasCurrentOrfs()).toBe(false);
  });

  it("ensureOrfs does not start a second run while one is in flight", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    await Promise.all([session.ensureOrfs(), session.ensureOrfs()]);
    expect(runs(client)).toHaveLength(1);
  });

  it("a record switch during an ORF run gives the new record its own run and never sticks", async () => {
    const control = orfClient();
    const session = new Session(control.client);
    await session.loadText("a.fasta", ">a\nACGT\n>b\nACGT\n");
    const release = control.holdNextOrfRun();
    const first = session.ensureOrfs();
    expect(session.statusOf("orfs")).toBe("running");
    await session.selectRecord(1);
    expect(session.statusOf("orfs")).toBe("idle");
    const second = session.ensureOrfs();
    release();
    await Promise.all([first, second]);
    expect(runs(control.client)).toHaveLength(2);
    expect(session.statusOf("orfs")).toBe("done");
    expect(session.results.orfs).toBeTruthy();
  });

  it("orfOptions asks the engine once", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    const a = await session.orfOptions();
    const b = await session.orfOptions();
    expect(a?.genetic_codes).toEqual([{ id: 1, name: "Standard" }]);
    expect(b).toBe(a);
    expect(client.calls.filter((c) => c.fn === "genetic_codes")).toHaveLength(1);
  });

  it("enzymeDatabase asks the engine's enzyme list once", async () => {
    const calls: string[] = [];
    const database = { type_ii: [{ name: "EcoRI" }], type_iis: [] };
    const session = new Session({
      async call(fn: string) {
        calls.push(fn);
        return fn === "enzymes" ? database : {};
      },
      cancel: async () => undefined,
      setRestoreState: () => undefined,
    });
    const a = await session.enzymeDatabase();
    const b = await session.enzymeDatabase();
    expect(a).toEqual(database);
    expect(b).toBe(a);
    expect(calls.filter((fn) => fn === "enzymes")).toHaveLength(1);
  });

  it("a cancel drops the ORF result the engine no longer holds; ensureOrfs recomputes and select and page work", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const before = await session.run("orfs", { genetic_code: 11 });
    expect(session.hasCurrentOrfs()).toBe(true);
    await session.cancel();
    // The engine restarted without an ORF result: the page must not keep showing the old one.
    expect(session.results.orfs).toBeUndefined();
    expect(session.hasCurrentOrfs()).toBe(false);
    expect(session.statusOf("orfs")).toBe("idle");
    const after = await session.ensureOrfs();
    expect(after?.result_id).not.toBe(before?.result_id);
    expect(runs(client).at(-1)?.args).toEqual({ genetic_code: 11 });
    expect(await session.pageOrfs(after!.result_id, 0, 500)).toEqual({ items: [], total: 0 });
    await session.selectOrf("+1:0-74");
    expect(session.selectedOrf?.key).toBe("+1:0-74");
    expect(session.notices).toEqual([]);
  });

  it("after a cancel with an ORF selected, the recomputed result keeps the selection", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    await session.run("orfs", { genetic_code: 11 });
    await session.selectOrf("--3:1625-2485");
    await session.cancel();
    expect(session.hasCurrentOrfs()).toBe(false);
    expect(session.selectedOrf?.key).toBe("--3:1625-2485");
    await session.ensureOrfs();
    expect(client.calls.at(-1)).toEqual({ fn: "select_orf", args: { key: "--3:1625-2485" } });
    expect(session.selectedOrf?.key).toBe("--3:1625-2485");
    expect(session.notices).toEqual([]);
  });

  it("a cancelled ORF run keeps its cancelled status after the resync", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const original = client.call;
    client.call = (async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "run_orfs") throw new EngineError("cancelled", "The run was cancelled.");
      return original(fn, args);
    }) as typeof client.call;
    await session.run("orfs", {});
    await session.cancel();
    expect(session.statusOf("orfs")).toBe("cancelled");
  });

  it("a run the engine stopped on shows the ERROR and resyncs once the engine was restarted", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    await session.run("orfs", { genetic_code: 11 });
    expect(session.hasCurrentOrfs()).toBe(true);
    let finish!: () => void;
    const restart = new Promise<void>((resolve) => (finish = resolve));
    const original = client.call;
    client.call = (async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "run_overview")
        throw new EngineError("internal", "The engine stopped and was restarted: out of memory", restart);
      return original(fn, args);
    }) as typeof client.call;
    await session.run("overview");
    expect(session.notices).toEqual([
      { level: "error", text: "The engine stopped and was restarted: out of memory" },
    ]);
    const listed = client.calls.filter((c) => c.fn === "list_records").length;
    finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Like after a cancel: the engine no longer holds the ORF result, so the page drops it.
    expect(client.calls.filter((c) => c.fn === "list_records").length).toBe(listed + 1);
    expect(session.results.orfs).toBeUndefined();
    expect(session.records.map((r) => r.identifier)).toEqual(["a"]);
  });

  it("a restart that could not restore the session adds its ERROR and empties the store like the engine", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const restart = Promise.reject(
      new EngineError("internal", "The session could not be restored after the restart: bad state"),
    );
    restart.catch(() => undefined);
    const original = client.call;
    client.call = (async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "run_overview")
        throw new EngineError("internal", "The engine stopped and was restarted: out of memory", restart);
      return original(fn, args);
    }) as typeof client.call;
    client.setEngineRecords([], null);
    await session.run("overview");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(session.notices.map((n) => n.text)).toEqual([
      "The engine stopped and was restarted: out of memory",
      "The session could not be restored after the restart: bad state",
    ]);
    expect(session.records).toEqual([]);
    expect(session.selected).toBeNull();
  });

  it("pageOrfs asks the bridge for a page of the ORF result", async () => {
    const { client } = orfClient();
    const session = new Session(client);
    await session.pageOrfs("orfs-1", 500, 500);
    expect(client.calls.at(-1)).toEqual({ fn: "page", args: { result_id: "orfs-1", field: "orfs", offset: 500, limit: 500 } });
  });
});

describe("Session shared foundations", () => {
  function genericClient() {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const client = {
      calls,
      setRestoreState: vi.fn(),
      cancel: vi.fn(async () => {}),
      async call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
        calls.push({ fn, args });
        if (fn === "load_text") return { records: [info(0, "a")] };
        if (fn === "select_record") return info(0, "a");
        if (fn === "session_state") return { records: 1, selected_orf_key: null };
        if (fn.startsWith("run_")) return { result_id: `${fn}-1`, module: fn, data: { rows: [1, 2] } };
        if (fn === "page") return { items: [{ a: 1 }], total: 1 };
        throw new Error(`unexpected ${fn}`);
      },
    };
    return client;
  }

  it("run() accepts every module id of plan 2 and calls the matching bridge function", async () => {
    const client = genericClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const modules = ["rna", "rna_structure", "protein", "restriction", "restriction_analysis", "cloning", "cloning_design", "cloning_evaluation", "primer", "primer_site", "primer_single", "motif"] as const;
    for (const module of modules) {
      const view = await session.run(module, { x: 1 });
      expect(view?.result_id).toBe(`run_${module}-1`);
      expect(session.statusOf(module)).toBe("done");
      expect(session.results[module]).toBe(view);
    }
    expect(client.calls.filter((c) => c.fn.startsWith("run_") && c.fn !== "run_overview").map((c) => c.fn)).toEqual(modules.map((m) => `run_${m}`));
    // Plan 1 modules keep their names.
    await session.run("overview");
    await session.run("orfs");
    expect(client.calls.slice(-4).map((c) => c.fn).filter((f) => f.startsWith("run_"))).toEqual(["run_overview", "run_orfs"]);
  });

  it("pageResult asks the bridge for any list field, with an optional projection", async () => {
    const client = genericClient();
    const session = new Session(client);
    const page = await session.pageResult("rna-1", "hairpins.candidates", 0, 50, ["start", "score"]);
    expect(page).toEqual({ items: [{ a: 1 }], total: 1 });
    expect(client.calls.at(-1)).toEqual({
      fn: "page", args: { result_id: "rna-1", field: "hairpins.candidates", offset: 0, limit: 50, fields: ["start", "score"] },
    });
    await session.pageResult("rna-1", "hits", 5, 10);
    expect(client.calls.at(-1)?.args).toEqual({ result_id: "rna-1", field: "hits", offset: 5, limit: 10 });
  });

  it("holds engine payloads without deep proxies (the stored view is the object the engine returned)", async () => {
    const client = genericClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const view = await session.run("rna");
    expect(session.results.rna).toBe(view);
    expect(session.results.rna.data).toBe(view!.data);
  });
});

describe("Session: Sequence tab", () => {
  function windowClient() {
    const client = fakeClient();
    const base = client.call.bind(client);
    client.call = async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "sequence_window") {
        client.calls.push({ fn, args });
        return { start: args.start, sequence: "ACGT", total_length: 4 };
      }
      if (fn === "run_overview") return { result_id: "o", module: "overview", data: {} };
      return base(fn, args);
    };
    return client;
  }

  it("sequenceWindow asks the bridge for one window", async () => {
    const client = windowClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const window = await session.sequenceWindow(0, 4, "both");
    expect(window).toEqual({ start: 0, sequence: "ACGT", total_length: 4 });
    expect(client.calls.at(-1)).toEqual({ fn: "sequence_window", args: { start: 0, length: 4, strand: "both" } });
  });

  it("holds the primer target until the record selection changes", async () => {
    const session = new Session(windowClient());
    await session.loadText("a.fasta", ">a\nACGT\n>b\nAC\n");
    expect(session.primerTarget).toBeNull();
    session.primerTarget = { start0: 395, end0Inclusive: 446 };
    await session.selectRecord(1);
    expect(session.primerTarget).toBeNull();
  });
});

describe("Session: motif hits", () => {
  function hit(i: number) {
    return { start_0based: i, end_0based_inclusive: i + 5, start_1_based: i + 1, end_1_based: i + 6, strand: "+", matched: "GAATTC" };
  }
  /** An engine that holds one motif result (1,200 available hits; the run returns 500) until it is restarted. */
  function motifClient() {
    const client = fakeClient();
    const base = client.call.bind(client);
    let held: string | null = null;
    let counter = 0;
    const paged: string[] = [];
    client.call = async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn === "run_motif") {
        client.calls.push({ fn, args });
        held = `motif-${++counter}`;
        return {
          result_id: held, module: "motif", parameters: { max_hits: 10000 },
          data: { hit_total: 1200, truncated: false, hits: Array.from({ length: 500 }, (_, i) => hit(i)) },
        };
      }
      if (fn === "page") {
        client.calls.push({ fn, args });
        paged.push(String(args.result_id));
        if (args.result_id !== held) throw new EngineError("input", `No result with id ${args.result_id}.`);
        const offset = args.offset as number, limit = args.limit as number;
        return { items: Array.from({ length: Math.min(limit, 1200 - offset) }, (_, i) => hit(offset + i)), total: 1200 };
      }
      if (fn === "select_record") held = null; // the engine drops its results on a switch
      return base(fn, args);
    };
    return { client, paged, restart: () => (held = null) };
  }

  it("loads every hit once, keyed by the result id", async () => {
    const { client } = motifClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const view = await session.run("motif", { pattern: "GAATTC", both_strands: true });
    await session.loadMotifHits();
    expect(session.motifHitsCurrent()).toHaveLength(1200);
    expect(session.motifHits?.resultId).toBe(view!.result_id);
    const pages = client.calls.filter((c) => c.fn === "page").length;
    await session.loadMotifHits(); // a remount of the tab does not page again
    expect(client.calls.filter((c) => c.fn === "page").length).toBe(pages);
    expect(session.notices).toEqual([]);
  });

  it("a cancel drops the motif result the engine no longer holds, without an ERROR or a page on the dead id", async () => {
    const { client, paged, restart } = motifClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    await session.run("motif", { pattern: "GAATTC", both_strands: true });
    client.cancel = vi.fn(async () => { restart(); });
    await session.cancel();
    expect(session.results.motif).toBeUndefined();
    expect(session.hasCurrent("motif")).toBe(false);
    expect(session.statusOf("motif")).toBe("idle");
    expect(session.motifHitsCurrent()).toEqual([]);
    await session.loadMotifHits();
    expect(paged).toEqual([]);
    expect(session.notices).toEqual([]);
  });

  it("a record switch while the hits load stops silently", async () => {
    const { client } = motifClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n>b\nAC\n");
    await session.run("motif", { pattern: "GAATTC", both_strands: true });
    const loading = session.loadMotifHits();
    await session.selectRecord(1);
    await loading;
    expect(session.notices).toEqual([]);
    expect(session.motifHitsCurrent()).toEqual([]);
    expect(session.results.motif).toBeUndefined();
  });
});

describe("Session: results that depend on the selected ORF", () => {
  function orfClient() {
    let selected: string | null = null;
    let code = 11;
    let runs = 0;
    const client = {
      setRestoreState: vi.fn(),
      cancel: vi.fn(async () => {}),
      /** Test hook: a later ORF search finds the same ORF with another genetic code. */
      setGeneticCode(next: number) { code = next; },
      async call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
        if (fn === "load_text") return { records: [info(0, "a")] };
        if (fn === "select_record") { selected = null; return info(0, "a"); }
        if (fn === "list_records") return { records: [info(0, "a")], selected_record: 0 };
        if (fn === "session_state") return { records: 1, selected_orf_key: selected, params: {} };
        if (fn === "select_orf") {
          selected = (args.key as string | null) ?? null;
          return selected === null ? null : { key: selected, genetic_code: code };
        }
        if (fn.startsWith("run_")) { runs += 1; return { result_id: `${fn}-${runs}`, module: fn, data: {} }; }
        throw new Error(`unexpected ${fn}`);
      },
    };
    return client;
  }

  for (const module of ["rna", "rna_structure"] as const) {
    it(`${module}: selecting or clearing an ORF makes the result non-current; the same ORF again is current`, async () => {
      const client = orfClient();
      const session = new Session(client);
      await session.loadText("a.fasta", ">a\nACGT\n");
      await session.run(module);
      expect(session.hasCurrent(module)).toBe(true);
      await session.selectOrf("--3:1625-2485");
      expect(session.hasCurrent(module)).toBe(false);
      await session.run(module);
      expect(session.hasCurrent(module)).toBe(true);
      await session.selectOrf(null);
      expect(session.hasCurrent(module)).toBe(false);
      await session.selectOrf("--3:1625-2485");
      // The result for this ORF is still the engine's: current again.
      expect(session.hasCurrent(module)).toBe(true);
      await session.selectOrf("+1:0-99");
      expect(session.hasCurrent(module)).toBe(false);
    });
  }

  it("the same ORF key found with another genetic code is another input", async () => {
    const client = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    await session.selectOrf("--3:1625-2485");
    await session.run("rna");
    client.setGeneticCode(1);
    await session.selectOrf("--3:1625-2485");
    expect(session.hasCurrent("rna")).toBe(false);
  });

  it("the same ORF re-selected after a cancel is not current: the engine no longer holds the result", async () => {
    const client = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    await session.selectOrf("--3:1625-2485");
    await session.run("rna");
    await session.cancel();
    await session.selectOrf("--3:1625-2485");
    expect(session.hasCurrent("rna")).toBe(false);
  });

  it("results that do not read the selected ORF stay current when it changes", async () => {
    const client = orfClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    await session.run("motif", { pattern: "GAATTC" });
    await session.selectOrf("--3:1625-2485");
    expect(session.hasCurrent("motif")).toBe(true);
    expect(session.hasCurrent("overview")).toBe(true);
  });
});

describe("Session: RNA module", () => {
  /** Gated runs: each run_rna / run_rna_structure waits for `release()`, in order. */
  function gatedClient() {
    let selected: string | null = null;
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const gates: (() => void)[] = [];
    let runs = 0;
    const client = {
      calls,
      setRestoreState: vi.fn(),
      cancel: vi.fn(async () => {}),
      release() { gates.shift()?.(); },
      async call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
        calls.push({ fn, args });
        if (fn === "load_text") return { records: [info(0, "a")] };
        if (fn === "select_record") return info(0, "a");
        if (fn === "session_state") return { records: 1, selected_orf_key: selected, params: {} };
        if (fn === "select_orf") {
          selected = (args.key as string | null) ?? null;
          return selected === null ? null : { key: selected, genetic_code: 11 };
        }
        if (fn === "text_window") return { start: args.start, text: "AUG", total_length: 861 };
        if (fn === "run_rna" || fn === "run_rna_structure") {
          runs += 1;
          const id = `${fn}-${runs}`;
          await new Promise<void>((resolve) => gates.push(resolve));
          return { result_id: id, module: fn, data: {} };
        }
        throw new Error(`unexpected ${fn}`);
      },
    };
    return client;
  }

  it("ensureRna runs once for concurrent callers and passes the settings to the bridge", async () => {
    const client = gatedClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const first = session.ensureRna({ profile_window: 50, profile_step: 5 });
    const second = session.ensureRna({ profile_window: 50, profile_step: 5 });
    client.release();
    const [a, b] = await Promise.all([first, second]);
    expect(a).toBe(b);
    expect(client.calls.filter((c) => c.fn === "run_rna").map((c) => c.args)).toEqual([{ profile_window: 50, profile_step: 5 }]);
    expect(session.hasCurrent("rna")).toBe(true);
  });

  it("a run that started before the ORF changed is not reused: ensureRna starts one for the new input", async () => {
    const client = gatedClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const old = session.ensureRna();
    await session.selectOrf("--3:1625-2485");
    const fresh = session.ensureRna();
    expect(client.calls.filter((c) => c.fn === "run_rna")).toHaveLength(2);
    client.release();
    await old;
    // The older run finished for the old input: not current for the selected ORF.
    expect(session.hasCurrent("rna")).toBe(false);
    client.release();
    await fresh;
    expect(session.hasCurrent("rna")).toBe(true);
    expect(session.results.rna.result_id).toBe("run_rna-2");
  });

  it("ensureRnaStructure runs the structure only, never the RNA analysis", async () => {
    const client = gatedClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const pending = session.ensureRnaStructure();
    client.release();
    await pending;
    expect(client.calls.map((c) => c.fn).filter((fn) => fn.startsWith("run_") && fn !== "run_overview")).toEqual(["run_rna_structure"]);
    expect(session.hasCurrent("rna_structure")).toBe(true);
    expect(session.hasCurrent("rna")).toBe(false);
  });

  it("textWindow reads a window of a text field through the bridge; an error is reported and gives null", async () => {
    const client = gatedClient();
    const session = new Session(client);
    const window = await session.textWindow("rna-1", "rna", 60, 3000);
    expect(window).toEqual({ start: 60, text: "AUG", total_length: 861 });
    expect(client.calls.at(-1)).toEqual({ fn: "text_window", args: { result_id: "rna-1", field: "rna", start: 60, length: 3000 } });
    client.call = async () => { throw new EngineError("input", "No result with id gone."); };
    expect(await session.textWindow("gone", "rna", 0, 10)).toBeNull();
    expect(session.notices.map((n) => n.text)).toEqual(["No result with id gone."]);
  });
});

describe("Session: Restriction & cloning", () => {
  type Gate = { fn: string; release: () => void };
  /** Gated runs: each restriction / cloning run waits for `release(fn)`. */
  function gatedClient() {
    let selectedOrf: string | null = null;
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const gates: Gate[] = [];
    let runs = 0;
    const client = {
      calls,
      setRestoreState: vi.fn(),
      cancel: vi.fn(async () => {}),
      release(fn: string) { gates.splice(gates.findIndex((g) => g.fn === fn), 1)[0]?.release(); },
      async call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
        calls.push({ fn, args });
        if (fn === "load_text") return { records: [info(0, "a"), info(1, "b", { sha256: "y" })] };
        if (fn === "select_record") return args.index === 0 ? info(0, "a") : info(1, "b", { sha256: "y" });
        if (fn === "list_records") return { records: [info(0, "a"), info(1, "b", { sha256: "y" })], selected_record: 0 };
        if (fn === "session_state") return { records: 2, selected_orf_key: selectedOrf, params: {} };
        if (fn === "select_orf") {
          selectedOrf = (args.key as string | null) ?? null;
          return selectedOrf === null ? null : { key: selectedOrf, genetic_code: 11 };
        }
        if (/^run_(restriction|cloning|primer)/.test(fn)) {
          runs += 1;
          const id = `${fn}-${runs}`;
          await new Promise<void>((resolve) => gates.push({ fn, release: resolve }));
          return { result_id: id, module: fn, data: {} };
        }
        throw new Error(`unexpected ${fn}`);
      },
    };
    return client;
  }

  const RUNS = [
    ["restriction", "ensureRestriction", "run_restriction", { enzymes: ["EcoRI", "HindIII"], topology: "circular" }],
    ["restriction_analysis", "ensureRestrictionAnalysis", "run_restriction_analysis", { enzymes: null, topology: "linear" }],
    ["cloning", "ensureCloning", "run_cloning", { vector_index: 0, insert_index: 1, top_n: 5 }],
    ["cloning_design", "ensureCloningDesign", "run_cloning_design", { vector_index: 0, insert_index: 1, vector_enzyme: "EcoRI", insert_enzyme: "EcoRI" }],
    ["cloning_evaluation", "ensureCloningEvaluation", "run_cloning_evaluation",
      { vector_index: 0, insert_index: 1, vector_left: "EcoRI", vector_right: "BamHI", insert_left: "EcoRI", insert_right: "BamHI" }],
    ["primer", "ensurePrimer", "run_primer", { target_start: 396, target_end: 447, config: null }],
    ["primer_site", "ensurePrimerSite", "run_primer_site", { enzyme: "EcoRI", site_start: 395, flank: 300, config: null }],
    ["primer_single", "ensurePrimerSingle", "run_primer_single", { sequence: "AGCGGATAACAATTTCACACAGGA", config: null }],
  ] as const;

  for (const [module, ensure, fn, params] of RUNS) {
    it(`${ensure} runs ${fn} once for concurrent callers with the same settings, again for other settings`, async () => {
      const client = gatedClient();
      const session = new Session(client);
      await session.loadText("a.fasta", ">a\nACGT\n");
      const first = (session as any)[ensure](params);
      const second = (session as any)[ensure](params);
      const other = (session as any)[ensure]({ ...params, extra: 1 });
      expect(client.calls.filter((c) => c.fn === fn).map((c) => c.args)).toEqual([params, { ...params, extra: 1 }]);
      client.release(fn);
      client.release(fn);
      const [a, b] = await Promise.all([first, second, other]);
      expect(a).toBe(b);
      expect(session.statusOf(module)).toBe("done");
      expect(session.hasCurrent(module)).toBe(true);
    });

    it(`${module}: the result does not read the selected ORF`, async () => {
      const client = gatedClient();
      const session = new Session(client);
      await session.loadText("a.fasta", ">a\nACGT\n");
      const pending = (session as any)[ensure](params);
      client.release(fn);
      await pending;
      await session.selectOrf("--3:1625-2485");
      expect(session.hasCurrent(module)).toBe(true);
      await session.selectOrf(null);
      expect(session.hasCurrent(module)).toBe(true);
    });

    it(`${module}: a cancel drops the result the engine no longer holds; a record switch makes it stale`, async () => {
      const client = gatedClient();
      const session = new Session(client);
      await session.loadText("a.fasta", ">a\nACGT\n");
      const pending = (session as any)[ensure](params);
      client.release(fn);
      await pending;
      expect(session.results[module]?.result_id).toMatch(new RegExp(`^${fn}-`));
      await session.cancel();
      expect(session.results[module]).toBeUndefined();
      expect(session.hasCurrent(module)).toBe(false);
      expect(session.statusOf(module)).toBe("idle");
      const again = (session as any)[ensure](params);
      client.release(fn);
      await again;
      expect(session.hasCurrent(module)).toBe(true);
      await session.selectRecord(1);
      expect(session.hasCurrent(module)).toBe(false);
    });
  }

  it("the overview analysis and the digest are separate runs: neither starts or replaces the other", async () => {
    const client = gatedClient();
    const session = new Session(client);
    await session.loadText("a.fasta", ">a\nACGT\n");
    const analysis = session.ensureRestrictionAnalysis({});
    const digest = session.ensureRestriction({ enzymes: ["EcoRI"] });
    expect(client.calls.map((c) => c.fn).filter((f) => f.startsWith("run_") && f !== "run_overview")).toEqual([
      "run_restriction_analysis", "run_restriction",
    ]);
    client.release("run_restriction");
    await digest;
    expect(session.hasCurrent("restriction")).toBe(true);
    expect(session.statusOf("restriction_analysis")).toBe("running");
    expect(session.hasCurrent("restriction_analysis")).toBe(false);
    client.release("run_restriction_analysis");
    await analysis;
    expect(session.hasCurrent("restriction_analysis")).toBe(true);
    expect(session.results.restriction.result_id).toMatch(/^run_restriction-/);
    expect(session.results.restriction_analysis.result_id).toMatch(/^run_restriction_analysis-/);
  });
});

describe("Session: currency of restriction and cloning results", () => {
  function threeRecords() {
    const records = [info(0, "a", { sha256: "sa" }), info(1, "b", { sha256: "sb" }), info(2, "c", { sha256: "sc" })];
    let runs = 0;
    const client = {
      setRestoreState: vi.fn(),
      cancel: vi.fn(async () => {}),
      async call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
        if (fn === "load_text") return { records };
        if (fn === "select_record") return records[args.index as number];
        if (fn === "session_state") return { records: 3, selected_orf_key: null, params: {} };
        if (fn.startsWith("run_")) { runs += 1; return { result_id: `${fn}-${runs}`, module: fn, data: {} }; }
        throw new Error(`unexpected ${fn}`);
      },
    };
    return client;
  }
  async function start() {
    const session = new Session(threeRecords());
    await session.loadText("a.fasta", ">a\nAC\n>b\nAC\n>c\nAC\n");
    return session;
  }

  for (const [module, run, params, others] of [
    ["restriction", "ensureRestriction", { enzymes: ["EcoRI"], topology: "circular" },
      [{ enzymes: ["HindIII"], topology: "circular" }, { enzymes: ["EcoRI"], topology: "linear" }]],
    ["restriction_analysis", "ensureRestrictionAnalysis", { enzymes: null, topology: "linear" },
      [{ enzymes: ["EcoRI"], topology: "linear" }, { enzymes: null, topology: "circular" }]],
  ] as const) {
    it(`${module}: current only for the enzymes and topology it ran with`, async () => {
      const session = await start();
      await (session as any)[run](params);
      expect(session.hasCurrent(module, params)).toBe(true);
      expect(session.currentFor(module, params)).toBe(session.results[module]);
      for (const other of others) {
        expect(session.hasCurrent(module, other)).toBe(false);
        expect(session.currentFor(module, other)).toBeNull();
      }
    });
  }

  const cloning = { vector_index: 1, insert_index: 2, enzymes: null, top_n: 5 };
  for (const [name, other] of [
    ["another vector", { ...cloning, vector_index: 0 }],
    ["another insert", { ...cloning, insert_index: 0 }],
    ["other enzymes", { ...cloning, enzymes: ["EcoRI"] }],
    ["another top_n", { ...cloning, top_n: 3 }],
  ] as const) {
    it(`cloning: ${name} is not answered by the current result`, async () => {
      const session = await start();
      await session.ensureCloning(cloning);
      expect(session.hasCurrent("cloning", cloning)).toBe(true);
      expect(session.hasCurrent("cloning", other)).toBe(false);
      expect(session.currentFor("cloning", other)).toBeNull();
    });
  }

  it("cloning results do not depend on the selected record, only on the records the run read", async () => {
    const session = await start();
    await session.selectRecord(0);
    // The vector and the insert are records 1 and 2, unrelated to the selected record 0.
    await session.ensureCloning(cloning);
    expect(session.hasCurrent("cloning", cloning)).toBe(true);
    const design = { vector_index: 1, insert_index: 2, vector_enzyme: "EcoRI", insert_enzyme: "EcoRI" };
    await session.ensureCloningDesign(design);
    expect(session.hasCurrent("cloning_design", design)).toBe(true);
    // A record read by the run changed (another record in its slot): not current.
    session.records = session.records.map((r) => (r.index === 2 ? { ...r, sha256: "other" } : r));
    expect(session.hasCurrent("cloning", cloning)).toBe(false);
    expect(session.hasCurrent("cloning_design", design)).toBe(false);
  });

  const primers = [
    ["primer", "ensurePrimer", { target_start: 396, target_end: 447, config: null },
      [{ target_start: 396, target_end: 448, config: null }, { target_start: 397, target_end: 447, config: null },
        { target_start: 396, target_end: 447, config: { tm_method: "wallace" } }]],
    ["primer_site", "ensurePrimerSite", { enzyme: "EcoRI", site_start: 395, flank: 300, config: null },
      [{ enzyme: "EcoRI", site_start: 395, flank: 100, config: null }, { enzyme: "HindIII", site_start: 395, flank: 300, config: null },
        { enzyme: "EcoRI", site_start: 400, flank: 300, config: null }]],
    ["primer_single", "ensurePrimerSingle", { sequence: "AGCGGATAACAATTTCACACAGGA", config: null },
      [{ sequence: "AGCGGATAACAATTTCACACAGGT", config: null }, { sequence: "AGCGGATAACAATTTCACACAGGA", config: { sodium_mM: 80 } }]],
  ] as const;
  for (const [module, run, params, others] of primers) {
    it(`${module}: current only for the exact settings it ran with`, async () => {
      const session = await start();
      await (session as any)[run](params);
      expect(session.hasCurrent(module, params)).toBe(true);
      expect(session.currentFor(module, params)).toBe(session.results[module]);
      for (const other of others) {
        expect(session.hasCurrent(module, other)).toBe(false);
        expect(session.currentFor(module, other)).toBeNull();
      }
    });
  }

  it("a design and a design around a site read the selected record; a single primer reads no record", async () => {
    const session = await start();
    await session.selectRecord(1);
    await session.ensurePrimer(primers[0][2]);
    await session.ensurePrimerSite(primers[1][2]);
    await session.ensurePrimerSingle(primers[2][2]);
    for (const [module, , params] of primers) expect(session.hasCurrent(module, params)).toBe(true);
    // The record read by the design changed: it is not current; the single primer does not depend on any record.
    session.records = session.records.map((r) => (r.index === 1 ? { ...r, sha256: "other" } : r));
    session.selected = session.records.find((r) => r.index === 1) ?? null;
    expect(session.hasCurrent("primer", primers[0][2])).toBe(false);
    expect(session.hasCurrent("primer_site", primers[1][2])).toBe(false);
    expect(session.hasCurrent("primer_single", primers[2][2])).toBe(true);
  });

  it("selecting another record drops the results (the engine drops them too)", async () => {
    const session = await start();
    await session.ensureCloning(cloning);
    await session.selectRecord(2);
    expect(session.hasCurrent("cloning", cloning)).toBe(false);
    expect(session.currentFor("cloning", cloning)).toBeNull();
  });
});
