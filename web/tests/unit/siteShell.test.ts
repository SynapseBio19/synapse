// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { SITE } from "../../src/site/content/site";
import { OWNER_INPUT_PATTERN } from "../../src/site/owner-input";

describe("SITE", () => {
  it("has the fixed subline and a slogan that is still an owner marker", () => {
    expect(SITE.subline).toBe("Analyze DNA, RNA and protein sequences in one transparent workflow, in your browser.");
    expect(SITE.slogan).toMatch(OWNER_INPUT_PATTERN);
  });
});
