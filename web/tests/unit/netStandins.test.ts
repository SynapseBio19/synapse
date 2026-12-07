// SPDX-License-Identifier: AGPL-3.0-or-later
// The Node stand-ins serve the recordings with the rules of the native stand-in (web/engine/tests/recorded_open_request.py).
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadRecording, NCBI_BLAST_URL, standinEndpoints, startStandins, type Standins } from "../e2e/net-standins";

const FIXTURES = new URL("../fixtures/network/", import.meta.url);
let standins: Standins;
const recording = loadRecording();

beforeAll(async () => {
  standins = await startStandins({ literaturePort: 0, ncbiPort: 0 });
});
afterAll(async () => {
  await standins.close();
});

const bytes = async (response: Response) => Buffer.from(await response.arrayBuffer());

describe("literature stand-in", () => {
  it("serves every recorded request byte for byte, with CORS", async () => {
    for (const [key, entry] of Object.entries(recording.literature)) {
      const url = new URL(key.split(" ", 2)[1]);
      const response = await fetch(`${standins.literatureBase}/${url.host}${url.pathname}${url.search}`);
      expect(response.status).toBe(entry.status);
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect((await bytes(response)).equals(readFileSync(new URL(entry.file, FIXTURES)))).toBe(true);
    }
  });

  it("answers another query of a provider with its recording and an unknown path with 404", async () => {
    const key = Object.keys(recording.literature).find((k) => k.includes("europepmc"))!;
    const url = new URL(key.split(" ", 2)[1]);
    const other = await fetch(`${standins.literatureBase}/${url.host}${url.pathname}?query=other`);
    expect(other.status).toBe(200);
    expect((await fetch(`${standins.literatureBase}/example.test/nothing`)).status).toBe(404);
  });

  it("can delay its answers and answer 503 for one path, for the Literature specs", async () => {
    const key = Object.keys(recording.literature).find((k) => k.includes("esearch"))!;
    const url = new URL(key.split(" ", 2)[1]);
    const address = `${standins.literatureBase}/${url.host}${url.pathname}${url.search}`;
    standins.failLiterature("esearch.fcgi");
    expect((await fetch(address)).status).toBe(503);
    const other = Object.keys(recording.literature).find((k) => k.includes("openalex"))!;
    const otherUrl = new URL(other.split(" ", 2)[1]);
    expect((await fetch(`${standins.literatureBase}/${otherUrl.host}${otherUrl.pathname}${otherUrl.search}`)).status).toBe(200);
    standins.failLiterature(null);
    standins.delayLiterature(150);
    const started = Date.now();
    expect((await fetch(address)).status).toBe(200);
    expect(Date.now() - started).toBeGreaterThanOrEqual(140);
    standins.delayLiterature(0);
  });

  it("maps every recorded provider URL and the BLAST URL in the test map", () => {
    const map = standinEndpoints("http://127.0.0.1:1", "http://127.0.0.1:2");
    expect(map[NCBI_BLAST_URL]).toBe("http://127.0.0.1:2/Blast.cgi");
    expect(map["https://api.openalex.org/works"]).toBe("http://127.0.0.1:1/api.openalex.org/works");
    expect(Object.keys(map)).toHaveLength(1 + new Set(Object.keys(recording.literature).map((k) => new URL(k.split(" ", 2)[1]).origin + new URL(k.split(" ", 2)[1]).pathname)).size);
  });
});

describe("NCBI stand-in", () => {
  const get = (extra: Record<string, string>) => fetch(`${standins.ncbiBase}/Blast.cgi?${new URLSearchParams({ CMD: "Get", RID: recording.blast.rid, ...extra })}`);

  it("submits, answers WAITING once, then READY, then the XML, and counts the calls", async () => {
    standins.resetNcbi();
    const put = await fetch(`${standins.ncbiBase}/Blast.cgi`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ CMD: "Put", PROGRAM: "blastn", DATABASE: "refseq_genomic", QUERY: ">q\r\nACGT" }),
    });
    expect(await put.text()).toContain(`RID = ${recording.blast.rid}`);
    const statuses: string[] = [];
    for (let i = 0; i < 2; i += 1) statuses.push(/Status=(\w+)/.exec(await (await get({ FORMAT_OBJECT: "SearchInfo" })).text())![1]);
    expect(statuses).toEqual([recording.blast.waiting_recorded ? "WAITING" : "READY", "READY"]);
    expect(await (await get({ FORMAT_TYPE: "XML" })).text()).toContain("<BlastOutput");
    expect(standins.ncbiCalls()).toMatchObject({ put: 1, status: 2, xml: 1, total: 4 });
    expect(standins.ncbiCalls().log[0]).toBe("POST Put");
  });

  it("reports an unrecorded request ID as UNKNOWN and rejects a stray request", async () => {
    const unknown = await fetch(`${standins.ncbiBase}/Blast.cgi?CMD=Get&RID=NOTARECORDEDRID&FORMAT_OBJECT=SearchInfo`);
    expect(await unknown.text()).toContain("Status=UNKNOWN");
    expect((await fetch(`${standins.ncbiBase}/Blast.cgi?CMD=Nope`)).status).toBe(400);
    expect((await fetch(`${standins.ncbiBase}/other`)).status).toBe(404);
  });
});
