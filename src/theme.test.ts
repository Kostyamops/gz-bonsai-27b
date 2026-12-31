import { describe, expect, it, vi } from "vitest";
import { readTheme } from "./theme";

describe("theme preference", () => {
  it("falls back safely when storage is unavailable or invalid", () => {
    vi.stubGlobal("localStorage", { getItem: () => "invalid" });
    expect(readTheme()).toBe("green");
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); } });
    expect(readTheme()).toBe("green");
    vi.unstubAllGlobals();
  });
  it("defaults to Prism on a fresh install", () => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(readTheme()).toBe("prism");
    vi.unstubAllGlobals();
  });
  it("accepts each supported preference", () => {
    for (const theme of ["prism", "green", "black", "white"]) {
      vi.stubGlobal("localStorage", { getItem: () => theme });
      expect(readTheme()).toBe(theme);
    }
    vi.unstubAllGlobals();
  });
});
