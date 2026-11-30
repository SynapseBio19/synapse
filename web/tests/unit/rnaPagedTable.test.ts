// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import PagedTable from "../../src/app/modules/rna/PagedTable.svelte";
import { session } from "../../src/app/state/session.svelte";

afterEach(() => {
  cleanup();
  session.attach(null);
  session.notices = [];
});

function attach(total: number) {
  const calls: Record<string, unknown>[] = [];
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      if (fn !== "page") throw new Error(`unexpected ${fn}`);
      calls.push(args);
      const offset = args.offset as number;
      const limit = args.limit as number;
      const items = Array.from({ length: Math.min(limit, total - offset) }, (_, i) => ({ n: offset + i }));
      return { items, total };
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  return calls;
}

const columns = [{ label: "Value", cell: (item: { n: number }) => `v${item.n}` }];

describe("PagedTable", () => {
  it("shows 'N of M shown' and loads the next window through page", async () => {
    const calls = attach(7);
    render(PagedTable, {
      label: "Items", resultId: "rna-1", field: "items", total: 7,
      first: [{ n: 0 }, { n: 1 }, { n: 2 }], columns, pageSize: 3,
    });
    expect(screen.getByText("3 of 7 shown")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(4);
    await fireEvent.click(screen.getByRole("button", { name: "Show more Items" }));
    expect(await screen.findByText("6 of 7 shown")).toBeTruthy();
    expect(calls).toEqual([{ result_id: "rna-1", field: "items", offset: 3, limit: 3 }]);
    expect(screen.getByText("v5")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Show more Items" }));
    expect(await screen.findByText("7 of 7 shown")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show more Items" })).toBeNull();
  });

  it("an empty list says so and has no button", () => {
    attach(0);
    render(PagedTable, { label: "Items", resultId: "rna-1", field: "items", total: 0, first: [], columns, empty: "None detected." });
    expect(screen.getByText("None detected.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
