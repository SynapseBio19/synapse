// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, render, screen, waitFor, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import BindingSiteVariants from "../../src/app/modules/shared/BindingSiteVariants.svelte";
import { session, type BindingCheck } from "../../src/app/state/session.svelte";
import { variants } from "../../src/app/state/variants.svelte";
import fixture from "./binding-variants-fixture.json";

// The bridge's own replies (gen_binding_variants_fixture.py): a design with a variant in a primer's 3' end, and the
// same design with a variant in no binding site.
const PRIMER = fixture.primer as unknown as BindingCheck;
const NONE = fixture.none as unknown as BindingCheck;
const WARNING = "A variant in a binding site can reduce binding or cutting; HIGH means the primer's 3' end or the guide's seed or PAM.";

afterEach(() => {
  cleanup();
  session.attach(null);
  variants.reset();
});

function attach(reply: (id: string, n: number) => BindingCheck | null) {
  const calls: Record<string, unknown>[] = [];
  session.attach({
    async call(fn: string, args: Record<string, unknown> = {}) {
      if (fn !== "variants_in_binding_sites") return {};
      calls.push(args);
      return reply(String(args.result_id), calls.length);
    },
    cancel: async () => undefined,
    setRestoreState: () => undefined,
  });
  return calls;
}

describe("Variants in binding sites", () => {
  it("lists the engine's findings with its severity and the terminal's WARNING", async () => {
    const calls = attach(() => structuredClone(PRIMER));
    render(BindingSiteVariants, { resultId: "primer-1" });
    await waitFor(() => expect(screen.getByTestId("binding-variants")).toBeTruthy());
    expect(calls).toEqual([{ result_id: "primer-1" }]);
    expect(screen.getByRole("heading", { name: "Variants in binding sites" })).toBeTruthy();
    expect(screen.getByTestId("binding-contig").textContent).toBe(PRIMER.contig);
    const rows = screen.getAllByTestId("binding-finding");
    expect(rows).toHaveLength(PRIMER.findings.length);
    PRIMER.findings.forEach((finding, i) => {
      expect(within(rows[i]).getByTestId("finding-variant").textContent)
        .toBe(`${finding.position.toLocaleString("en-US")} ${finding.reference}>${finding.alternative}`);
      expect(within(rows[i]).getByTestId("finding-severity").textContent).toBe(finding.severity);
      expect(rows[i].textContent).toContain(finding.feature);
      expect(rows[i].textContent).toContain(finding.region);
    });
    expect(screen.getByText(WARNING)).toBeTruthy();
    expect(screen.queryByText("No variant lies in a binding site of these designs.")).toBeNull();
  });

  it("says in a NOTE that no variant lies in a binding site", async () => {
    attach(() => structuredClone(NONE));
    render(BindingSiteVariants, { resultId: "primer-1" });
    await waitFor(() => expect(screen.getByText("No variant lies in a binding site of these designs.")).toBeTruthy());
    expect(screen.queryAllByTestId("binding-finding")).toHaveLength(0);
    expect(screen.queryByText(WARNING)).toBeNull();
  });

  it("shows nothing while the sequence has no mapping", async () => {
    const calls = attach(() => null);
    render(BindingSiteVariants, { resultId: "primer-1" });
    await waitFor(() => expect(calls.length).toBe(1));
    expect(screen.queryByTestId("binding-variants")).toBeNull();
  });

  it("asks again for a new design result and never shows the check of the old one", async () => {
    const calls = attach((id) => structuredClone(id === "primer-1" ? PRIMER : NONE));
    const { rerender } = render(BindingSiteVariants, { resultId: "primer-1" });
    await waitFor(() => expect(screen.getAllByTestId("binding-finding").length).toBe(PRIMER.findings.length));
    await rerender({ resultId: "primer-2" });
    expect(screen.queryAllByTestId("binding-finding")).toHaveLength(0);
    await waitFor(() => expect(screen.getByText("No variant lies in a binding site of these designs.")).toBeTruthy());
    expect(calls.map((c) => c.result_id)).toEqual(["primer-1", "primer-2"]);
  });

  it("asks again when the variant mapping changes", async () => {
    let mapped = true;
    const calls = attach(() => (mapped ? structuredClone(PRIMER) : null));
    render(BindingSiteVariants, { resultId: "primer-1" });
    await waitFor(() => expect(screen.getByTestId("binding-variants")).toBeTruthy());
    mapped = false;
    variants.mappedContig = "plasmid1";
    await waitFor(() => expect(calls.length).toBe(2));
    await waitFor(() => expect(screen.queryByTestId("binding-variants")).toBeNull());
  });

  it("hides the old check as soon as the mapping changes, before the new reply arrives", async () => {
    let release: (value: BindingCheck) => void = () => undefined;
    let first = true;
    session.attach({
      async call() {
        if (first) {
          first = false;
          return structuredClone(PRIMER);
        }
        return new Promise<BindingCheck>((resolve) => (release = resolve));
      },
      cancel: async () => undefined,
      setRestoreState: () => undefined,
    });
    render(BindingSiteVariants, { resultId: "primer-1" });
    await waitFor(() => expect(screen.getByTestId("binding-variants")).toBeTruthy());
    variants.mappedContig = "other";
    await waitFor(() => expect(screen.queryByTestId("binding-variants")).toBeNull());
    release(structuredClone(NONE));
    await waitFor(() => expect(screen.getByText("No variant lies in a binding site of these designs.")).toBeTruthy());
  });
});
