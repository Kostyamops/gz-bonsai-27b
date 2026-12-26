import { describe, expect, it } from "vitest";
import { contextFor, parseContext, readContextPreferences } from "./modelContext";

describe("model context preferences", () => {
  it("keeps independent sizes and falls back to the catalog or local 4B default", () => {
    const preferences = readContextPreferences({ a: 4096, b: 8192, bad: -1 });
    expect(contextFor(preferences, "a", 16384)).toBe(4096);
    expect(contextFor(preferences, "b", 16384)).toBe(8192);
    expect(contextFor(preferences, "local-4b", 4096)).toBe(4096);
    expect(contextFor(preferences, "b", 4096, 4096)).toBe(4096);
  });
  it("rejects malformed, fractional and out-of-range values", () => {
    for (const value of ["", " ", "2.5", "1023", "262145", "-4096", "4e3"]) {
      expect(parseContext(value)).toBeNull();
    }
    expect(parseContext(" 8192 ")).toBe(8192);
    expect(parseContext("8192", 4096)).toBeNull();
    expect(readContextPreferences(null)).toEqual({});
    expect(readContextPreferences([4096])).toEqual({});
    expect(readContextPreferences({ a: "4096", b: 1.5, c: 262145 })).toEqual({});
  });
});
