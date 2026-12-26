import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ConnectedWriteForm, emptyWrite } from "./ConnectedWriteForm";
import type { WriteRequest } from "./WriteDraftForm";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Locale } from "./i18n";
import { safeCardUrl, type ToolCard } from "./toolCards";
import { Button, EmptyState, Notice, Row } from "./ui";
import { Result, resultTime } from "./tools/Result";
const labels = {
  ru: { loading: "Загрузка…", ready: "Готово", empty: "Нет результатов", cancelled: "Отменено", error: "Не удалось выполнить запрос", more: "Ещё", refresh: "Обновить", ask: "Спросить по карточке", stop: "Остановить", source: "Открыть источник", details: "Детали", create: "Создать запись" },
  en: { loading: "Loading…", ready: "Ready", empty: "No results", cancelled: "Cancelled", error: "Request failed", more: "More", refresh: "Refresh", ask: "Ask about card", stop: "Stop", source: "Open source", details: "Details", create: "Create entry" },
} as const;
export function ToolCardView({ card, locale, onCancel, onRefresh, onAsk, onPage }: {
  card: ToolCard; locale: Locale; onCancel?: () => void; onRefresh?: () => void; onAsk: () => void; onPage?: (id: string) => Promise<string>;
}) {
  const t = labels[locale];
  const [destination, setDestination] = useState<{ name: string; writeTools?: string[] } | null>(null);
  const [draft, setDraft] = useState<WriteRequest | null>(null);
  useEffect(() => {
    if (!["calendar", "notion"].includes(card.kind) || !card.serverId) return;
    let cancelled = false;
    void invoke<{ id: string; name: string; enabled: boolean; writeTools?: string[] }[]>("mcp_profiles")
      .then((profiles) => { if (!cancelled) setDestination(profiles.find((p) => p.id === card.serverId && p.enabled) ?? null); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [card.kind, card.serverId]);
  const operation = card.kind === "calendar" ? "create_event" : "create_task";
  const canCreate = destination?.writeTools?.includes(operation === "create_event" ? "create_event" : "create_page");
  const [details, setDetails] = useState<Record<string, string>>({});
  const [count, setCount] = useState(5);
  const state = card.state === "ready" && !card.items.length ? "empty" : card.state ?? (card.items.length ? "ready" : "empty");
  const status = state === "loading" ? t.loading : state === "error" ? t.error : state === "cancelled" ? t.cancelled : state === "empty" ? t.empty : t.ready;
  return <Result title={card.title} status={status} tone={state === "error" ? "error" : state === "loading" ? "pending" : state === "ready" ? "success" : "neutral"}
    meta={resultTime(card.fetchedAt, locale)}
    actions={<>
      {state === "loading" && onCancel && <Button onClick={onCancel}>{t.stop}</Button>}
      {(state === "ready" || state === "empty") && <>
        {count < card.items.length && <Button onClick={() => setCount(n => n + 5)}>{t.more}</Button>}
        {canCreate && <Button onClick={() => setDraft(emptyWrite(card.serverId, operation))}>{t.create}</Button>}
        {onRefresh && <Button onClick={onRefresh}>{t.refresh}</Button>}
        {card.items.length > 0 && <Button onClick={onAsk}>{t.ask}</Button>}
      </>}
    </>}>
    {state === "error" ? <Notice tone="error">{t.error}</Notice> : state === "empty" ? <EmptyState title={t.empty} /> :
      state === "ready" && card.items.slice(0, count).map(item => {
        const url = safeCardUrl(item.sourceUrl);
        return <Row key={item.id} title={item.title} detail={[item.status, item.date, item.location].filter(Boolean).join(" · ")}
          meta={details[item.id] && <p className="tool-result__detail">{details[item.id]}</p>}
          actions={<>
            {onPage && <Button onClick={() => { void onPage(item.id).then(text => setDetails(old => ({ ...old, [item.id]: text || "—" }))).catch(() => setDetails(old => ({ ...old, [item.id]: t.error }))); }}>{t.details}</Button>}
            {url && <a href={url} onClick={(event) => { event.preventDefault(); void openUrl(url); }}>{t.source}</a>}
          </>} />;
      })}
    {draft && destination && <ConnectedWriteForm locale={locale} initial={draft} destination={destination.name} />}
  </Result>;
}
