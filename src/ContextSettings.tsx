import { useState } from "react";
import { MIN_CONTEXT, MAX_CONTEXT, parseContext } from "./modelContext";
import { translate, type Locale } from "./i18n";

interface Props {
  locale: Locale;
  selected: number;
  automatic: boolean;
  autoSize: number;
  limit: number;
  active?: number | null;
  disabled: boolean;
  onApply: (value: number | null) => Promise<void>;
  onRestore?: () => Promise<void>;
}

export function ContextSettings({ locale, selected, autoSize, automatic, limit, active, disabled, onApply, onRestore }: Props) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const maximum = Math.min(MAX_CONTEXT, limit);
  const sizes = [MIN_CONTEXT, 2048, 4096, 8192, 16384, 32768, 65536, 131072, MAX_CONTEXT]
    .filter(size => size <= maximum);
  const [mode, setMode] = useState(automatic ? "auto" : sizes.includes(selected) ? String(selected) : "manual");
  const [input, setInput] = useState(String(selected));
  const parsed = parseContext(mode === "manual" ? input : mode, limit);
  const steps = sizes.includes(maximum) ? sizes : [...sizes, maximum];
  const value = mode === "auto" ? Math.min(autoSize, maximum) : parsed ?? MIN_CONTEXT;
  const position = steps.reduce((best, size, index) =>
    Math.abs(size - value) < Math.abs(steps[best] - value) ? index : best, 0);
  return <section className="context-settings">
    <label>{t("contextSelection")}<select value={mode} disabled={disabled} onChange={(event) => {
      const next = event.target.value;
      setMode(next);
      if (next !== "auto" && next !== "manual") setInput(next);
    }}>
      <option value="auto">{t("contextAuto")}</option>
      {sizes.map((size) => <option key={size} value={size}>{size / 1024}K</option>)}
      <option value="manual">{t("contextCustom")}</option>
    </select></label>
    <div className="context-scale">
      <input type="range" min={0} max={steps.length - 1} value={position}
        aria-label={t("contextTokens")} aria-valuetext={String(steps[position])}
        style={{backgroundSize: `${100 * position / Math.max(1, steps.length - 1)}% 4px, 100% 4px`}}
        disabled={disabled || steps.length === 1} onChange={(event) => {
          const next = steps[Number(event.target.value)];
          setMode(sizes.includes(next) ? String(next) : "manual");
          setInput(String(next));
        }} />
      <small>1K</small><small>{maximum % 1024 ? maximum : maximum / 1024 + "K"}</small>
    </div>
    {mode === "manual" && <label>{t("contextTokens")}<input type="text" inputMode="numeric" value={input} disabled={disabled} onChange={(event) => setInput(event.target.value)} /></label>}
    {mode === "manual" && parsed === null && <p role="alert">{t("contextInvalid")} {limit}</p>}
    <p>{t("contextMemoryWarning")}</p>
    {active != null && <p>{t("contextActive")} {active}</p>}
    <button className="primary" disabled={disabled || (mode !== "auto" && parsed === null)} onClick={() => void onApply(mode === "auto" ? null : parsed)}>{active != null ? t("contextApplyRestart") : t("save")}</button>
    {onRestore && <button className="quiet" disabled={disabled} onClick={() => void onRestore()}>{t("contextRestore")}</button>}
  </section>;
}
