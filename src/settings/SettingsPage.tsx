import { useEffect, useRef } from "react";
import { Button, Section, Select } from "../ui";
import { translate, type Locale } from "../i18n";
import { fonts, themes, type InterfaceFont, type Theme } from "../theme";
import type { SettingsPage as Destination } from "../SettingsMenu";

export function SettingsPage({ locale, theme, font, onFont, onLocale, onTheme, navigate }: {
  font: InterfaceFont; onFont: (font: InterfaceFont) => void;
  locale: Locale; theme: Theme; onLocale: (v: Locale) => void; onTheme: (v: Theme) => void;
  navigate: (page: Destination | "chat") => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return <div className="settings-page">
    <Button variant="ghost" onClick={() => navigate("chat")}>{t("openChat")}</Button>
    <h1 ref={title} tabIndex={-1}>{t("settings")}</h1>
    <div className="settings-page-grid">
      <nav aria-label={t("settings")}>
        <span aria-current="page">{t("settings")}</span>
        {([["models","navModels"],["integrations","integrations"],["diagnostics","navDiagnostics"],["about","navAbout"]] as const).map(([page, key]) =>
          <Button key={page} variant="ghost" onClick={() => navigate(page)}>{t(key)}</Button>)}
      </nav>
      <div>
        <Section title={t("theme")}>
          <div className="settings-theme-options">
            {themes.map(item => <Button key={item} variant={theme === item ? "secondary" : "ghost"} aria-pressed={theme === item} onClick={() => onTheme(item)}>
              <span className={`settings-theme-preview settings-theme-preview--${item}`} aria-hidden="true"><i /><i /><i /></span>
              {t(item === "white" ? "themeWhite" : item === "prism" ? "themePrism" : "themeBlack")}
            </Button>)}
          </div>
        </Section>
        <Section title={t("interfaceFont")} description={t("fontExample")}>
          <div className="settings-font-options">
            {fonts.map(item => <Button key={item} variant="ghost" aria-pressed={font === item}
              onClick={() => onFont(item)}>
              <span className={`font-${item}`}>{item === "inter" ? "Inter" : "SF Pro"}</span>
            </Button>)}
          </div>
        </Section>
        <Section title={t("language")}>
          <Select aria-label={t("language")} value={locale} onChange={e => onLocale(e.target.value as Locale)}>
            <option value="ru">Русский</option><option value="en">English</option>
          </Select>
        </Section>
      </div>
    </div>
  </div>;
}
