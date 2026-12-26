export type Theme = "prism" | "black" | "white";
export const themes: Theme[] = ["prism", "black", "white"];
export function readTheme(): Theme {
  try {
    const value = localStorage.getItem("bonsai-local-theme");
    return themes.includes(value as Theme) ? value as Theme : "prism";
  } catch { return "prism"; }
}
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === "white" ? "light" : "dark";
  try { localStorage.setItem("bonsai-local-theme", theme); } catch { /* Session only. */ }
}

export const fonts = ["system", "inter"] as const;
export type InterfaceFont = typeof fonts[number];

export function readFont(): InterfaceFont {
  try {
    return localStorage.getItem("bonsai-local-font") === "inter" ? "inter" : "system";
  } catch { return "system"; }
}

export function applyFont(font: InterfaceFont) {
  document.documentElement.dataset.font = font;
  try { localStorage.setItem("bonsai-local-font", font); } catch { /* Session only. */ }
}
