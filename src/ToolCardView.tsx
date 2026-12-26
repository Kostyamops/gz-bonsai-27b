import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ConnectedWriteForm, emptyWrite } from "./ConnectedWriteForm";
import type { WriteRequest } from "./WriteDraftForm";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Locale } from "./i18n";
import { safeCardUrl, type ToolCard } from "./toolCards";
const labels = {
  ru: { loading: "Загрузка…", empty: "Нет результатов", cancelled: "Отменено", error: "Не удалось выполнить запрос", more: "Ещё", refresh: "Обновить", ask: "Спросить по карточке", stop: "Остановить", source: "Открыть источник" },
  en: { loading: "Loading…", empty: "No results", cancelled: "Cancelled", error: "Request failed", more: "More", refresh: "Refresh", ask: "Ask about card", stop: "Stop", source: "Open source" },
} as const;
export function ToolCardView({ card, locale, onCancel, onRefresh, onAsk, onPage }: {
  card: ToolCard; locale: Locale; onCancel?: () => void; onRefresh?: () => void; onAsk: () => void; onPage?: (id: string) => Promise<string>;
}) {
  const t = labels[locale];
  const [destination, setDestination] = useState<{ name: string; writeTools?: string[] } | null>(null);
  const [draft, setDraft] = useState<WriteRequest | null>(null);
  useEffect(() => {
    if (!["calendar", "notion"].includes(card.kind) || !card.serverId) return;
    void invoke<{ id: string; name: string; enabled: boolean; writeTools?: string[] }[]>("mcp_profiles")
      .then((profiles) => setDestination(profiles.find((p) => p.id === card.serverId && p.enabled) ?? null)).catch(() => undefined);
  }, [card.kind, card.serverId]);
  const operation = card.kind === "calendar" ? "create_event" : "create_task";
  const canCreate = destination?.writeTools?.includes(operation === "create_event" ? "create_event" : "create_page");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [count, setCount] = useState(5);
  return <section className="tool-card" aria-label={card.title}>
    <strong>{card.title}</strong>
    {card.state === "loading" ? <p role="status">{t.loading} {onCancel && <button onClick={onCancel}>{t.stop}</button>}</p>
      : card.state === "error" || card.state === "cancelled" ? <p role="status">{card.state === "error" ? t.error : t.cancelled}</p>
      : !card.items.length ? <p>{t.empty}</p> : card.items.slice(0, count).map((item) => {
        const url = safeCardUrl(item.sourceUrl);
        return <article key={item.id}><strong>{item.title}</strong>
          <span>{[item.status, item.date, item.location].filter(Boolean).join(" · ")}</span>
          {onPage && <button onClick={() => { void onPage(item.id).then((text) => setDetails((old) => ({ ...old, [item.id]: text || "—" }))).catch(() => setDetails((old) => ({ ...old, [item.id]: t.error }))); }}>{locale === "ru" ? "Детали" : "Details"}</button>}
          {details[item.id] && <p>{details[item.id]}</p>}
          {url && <a href={url} onClick={(event) => { event.preventDefault(); void openUrl(url); }}>{t.source}</a>}
        </article>;
      })}
    {!card.state || card.state === "ready" || card.state === "empty" ? <div className="tool-card-actions">
      {count < card.items.length && <button onClick={() => setCount((n) => n + 5)}>{t.more}</button>}
      {canCreate && <button onClick={() => setDraft(emptyWrite(card.serverId, operation))}>{locale === "ru" ? "Создать запись" : "Create entry"}</button>}
      {onRefresh && <button onClick={onRefresh}>{t.refresh}</button>}
      {card.items.length > 0 && <button onClick={onAsk}>{t.ask}</button>}
    </div> : null}
    {draft && destination && <ConnectedWriteForm locale={locale} initial={draft} destination={destination.name} />}
  </section>;
}
