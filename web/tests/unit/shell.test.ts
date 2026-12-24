// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import Shell from "../../src/app/components/Shell.svelte";
import { addNotice, cancelWithNotice, dismissNotice } from "../../src/app/notices";
import type { NoticeItem } from "../../src/app/modules";

// jsdom has no ResizeObserver, which the shell uses to measure the top bar and the window; what follows from them is measured in
// sticky.spec.ts.
beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(cleanup);

const err: NoticeItem = { level: "error", text: "Restore failed" };

describe("Shell notices", () => {
  it("renders an error notice with role alert", () => {
    render(Shell, { status: "ready", notices: [err], onCancel: () => {}, onDismiss: () => {} });
    expect(screen.getByRole("alert").textContent).toContain("Restore failed");
  });

  it("calls onDismiss from the Dismiss button", async () => {
    const onDismiss = vi.fn();
    render(Shell, { status: "ready", notices: [err], onCancel: () => {}, onDismiss });
    await fireEvent.click(screen.getByRole("button", { name: "Dismiss: Restore failed" }));
    expect(onDismiss).toHaveBeenCalledWith(err);
  });
});

describe("Top bar save status", () => {
  it("follows the autosave: saved, saving and not saved", async () => {
    const view = render(Shell, { status: "ready", onCancel: () => {}, saveStatus: "saved" });
    expect(screen.getByTestId("save-status").textContent).toBe("Saved in this browser");
    await view.rerender({ status: "ready", onCancel: () => {}, saveStatus: "saving" });
    expect(screen.getByTestId("save-status").textContent).toBe("Saving…");
    await view.rerender({ status: "ready", onCancel: () => {}, saveStatus: "failed" });
    expect(screen.getByTestId("save-status").textContent).toBe("Not saved — see the message");
  });
});

describe("notice list helpers", () => {
  it("does not add an identical notice", () => {
    const once = addNotice([], err);
    expect(addNotice(once, { ...err })).toHaveLength(1);
    expect(addNotice(once, { level: "warning", text: err.text })).toHaveLength(2);
  });

  it("dismisses a notice", () => {
    expect(dismissNotice([err], err)).toEqual([]);
  });

  it("a rejecting cancel yields exactly one ERROR notice, even repeated", async () => {
    const client = { cancel: () => Promise.reject(new Error("restore failed")) };
    let list = await cancelWithNotice(client, []);
    list = await cancelWithNotice(client, list);
    expect(list).toEqual([{ level: "error", text: "restore failed" }]);
  });

  it("a successful cancel leaves the list unchanged", async () => {
    const list = await cancelWithNotice({ cancel: async () => {} }, [err]);
    expect(list).toEqual([err]);
  });
});
