export type Theme = "green" | "black" | "white";
export const themes: Theme[] = ["white", "green", "black"];
export function readTheme(): Theme {
  try {
    const value = localStorage.getItem("bonsai-local-theme");
    return themes.includes(value as Theme) ? value as Theme : "green";
  } catch { return "green"; }
}
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === "black" ? "dark" : "light";
  try { localStorage.setItem("bonsai-local-theme", theme); } catch { /* Session only. */ }
}
