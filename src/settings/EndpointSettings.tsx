import { useState } from "react";
import { Button, Field, Notice, Section, Status, TextField } from "../ui";
import { translate, type Locale } from "../i18n";

export function EndpointSettings({ locale, port, ready, disabled, copied, onCopy, onPort }: {
  locale: Locale; port: number; ready: boolean; disabled: boolean; copied: boolean;
  onCopy: () => void; onPort: (port: number) => void;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const [value, setValue] = useState(String(port));
  const [invalid, setInvalid] = useState(false);
  return <Section title={t("openAiEndpoint")} description={t(ready ? "endpointReady" : "endpointStartsWithModel")}>
    <Status tone={ready ? "success" : "neutral"} label={t(ready ? "available" : "offline")} />
    <div className="endpoint-address"><code>http://127.0.0.1:{port}/v1</code>
      <Button onClick={onCopy}>{t(copied ? "endpointCopied" : "copyEndpoint")}</Button></div>
    <form className="endpoint-port" noValidate onSubmit={event => {
      event.preventDefault();
      const next = Number(value);
      if (!/^\d+$/.test(value) || !Number.isInteger(next) || next < 1024 || next > 65535) { setInvalid(true); return; }
      setInvalid(false); onPort(next);
    }}>
      <Field label={t("port")} error={invalid ? t("invalidPort") : undefined}>
        <TextField type="number" min={1024} max={65535} value={value} disabled={disabled}
          onChange={event => { setValue(event.target.value); setInvalid(false); }} />
      </Field>
      <Button type="submit" disabled={disabled || value === String(port)}>{t("applyPort")}</Button>
    </form>
  </Section>;
}
