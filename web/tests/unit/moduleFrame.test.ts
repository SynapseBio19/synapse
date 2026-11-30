// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import FrameHarness from "./FrameHarness.svelte";
import type { ResultView, RunStatus } from "../../src/app/state/session.svelte";

afterEach(cleanup);

const view: ResultView = {
  result_id: "rna-1", module: "rna", parameters: { window: 40 }, warnings: [], limitations: ["A limit."],
  input_sha256: "a".repeat(64), input_description: "pUC19", synapse_version: "1", python_version: "3.14",
  created_at: "2026-11-30T10:00:00+00:00", data: {},
};
const tabs = [{ id: "one", label: "First" }, { id: "two", label: "Second" }];

function frame(status: RunStatus, over: Record<string, unknown> = {}) {
  return render(FrameHarness, {
    tabs, current: "one", status, view: status === "done" ? view : null, onRunAgain: () => {}, ...over,
  });
}

describe("ModuleFrame", () => {
  it("shows settings, kpis, body and the method box for a finished run", () => {
    frame("done");
    expect(screen.getByText("the settings")).toBeTruthy();
    expect(screen.getByText("the kpis")).toBeTruthy();
    expect(screen.getByTestId("body").textContent).toBe("body of one");
    expect(screen.getByText("Method & limits")).toBeTruthy();
    expect(screen.getByText("A limit.")).toBeTruthy();
  });

  it("switches tabs and hands the current tab to the body", async () => {
    const onTab = vi.fn();
    frame("done", { onTab });
    const first = screen.getByRole("tab", { name: "First" });
    const second = screen.getByRole("tab", { name: "Second" });
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(second.getAttribute("aria-selected")).toBe("false");
    await fireEvent.click(second);
    expect(second.getAttribute("aria-selected")).toBe("true");
    expect(first.getAttribute("aria-selected")).toBe("false");
    expect(screen.getByTestId("body").textContent).toBe("body of two");
    expect(onTab).toHaveBeenCalledWith("two");
  });

  it("shows the job status with Cancel while running, without body or method box", () => {
    frame("running");
    expect(screen.getByTestId("module-job")).toBeTruthy();
    expect(screen.queryByTestId("body")).toBeNull();
    expect(screen.queryByText("Method & limits")).toBeNull();
  });

  it("shows the exact cancel NOTE and Run again", async () => {
    const onRunAgain = vi.fn();
    frame("cancelled", { onRunAgain });
    expect(screen.getByText("Cancelled. Run the analysis again when you are ready.")).toBeTruthy();
    expect(screen.getByText("NOTE")).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(onRunAgain).toHaveBeenCalledTimes(1);
  });

  it("points an error to the message above and offers Run again", async () => {
    const onRunAgain = vi.fn();
    frame("error", { onRunAgain });
    expect(screen.getByText(/could not be computed; the message above says why/)).toBeTruthy();
    await fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    expect(onRunAgain).toHaveBeenCalledTimes(1);
  });
});
