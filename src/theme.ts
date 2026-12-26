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
