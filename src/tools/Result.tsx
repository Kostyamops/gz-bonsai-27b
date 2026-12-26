import type { ReactNode } from "react";
import { Status, type StatusTone } from "../ui";

export function Result({ title, status, tone, meta, children, actions }: {
  title: string; status: string; tone: StatusTone; meta?: string; children?: ReactNode; actions?: ReactNode;
}) {
  return <section className="tool-result" aria-label={title}>
    <header className="tool-result__header"><strong>{title}</strong><Status tone={tone} label={status} /></header>
    {meta && <p className="tool-result__meta">{meta}</p>}
    <div className="tool-result__body">{children}</div>
    {actions && <div className="tool-result__actions">{actions}</div>}
  </section>;
}
export function resultTime(value: string, locale: "ru" | "en") {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return undefined;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `${new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(date)} · ${zone}`;
}
