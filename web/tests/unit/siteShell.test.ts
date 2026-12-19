// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { SITE, SLOGAN_PARTS } from "../../src/site/content/site";
import { OWNER_INPUT_PATTERN } from "../../src/site/owner-input";

describe("SITE", () => {
  it("builds the slogan from its three parts, and has the fixed sentence below it", () => {
    expect(SLOGAN_PARTS).toEqual(["Analyze.", "Trace.", "Go further."]);
    expect(SITE.slogan).toBe("Analyze. Trace. Go further.");
    expect(SITE.subline).toBe("Most coding sequences start with ATG. See where yours leads.");
    expect(`${SITE.slogan} ${SITE.subline}`).not.toMatch(OWNER_INPUT_PATTERN);
  });
});
