// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { isComputer } from "../../src/app/device/gate";

describe("isComputer", () => {
  it("rejects a phone (375x812, touch only)", () => {
    expect(isComputer({ width: 375, height: 812, anyFinePointer: false })).toBe(false);
  });
  it("accepts a laptop (1366x768, fine pointer)", () => {
    expect(isComputer({ width: 1366, height: 768, anyFinePointer: true })).toBe(true);
  });
  it("accepts 1024x768 with a fine pointer", () => {
    expect(isComputer({ width: 1024, height: 768, anyFinePointer: true })).toBe(true);
  });
  it("rejects 800x600 without a fine pointer", () => {
    expect(isComputer({ width: 800, height: 600, anyFinePointer: false })).toBe(false);
  });
  it("rejects a small window even with a fine pointer", () => {
    expect(isComputer({ width: 1200, height: 600, anyFinePointer: true })).toBe(false);
  });
});
