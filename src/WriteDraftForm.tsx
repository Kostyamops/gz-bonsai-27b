import { useEffect, useRef, useState } from "react";
import { Button, ConfirmDialog, Field, Notice, TextField } from "./ui";
import type { Locale } from "./i18n";
import "./writeDraft.css";

export type WriteDraft =
  | { operation: "create_event"; title: string; start: string; end: string; time_zone: string; calendar_id: string }
  | { operation: "create_task"; title: string; database_id: string; due: string | null };
export interface WriteRequest { profileId: string; draft: WriteDraft }

const labels = {
  ru: { title: "Заголовок", start: "Начало с часовым смещением", end: "Конец с часовым смещением",
    time_zone: "Часовой пояс", calendar_id: "Календарь", database_id: "База Notion", due: "Срок",
    destination: "Профиль", review: "Проверить черновик", confirm: "Подтвердить создание",
    cancel: "Отмена", success: "Создано", unknown: "Результат неизвестен. Проверьте источник перед новой попыткой.",
    failed: "Не удалось создать запись", expired: "Подтверждение истекло. Проверьте черновик снова.", operation: "Операция", service: "Сервис", check: "Проверить источник", event: "Новое событие", task: "Новая задача" },
  en: { title: "Title", start: "Start with offset", end: "End with offset",
    time_zone: "Time zone", calendar_id: "Calendar", database_id: "Notion database", due: "Due date",
    destination: "Profile", review: "Review draft", confirm: "Confirm creation",
    cancel: "Cancel", success: "Created", unknown: "Outcome unknown. Check the source before trying again.",
    failed: "Could not create the entry", expired: "Confirmation expired. Review the draft again.", operation: "Operation", service: "Service", check: "Check source", event: "New event", task: "New task" },
} as const;

interface Props {
  locale: Locale;
  initial: WriteRequest;
  destination?: string;
  prepare: (request: WriteRequest) => Promise<string>;
  cancel: (token: string) => Promise<void>;
  execute: (token: string, request: WriteRequest) => Promise<{ url?: string; unknown?: boolean }>;
}

export function WriteDraftForm({ locale, initial, destination, prepare, cancel, execute }: Props) {
  const t = labels[locale];
  const [request, setRequest] = useState(initial);
  const [token, setToken] = useState<string | null>(null);
  const [result, setResult] = useState<"success" | "unknown" | "failed" | "expired" | null>(null);
  const [url, setUrl] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const tokenRef = useRef<string | null>(null);
  const generation = useRef(0);
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  const initialKey = JSON.stringify([initial, destination]);
  function invalidate() {
    generation.current++;
    if (tokenRef.current) void cancelRef.current(tokenRef.current).catch(() => undefined);
    tokenRef.current = null;
    setToken(null);
  }
  useEffect(() => {
    setRequest(initial); setToken(null); setResult(null); setUrl(undefined);
    return () => {
      generation.current++;
      if (tokenRef.current) void cancelRef.current(tokenRef.current).catch(() => undefined);
      tokenRef.current = null;
    };
    // A changed profile or draft must invalidate the previous confirmation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialKey]);
  useEffect(() => {
    if (!token) return;
    const timeout = window.setTimeout(() => { invalidate(); setResult("expired"); }, 120_000);
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  const fields = request.draft.operation === "create_event"
    ? ["title", "start", "end", "time_zone", "calendar_id"] as const
    : ["title", "database_id", "due"] as const;

  function change(field: string, value: string) {
    if (token) invalidate();
    setResult(null);
    setRequest((current) => ({ ...current, draft: { ...current.draft, [field]: field === "due" && !value ? null : value } }));
  }
  async function review() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setResult(null);
    const version = generation.current;
    try {
      const prepared = await prepare(request);
      if (generation.current !== version) { void cancelRef.current(prepared).catch(() => undefined); return; }
      tokenRef.current = prepared; setToken(prepared);
    } catch { if (generation.current === version) setResult("failed"); }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function confirm() {
    if (!token || inFlight.current) return;
    inFlight.current = true; setBusy(true);
    const currentToken = token;
    tokenRef.current = null; setToken(null);
    try {
      const outcome = await execute(currentToken, request);
      setResult(outcome.unknown ? "unknown" : "success");
      try {
        const link = outcome.url ? new URL(outcome.url) : null;
        setUrl(link?.protocol === "https:" && !link.username && !link.password ? link.href : undefined);
      } catch { setUrl(undefined); }
    } catch (reason) {
      const message = String(reason);
      setResult(message.includes("MCP_DENIED") ? "failed" : message.includes("Confirmation expired") || message.includes("Confirmation missing") ? "expired" : "unknown");
    }
    finally { inFlight.current = false; setBusy(false); }
  }
  function dismiss() {
    invalidate(); setResult(null); setRequest(initial);
  }
  function cancelReview() { invalidate(); }
  const operation = request.draft.operation === "create_event" ? t.event : t.task;
  return <section className="write-draft">
    <strong>{operation}</strong>
    <p>{t.destination} · {destination ?? request.profileId}</p>
    {fields.map((field) => <Field key={field} label={t[field]}><TextField
      value={String((request.draft as unknown as Record<string, unknown>)[field] ?? "")}
      disabled={busy || result === "success" || result === "unknown"}
      onChange={(event) => change(field, event.target.value)} /></Field>)}
    {!token && result !== "success" && result !== "unknown" && <div className="write-draft__actions">
      <Button variant="primary" busy={busy} onClick={() => void review()}>{t.review}</Button>
      <Button disabled={busy} onClick={dismiss}>{t.cancel}</Button>
    </div>}
    <ConfirmDialog title={t.review} open={Boolean(token)} onOpenChange={(open) => { if (!open) cancelReview(); }}
      confirmLabel={t.confirm} cancelLabel={t.cancel} busy={busy} onConfirm={confirm}>
      <dl className="write-draft__review">
        <dt>{t.service}</dt><dd>{request.draft.operation === "create_event" ? "Calendar" : "Notion"}</dd>
        <dt>{t.destination}</dt><dd>{destination ? `${destination} · ${request.profileId}` : request.profileId}</dd>
        <dt>{t.operation}</dt><dd>{operation}</dd>
        {fields.map(field => <div key={field}><dt>{t[field]}</dt>
          <dd>{String((request.draft as unknown as Record<string, unknown>)[field] ?? "—") || "—"}</dd></div>)}
      </dl>
    </ConfirmDialog>
    {result && <Notice tone={result === "success" ? "success" : result === "unknown" ? "warning" : result === "failed" ? "error" : "neutral"}>
      {t[result]} {result === "success" && url && <a href={url} target="_blank" rel="noreferrer">{t.check}</a>}
    </Notice>}
  </section>;
}
