import { useRef, useState } from "react";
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
    failed: "Не удалось создать запись", event: "Новое событие", task: "Новая задача" },
  en: { title: "Title", start: "Start with offset", end: "End with offset",
    time_zone: "Time zone", calendar_id: "Calendar", database_id: "Notion database", due: "Due date",
    destination: "Profile", review: "Review draft", confirm: "Confirm creation",
    cancel: "Cancel", success: "Created", unknown: "Outcome unknown. Check the source before trying again.",
    failed: "Could not create the entry", event: "New event", task: "New task" },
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
  const [result, setResult] = useState<"success" | "unknown" | "failed" | null>(null);
  const [url, setUrl] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const fields = request.draft.operation === "create_event"
    ? ["title", "start", "end", "time_zone", "calendar_id"] as const
    : ["title", "database_id", "due"] as const;

  function change(field: string, value: string) {
    if (token) { void cancel(token).catch(() => undefined); setToken(null); }
    setResult(null);
    setRequest((current) => ({ ...current, draft: { ...current.draft, [field]: field === "due" && !value ? null : value } }));
  }
  async function review() {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setResult(null);
    try { setToken(await prepare(request)); } catch { setResult("failed"); }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function confirm() {
    if (!token || inFlight.current) return;
    inFlight.current = true; setBusy(true);
    const currentToken = token;
    setToken(null);
    try {
      const outcome = await execute(currentToken, request);
      setResult(outcome.unknown ? "unknown" : "success");
      try {
        const link = outcome.url ? new URL(outcome.url) : null;
        setUrl(link?.protocol === "https:" && !link.username && !link.password ? link.href : undefined);
      } catch { setUrl(undefined); }
    } catch { setResult("unknown"); }
    finally { inFlight.current = false; setBusy(false); }
  }
  function dismiss() {
    if (token) void cancel(token).catch(() => undefined);
    setToken(null); setResult(null); setRequest(initial);
  }
  return <section className="write-draft">
    <strong>{request.draft.operation === "create_event" ? t.event : t.task}</strong>
    <p>{t.destination} · {destination ?? request.profileId}</p>
    {fields.map((field) => <label key={field}>{t[field]}
      <input value={String((request.draft as unknown as Record<string, unknown>)[field] ?? "")}
        disabled={busy || result === "success" || result === "unknown"}
        onChange={(event) => change(field, event.target.value)} />
    </label>)}
    {!result && <button disabled={busy} onClick={() => void (token ? confirm() : review())}>{token ? t.confirm : t.review}</button>}
    {(!result || result === "failed") && <button disabled={busy} onClick={dismiss}>{t.cancel}</button>}
    {result && <p role="status">{t[result]} {result === "success" && url && <a href={url} target="_blank" rel="noreferrer">↗</a>}</p>}
  </section>;
}
