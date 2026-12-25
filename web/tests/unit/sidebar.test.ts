// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Sidebar from "../../src/app/components/Sidebar.svelte";
import Notice from "../../src/app/components/Notice.svelte";

afterEach(cleanup);

describe("Sidebar", () => {
  it("lists the groups and entries exactly", () => {
    render(Sidebar, { current: "overview", onSelect: () => {} });
    for (const group of ["SEQUENCE ANALYSIS", "DESIGN & COMPARISON", "SEARCH", "SESSION"]) {
      expect(screen.getByText(group)).toBeTruthy();
    }
    for (const name of [
      "Sequence overview", "ORFs", "RNA", "Protein", "Restriction & cloning", "Primer design",
      "Mutation & variants", "BLAST (NCBI)", "Literature", "Reports & export", "Help",
    ]) {
      expect(screen.getByRole("link", { name })).toBeTruthy();
    }
  });

  it("marks the Planner as disabled, with the badge, and not a link", () => {
    render(Sidebar, { current: "overview", onSelect: () => {} });
    const planner = screen.getByText("AI Experiment Planner").closest("[aria-disabled]")!;
    expect(planner.getAttribute("aria-disabled")).toBe("true");
    expect(planner.textContent).toContain("Coming soon");
    expect(planner.tagName).not.toBe("A");
    expect(planner.hasAttribute("href")).toBe(false);
    expect(planner.getAttribute("tabindex")).toBeNull();
  });

  it("shows the Limited badge on CRISPR", () => {
    render(Sidebar, { current: "overview", onSelect: () => {} });
    expect(screen.getByRole("link", { name: /CRISPR/ }).textContent).toContain("Limited");
  });

  it("ends with the links to the website and its legal pages, which open in a new tab and say so", async () => {
    const onSelect = vi.fn();
    render(Sidebar, { current: "overview", onSelect });
    const links = screen.getAllByRole("link");
    const last = links.slice(-3);
    expect(last.map((link) => link.getAttribute("href"))).toEqual(["/", "/privacy/", "/impressum/"]);
    expect(last).toEqual(["Website", "Privacy policy", "Impressum"].map((name) => screen.getByRole("link", { name: `${name} (opens in a new tab)` })));
    for (const link of last) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener");
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("selects a module on click and marks the current one", async () => {
    const onSelect = vi.fn();
    render(Sidebar, { current: "orfs", onSelect });
    expect(screen.getByRole("link", { name: "ORFs" }).getAttribute("aria-current")).toBe("page");
    await fireEvent.click(screen.getByRole("link", { name: "RNA" }));
    expect(onSelect).toHaveBeenCalledWith("rna");
  });
});

describe("Notice", () => {
  it("writes the level word before the text; error is an alert", () => {
    render(Notice, { level: "error", text: "Boom" });
    const el = screen.getByRole("alert");
    expect(el.textContent).toMatch(/^\s*ERROR\s+Boom/);
  });
  it("uses WARNING and NOTE words", () => {
    render(Notice, { level: "warning", text: "Careful" });
    render(Notice, { level: "note", text: "FYI" });
    expect(screen.getByText("WARNING")).toBeTruthy();
    expect(screen.getByText("NOTE")).toBeTruthy();
  });
});
