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
  it("accepts 1200x600 with a fine pointer", () => {
    expect(isComputer({ width: 1200, height: 600, anyFinePointer: true })).toBe(true);
  });
  it("accepts a 1366x768 laptop whose window leaves 650 px of inner height", () => {
    expect(isComputer({ width: 1366, height: 650, anyFinePointer: true })).toBe(true);
  });
  it("accepts 1280x590 with a fine pointer", () => {
    expect(isComputer({ width: 1280, height: 590, anyFinePointer: true })).toBe(true);
  });
  it("rejects a phone in landscape (844x390), with or without a fine pointer", () => {
    expect(isComputer({ width: 844, height: 390, anyFinePointer: false })).toBe(false);
    expect(isComputer({ width: 844, height: 390, anyFinePointer: true })).toBe(false);
  });
  it("accepts exactly 700x480 and rejects 700x479 (fine pointer)", () => {
    expect(isComputer({ width: 700, height: 480, anyFinePointer: true })).toBe(true);
    expect(isComputer({ width: 700, height: 479, anyFinePointer: true })).toBe(false);
  });
  it("rejects a window narrower than 700 px even with a fine pointer", () => {
    expect(isComputer({ width: 699, height: 900, anyFinePointer: true })).toBe(false);
  });
});
