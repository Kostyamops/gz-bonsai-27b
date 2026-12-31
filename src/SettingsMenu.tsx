import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { themes, type Theme } from "./theme";
import { translate, type Locale } from "./i18n";

export type SettingsPage = "appearance" | "api" | "search" | "models" | "diagnostics" | "about" | "integrations";

export function SettingsMenu({ locale, onLocale, onNavigate, theme, onTheme, compact = false }: {
  locale: Locale;
  onLocale: (locale: Locale) => void;
  onNavigate: (page: SettingsPage) => void;
  compact?: boolean;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  function close(restore = false) {
    setOpen(false);
    if (restore) trigger.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (open && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
        : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
  }
  return <div className={`settings-menu ${compact ? "settings-menu-compact" : ""}`} ref={root} onKeyDown={onKeyDown}
    onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close(); }}>
    <button ref={trigger} className="settings-trigger" aria-label={t("settings")} aria-haspopup="menu" aria-expanded={open} onClick={() => open ? close() : setOpen(true)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3h4l.6 2.4 2 .9 2.2-1.3 2 3.5-1.8 1.7.2 2.2 2.2 1.3-1.8 3.5-2.5-.6-1.8 1.3-.5 2.6h-4l-.6-2.5-2-.9-2.2 1.3-2-3.5 1.8-1.7-.2-2.2L3.4 10l1.8-3.5 2.5.6 1.8-1.3z" /><circle cx="12" cy="12" r="3" /></svg>
      {!compact && <span>{t("settings")}</span>}
    </button>
    {open && <div className="settings-popover" role="menu" aria-label={t("settings")} ref={menu}>
      {(["models", "integrations", "diagnostics", "about"] as const).map((page) => <button key={page} role="menuitem" onClick={() => { close(true); onNavigate(page); }}>{t(page === "models" ? "navModels" : page === "integrations" ? "integrations" : page === "diagnostics" ? "navDiagnostics" : "navAbout")}</button>)}
      {(["appearance","search","api"] as const).map(page => <button key={page} role="menuitem" onClick={() => {close(true); onNavigate(page);}}>
        {t(page === "appearance" ? "appearance" : page === "search" ? "searchSettingsTitle" : "localApi")}
      </button>)}
      <div className="settings-language" role="group" aria-label={t("theme")}>
        <small>{t("theme")}</small>
        {themes.map((item) => <button key={item} role="menuitemradio" aria-checked={theme === item} onClick={() => { onTheme(item); close(true); }}>{t(item === "prism" ? "themePrism" : item === "green" ? "themeGreen" : item === "black" ? "themeBlack" : "themeWhite")}</button>)}
      </div>
      <div className="settings-language" role="group" aria-label={t("language")}>
        <small>{t("language")}</small>
        {(["ru", "en"] as const).map((item) => <button key={item} role="menuitemradio" aria-checked={locale === item} onClick={() => { onLocale(item); close(true); }}>{item === "ru" ? "Русский" : "English"}</button>)}
      </div>
    </div>}
  </div>;
}
