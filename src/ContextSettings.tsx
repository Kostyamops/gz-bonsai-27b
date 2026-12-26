import { useState } from "react";
import { parseContext } from "./modelContext";
import { translate, type Locale } from "./i18n";

interface Props {
  locale: Locale;
  selected: number;
  automatic: boolean;
  limit: number;
  active?: number | null;
  disabled: boolean;
  onApply: (value: number | null) => Promise<void>;
  onRestore?: () => Promise<void>;
}

export function ContextSettings({ locale, selected, automatic, limit, active, disabled, onApply, onRestore }: Props) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const sizes = [2048, 4096, 8192, 16384, 32768].filter((size) => size <= limit);
  const [mode, setMode] = useState(automatic ? "auto" : sizes.includes(selected) ? String(selected) : "manual");
  const [input, setInput] = useState(String(selected));
  const parsed = parseContext(mode === "manual" ? input : mode, limit);
  return <section className="context-settings">
    <strong>{t("context")}</strong>
    <p>{t("contextMemoryWarning")}</p>
    <label>{t("contextSelection")}<select value={mode} disabled={disabled} onChange={(event) => {
      const next = event.target.value;
      setMode(next);
      if (next !== "auto" && next !== "manual") setInput(next);
    }}>
      <option value="auto">{t("contextAuto")}</option>
      {sizes.map((size) => <option key={size} value={size}>{size / 1024}K</option>)}
      <option value="manual">{t("contextCustom")}</option>
    </select></label>
    {mode === "manual" && <label>{t("contextTokens")}<input type="text" inputMode="numeric" value={input} disabled={disabled} onChange={(event) => setInput(event.target.value)} /></label>}
    {mode === "manual" && parsed === null && <p role="alert">{t("contextInvalid")} {limit}</p>}
    {active != null && <p>{t("contextActive")} {active}</p>}
    <button className="quiet" disabled={disabled || (mode !== "auto" && parsed === null)} onClick={() => void onApply(mode === "auto" ? null : parsed)}>{active != null ? t("contextApplyRestart") : t("save")}</button>
    {onRestore && <button className="quiet" disabled={disabled} onClick={() => void onRestore()}>{t("contextRestore")}</button>}
  </section>;
}
