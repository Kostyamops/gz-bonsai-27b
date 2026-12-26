import type { ReactNode } from "react";
import { Section } from "../ui";
import { translate, type Locale } from "../i18n";

export function PrivacySettings({ locale, children }: { locale: Locale; children: ReactNode }) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return <Section title={t("privacySettings")} description={t("debugPrivacy")}>{children}</Section>;
}
