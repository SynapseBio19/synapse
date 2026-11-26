// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from "vitest";
import { EngineError } from "../../src/app/engine/protocol";
import { Session, type RecordInfo } from "../../src/app/state/session.svelte";

function info(index: number, identifier: string, over: Partial<RecordInfo> = {}): RecordInfo {
  return {
    index, identifier, description: "", length: 100 + index, topology: "linear", alphabet: "DNA",
    type_evidence: "", sha256: "x", source_name: "f.fasta", ...over,
  };
}

/** A fake client that numbers records like the bridge does and records every call. */
function fakeClient(opts: { failLoadWith?: string; failRun?: string } = {}) {
  const records: RecordInfo[] = [];
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const restore = vi.fn();
  const client = {
    calls,
    restore,
    setRestoreState: restore,
    cancel: vi.fn(async () => {}),
    async call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
      calls.push({ fn, args });
      if (fn === "load_text") {
        if (opts.failLoadWith) throw new EngineError("input", opts.failLoadWith);
        const text = String(args.text);
        const count = (text.match(/^>/gm) ?? []).length || 1;
        const added = Array.from({ length: count }, (_, i) => info(records.length + i, `${args.filename}-${i + 1}`));
        records.push(...added);
        return { records: added };
      }
      if (fn === "select_record") return records[args.index as number];
      if (fn === "session_state") return { records: records.length };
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
    expect(client.calls.at(-2)).toEqual({ fn: "run_overview", args: { profile_window: 50, profile_step: 5 } });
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
