import { useEffect, useRef } from "react";
import { Button, Icon, Section } from "../ui";
import { translate, type Locale } from "../i18n";
import { fonts, themes, type InterfaceFont, type Theme } from "../theme";
import type { SettingsPage as Destination } from "../SettingsMenu";
import "./SettingsPage.css";

const destinations = [
  ["models", "navModels", "models"],
  ["integrations", "integrations", "tools"],
  ["diagnostics", "navDiagnostics", "debug"],
  ["about", "navAbout", "info"],
] as const;

export function SettingsNavigation({ locale, onNavigate }: {
  locale: Locale; onNavigate: (page: Destination) => void;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return <nav className="settings-nav" aria-label={t("settings")}>
    <span aria-current="page"><Icon name="appearance" size={16} />{t("appearance")}</span>
    {destinations.map(([page, key, icon]) =>
      <Button key={page} variant="ghost" leadingIcon={icon} onClick={() => onNavigate(page)}>{t(key)}</Button>)}
  </nav>;
}

export function SettingsPage({ locale, compact = false, theme, font, onFont, onLocale, onTheme, navigate }: {
  compact?: boolean; font: InterfaceFont; onFont: (font: InterfaceFont) => void;
  locale: Locale; theme: Theme; onLocale: (v: Locale) => void; onTheme: (v: Theme) => void;
  navigate: (page: Destination | "chat") => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return <div className="settings-page">
    <Button className="settings-back" variant="ghost" leadingIcon="arrowLeft" onClick={() => navigate("chat")}>{t("openChat")}</Button>
    <h1 ref={title} tabIndex={-1}>{t("settings")}</h1>
    <div className="settings-page-grid">
      {compact && <SettingsNavigation locale={locale} onNavigate={navigate} />}
      <div className="appearance-options">
        <Section title={t("theme")}>
          <div className="settings-theme-options">
            {themes.map(item => <Button key={item} variant="ghost" aria-pressed={theme === item} onClick={() => onTheme(item)}>
              <span className={`settings-theme-preview settings-theme-preview--${item}`} aria-hidden="true">
                <i /><i /><i /><i />
              </span>
              <span className="theme-caption">
                {t(item === "white" ? "themeWhite" : item === "prism" ? "themePrism" : "themeBlack")}
                {theme === item && <Icon name="check" size={16} />}
              </span>
            </Button>)}
          </div>
        </Section>
        <Section title={t("interfaceFont")} description={t("fontExample")}>
          <div className="settings-switch" role="group" aria-label={t("interfaceFont")}>
            {fonts.map(item => <Button key={item} variant="ghost" aria-pressed={font === item}
              onClick={() => onFont(item)}>
              <span className={`font-${item}`}>{item === "inter" ? "Inter" : "SF Pro"}</span>
            </Button>)}
          </div>
        </Section>
        <Section title={t("language")}>
          <div className="settings-switch" role="group" aria-label={t("language")}>
            {(["ru", "en"] as const).map(item => <Button key={item} variant="ghost" lang={item}
              aria-pressed={locale === item} onClick={() => onLocale(item)}>
              {item === "ru" ? "Русский" : "English"}
            </Button>)}
          </div>
        </Section>
      </div>
    </div>
  </div>;
}
