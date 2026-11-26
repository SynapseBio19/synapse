// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import css from "../../src/styles/tokens.css?raw";

describe("design tokens", () => {
  it("define the dark palette as CSS variables", () => {
    expect(css).toContain("--cyan: #22d3ee");
    expect(css).toContain("--bg: #060b14");
  });
});
