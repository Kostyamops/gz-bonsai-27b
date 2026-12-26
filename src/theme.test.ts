// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import init from "../public/theme-init.js?raw";
import { applyTheme, readTheme, themes } from "./theme";

const initialize = (storage: Storage) => new Function("localStorage", init)(storage);
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.colorScheme = "";
});

describe("theme preference", () => {
  it.each(themes)("initializes and reloads %s consistently", (theme) => {
    localStorage.setItem("bonsai-local-theme", theme);
    initialize(localStorage);
    expect(document.documentElement.dataset.theme).toBe(theme);
    expect(document.documentElement.style.colorScheme).toBe(theme === "white" ? "light" : "dark");
    expect(readTheme()).toBe(theme);
  });

  it("falls back to prism for an unknown or inaccessible preference", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    for (const storage of [{ getItem: () => "green" }, { getItem: () => "invalid" }, blocked]) {
      vi.stubGlobal("localStorage", storage);
      initialize(storage as unknown as Storage);
      expect(document.documentElement.dataset.theme).toBe("prism");
      expect(readTheme()).toBe("prism");
    }
    vi.unstubAllGlobals();
  });

  it("switches immediately and tolerates a failed write", () => {
    for (const theme of themes) {
      applyTheme(theme);
      expect(document.documentElement.dataset.theme).toBe(theme);
      expect(readTheme()).toBe(theme);
    }
    vi.stubGlobal("localStorage", { setItem: () => { throw new Error("blocked"); } });
    expect(() => applyTheme("white")).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe("white");
    vi.unstubAllGlobals();
  });
});
