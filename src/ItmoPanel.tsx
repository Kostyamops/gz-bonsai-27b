import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Locale } from "./i18n";
import { Button, Checkbox, EmptyState, Row, TextField } from "./ui";
import { Result } from "./tools/Result";
import "./itmoPanel.css";

type Action = "today" | "tomorrow" | "scores" | "grades";
interface Config { command: string; installedCommand: boolean }
interface Item { id: string; title: string; date: string | null; time: string | null; teacher: string | null; room: string | null; group: string | null; points: string | null }
interface Card { version: number; kind: string; items: Item[] }

const labels = {
  ru: { title: "ИТМО", today: "Пары сегодня", tomorrow: "Пары завтра", scores: "Баллы", grades: "Зачётка",
    command: "Команда", installed: "Установленный itmo-mcp", consent: "Разрешаю запуск команды. npx может скачать пакет.",
    save: "Сохранить профиль", check: "Проверить инструменты", remove: "Убрать профиль", empty: "Нет данных за выбранный период.",
    hint: "Прямые запросы выполняются без модели. Для входа используйте инструкцию itmo-mcp.",
    auth: "Сессия ИТМО истекла. Выполните itmo-mcp renew по инструкции пакета.",
    unavailable: "Инструмент недоступен. Для БАРС может требоваться отдельный доступ ITMO.ID.",
    commandError: "Команда не найдена. Проверьте Node.js или путь к itmo-mcp.",
    error: "Запрос ИТМО не выполнен. Проверьте подключение и вход.", ready: "Доступные инструменты", saved: "Профиль сохранён." },
  en: { title: "ITMO", today: "Classes today", tomorrow: "Classes tomorrow", scores: "Points", grades: "Grade book",
    command: "Command", installed: "Installed itmo-mcp", consent: "Allow this command to run. npx may download the package.",
    save: "Save profile", check: "Check tools", remove: "Remove profile", empty: "No data for this period.",
    hint: "Direct requests work without a model. Follow the itmo-mcp sign-in instructions.",
    auth: "ITMO session expired. Follow the package instructions for itmo-mcp renew.",
    unavailable: "Tool unavailable. BARS may require separate ITMO.ID access.",
    commandError: "Command not found. Check Node.js or the itmo-mcp path.",
    error: "ITMO request failed. Check the connection and sign-in.", ready: "Available tools", saved: "Profile saved." },
} as const;

export function ItmoPanel({ locale, available }: { locale: Locale; available: boolean }) {
  const t = labels[locale];
  const [config, setConfig] = useState<Config | null>(null);
  const [editing, setEditing] = useState<Config | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState("");
  const [card, setCard] = useState<Card | null>(null);

  function error(reason: unknown) {
    const code = String(reason);
    setMessage(code.includes("ITMO_AUTH") ? t.auth : code.includes("ITMO_TOOL_UNAVAILABLE") ? t.unavailable
      : code.includes("ITMO_COMMAND") ? t.commandError : t.error);
  }
  async function load() {
    if (loaded || !available) return;
    try {
      const current = await invoke<Config | null>("itmo_profile");
      setConfig(current);
      setEditing(current ?? await invoke<Config>("itmo_suggest_command"));
      setLoaded(true);
    } catch (reason) { error(reason); }
  }
  async function save() {
    if (!editing || !consent || busy) return;
    setBusy(true); setMessage("");
    try {
      await invoke("itmo_save_profile", { config: editing, confirmed: true });
      setConfig(editing); setConsent(false); setMessage(t.saved);
    } catch (reason) { error(reason); }
    finally { setBusy(false); }
  }
  async function check() {
    setBusy(true); setMessage(""); setCard(null);
    try {
      const tools = await invoke<string[]>("itmo_check");
      setMessage(tools.length ? `${t.ready} · ${tools.join(", ")}` : t.unavailable);
    } catch (reason) { error(reason); }
    finally { setBusy(false); }
  }
  async function read(action: Action) {
    setBusy(true); setMessage(""); setCard(null);
    try { setCard(await invoke<Card>("itmo_read", { action })); }
    catch (reason) { error(reason); }
    finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setMessage("");
    try {
      await invoke("itmo_remove_profile");
      setConfig(null); setConsent(false); setCard(null);
    } catch (reason) { error(reason); }
    finally { setBusy(false); }
  }
  if (!available) return null;
  return <details className="itmo-panel" onToggle={(event) => { if (event.currentTarget.open) void load(); }}>
    <summary>{t.title}</summary>
    <p>{t.hint} <a href="https://github.com/alllexey-dev/itmo-mcp#вход-в-итмо" target="_blank" rel="noreferrer">itmo-mcp</a></p>
    {editing && <div className="itmo-config">
      <label>{t.command}<TextField value={editing.command} disabled={busy} onChange={(event) => {
        setEditing({ ...editing, command: event.target.value }); setConsent(false);
      }} /></label>
      <label><Checkbox checked={editing.installedCommand} disabled={busy} onChange={(event) => {
        setEditing({ ...editing, installedCommand: event.target.checked }); setConsent(false);
      }} />{t.installed}</label>
      <code>{editing.command}{editing.installedCommand ? "" : " -y itmo-mcp"}</code>
      <label><Checkbox checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />{t.consent}</label>
      <Button disabled={busy || !consent || !editing.command.trim()} onClick={() => void save()}>{t.save}</Button>
    </div>}
    {config && <div className="itmo-actions">
      <Button disabled={busy} onClick={() => void check()}>{t.check}</Button>
      {(["today", "tomorrow", "scores", "grades"] as const).map((action) =>
        <Button key={action} disabled={busy} onClick={() => void read(action)}>{t[action]}</Button>)}
      <Button disabled={busy} onClick={() => void remove()}>{t.remove}</Button>
    </div>}
    {message && <p role="status">{message}</p>}
    {card && <Result title={t.title} status={card.items.length ? t.ready : t.empty} tone={card.items.length ? "success" : "neutral"}>
      {!card.items.length ? <EmptyState title={t.empty} /> : card.items.map(item => <Row key={item.id} title={item.title}
        detail={[item.date, item.time, item.group, item.room, item.teacher, item.points].filter(Boolean).join(" · ")} />)}
    </Result>}
  </details>;
}
