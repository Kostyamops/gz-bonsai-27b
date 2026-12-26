// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { SettingsPage } from "../settings/SettingsPage";
import { applyFont, applyTheme, readFont, readTheme, themes } from "../theme";
import init from "../../public/theme-init.js?raw";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete document.documentElement.dataset.font;
  delete document.documentElement.dataset.theme;
  document.documentElement.style.colorScheme = "";
});

it.each(["ru","en"] as const)("persists independent theme and font choices before rendering in %s", async locale => {
  const user = userEvent.setup();
  const page = () => <SettingsPage locale={locale} font={readFont()} onFont={applyFont}
    theme={readTheme()} onTheme={applyTheme} onLocale={vi.fn()} navigate={vi.fn()} />;
  const view = render(page());
  const button = (name: string) => screen.getByRole("button", { name });
  expect(button("SF Pro").getAttribute("aria-pressed")).toBe("true");
  await user.click(button("Inter"));
  const names = locale === "ru" ? ["Призма","Тёмная","Светлая"] : ["Prism","Dark","Light"];
  for (const [i, theme] of themes.entries()) {
    await user.click(button(names[i]));
    delete document.documentElement.dataset.font;
    new Function("localStorage", init)(localStorage);
    view.rerender(page());
    expect(document.documentElement.dataset.font).toBe("inter");
    expect(readTheme()).toBe(theme);
    expect(button(names[i]).getAttribute("aria-pressed")).toBe("true");
    expect(button("Inter").getAttribute("aria-pressed")).toBe("true");
  }
  await user.click(button("SF Pro"));
  expect(readTheme()).toBe("white");
  expect(readFont()).toBe("system");
});

it("uses the system font with inaccessible storage and allows a session override", () => {
  const fail = () => { throw new Error("blocked"); };
  vi.stubGlobal("localStorage", { getItem: fail, setItem: fail });
  new Function("localStorage", init)(localStorage);
  expect(readFont()).toBe("system");
  expect(document.documentElement.dataset.font).toBe("system");
  applyFont("inter");
  expect(document.documentElement.dataset.font).toBe("inter");
});
