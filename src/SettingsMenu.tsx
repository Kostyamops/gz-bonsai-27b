import { IconButton } from "./ui/IconButton";
import { translate, type Locale } from "./i18n";
import type { Theme } from "./theme";

export type SettingsPage = "settings" | "models" | "diagnostics" | "about" | "integrations";

export function SettingsMenu({ locale, onNavigate, compact = false }: {
  locale: Locale; onLocale: (locale: Locale) => void; onNavigate: (page: SettingsPage) => void;
  theme: Theme; onTheme: (theme: Theme) => void; compact?: boolean;
}) {
  return <IconButton icon="settings" label={translate(locale, "settings")} onClick={() => onNavigate("settings")} />;
}
