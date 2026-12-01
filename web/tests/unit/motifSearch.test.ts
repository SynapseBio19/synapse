// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import MotifSearch from "../../src/app/modules/sequence/MotifSearch.svelte";
import { session } from "../../src/app/state/session.svelte";

afterEach(cleanup);

const record = {
  index: 0, identifier: "long", description: "", length: 6000, topology: "linear", alphabet: "DNA",
  type_evidence: "CONFIRMED", type_reasons: [], invalid_symbols: [], invalid_symbol_count: 0, sha256: "s", source_name: "f",
};
const hit = (i: number) => ({
  start_0based: i, end_0based_inclusive: i, start_1_based: i + 1, end_1_based: i + 1, strand: "+", matched: "A",
});

describe("MotifSearch with a search capped by the engine", () => {
  it("says N of M hits shown and shows the truncation NOTE", async () => {
    const client = {
      cancel: async () => {},
      setRestoreState: () => {},
      async call(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
        if (fn === "load_text") return { records: [record] };
        if (fn === "select_record") return record;
        if (fn === "session_state") return { records: 1, selected_orf_key: null };
        if (fn === "run_overview") return { result_id: "o", module: "overview", data: {} };
        if (fn === "run_motif") {
          return {
            result_id: "motif-1", module: "motif", parameters: { pattern: "N", max_hits: 10_000 },
            warnings: [], limitations: [], input_sha256: "a".repeat(64), input_description: "long", synapse_version: "1",
            python_version: "3.14", created_at: "2026-11-30T10:00:00+00:00",
            data: {
              pattern: "N", hit_total: 12_000, truncated: true, wraps_origin_searched: false,
              hits: Array.from({ length: 500 }, (_, i) => hit(i)),
            },
          };
        }
        if (fn === "page") {
          const offset = args.offset as number;
          return { items: Array.from({ length: Math.min(500, 10_000 - offset) }, (_, i) => hit(offset + i)), total: 10_000 };
        }
        throw new Error(`unexpected ${fn}`);
      },
    };
    session.attach(client);
    await session.loadText("f.fasta", ">long\nACGT\n");
    await session.run("motif", { pattern: "N", both_strands: true });
    render(MotifSearch, { onGoTo: () => {} });
    // The table lists 100 rows of the 10,000 hits the engine kept out of 12,000 matches.
    await waitFor(() => expect(screen.getByTestId("motif-count").textContent).toBe("100 of 12,000 hits shown"));
    expect(screen.getByText(/The search keeps at most 10,000 hits; 12,000 matches exist/)).toBeTruthy();
    expect(screen.getByText("NOTE")).toBeTruthy();
    await waitFor(() => expect(session.motifHitsCurrent()).toHaveLength(10_000));
  });

  it("explains that a palindromic site is listed once per strand", async () => {
    const client = {
      cancel: async () => {},
      setRestoreState: () => {},
      async call(fn: string): Promise<unknown> {
        if (fn === "load_text") return { records: [record] };
        if (fn === "select_record") return record;
        if (fn === "session_state") return { records: 1, selected_orf_key: null };
        if (fn === "run_overview") return { result_id: "o", module: "overview", data: {} };
        if (fn === "run_motif") {
          return {
            result_id: "motif-2", module: "motif", parameters: { pattern: "GAATTC", max_hits: 10_000 },
            warnings: [], limitations: [], input_sha256: "a".repeat(64), input_description: "long", synapse_version: "1",
            python_version: "3.14", created_at: "2026-11-30T10:00:00+00:00",
            data: {
              pattern: "GAATTC", hit_total: 2, truncated: false, wraps_origin_searched: false,
              hits: [{ ...hit(0), matched: "GAATTC" }, { ...hit(0), strand: "-", matched: "GAATTC" }],
            },
          };
        }
        throw new Error(`unexpected ${fn}`);
      },
    };
    session.attach(client);
    await session.loadText("f.fasta", ">long\nACGT\n");
    await session.run("motif", { pattern: "GAATTC", both_strands: true });
    render(MotifSearch, { onGoTo: () => {} });
    await waitFor(() => expect(screen.getByTestId("motif-count").textContent).toBe("2 hits"));
    expect(
      screen.getByText(/A pattern that equals its own reverse complement matches once on each strand, so each such site is listed twice\./),
    ).toBeTruthy();
  });
});
