import { Button, Checkbox, Select, TextField } from "./ui";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CalendarSettings, type CalendarBinding } from "./CalendarSettings";
import { NotionSettings, type NotionBinding } from "./NotionSettings";
import type { Tool } from "./Integrations";
import type { Locale } from "./i18n";
interface Profile { id: string; name: string; enabled: boolean }
export function ProviderSettings({ locale, profiles, onConnect }: {
  locale: Locale; profiles: Profile[]; onConnect: (url: string) => void;
}) {
  const ru = locale === "ru";
  const [id, setId] = useState("");
  const [tools, setTools] = useState<Tool[]>([]);
  const [calendars, setCalendars] = useState<{ id: string; title: string }[]>([]);
  const [notion, setNotion] = useState<[string, NotionBinding] | null>(null);
  const [saved, setSaved] = useState<[string, CalendarBinding] | null>(null);
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => { void invoke<[string, CalendarBinding] | null>("calendar_binding").then(setSaved).catch(() => undefined); }, []);
  useEffect(() => { void invoke<[string, NotionBinding] | null>("notion_binding").then(setNotion).catch(() => undefined); }, []);
  async function selectProfile(value: string) {
    setId(value); setTools([]); setCalendars([]); setMessage(""); setRevision((n) => n + 1);
    if (!value) return;
    try { setTools(await invoke<Tool[]>("mcp_tools", { id: value })); } catch { setMessage(ru ? "Ошибка подключения" : "Connection failed"); }
  }
  async function loadCalendars(tool: string) {
    try { setCalendars(await invoke("calendar_list", { id, tool })); }
    catch { setMessage(ru ? "Не удалось получить календари" : "Could not load calendars"); }
  }
  async function saveCalendar(binding: CalendarBinding) {
    try { await invoke("calendar_save", { id, binding }); setSaved([id, binding]); setMessage(ru ? "Сохранено" : "Saved"); }
    catch { setMessage(ru ? "Проверьте сопоставление" : "Check the mapping"); }
  }
  async function saveNotion(binding: NotionBinding) {
    try { await invoke("notion_save", { id, binding }); setNotion([id, binding]); setMessage(ru ? "Сохранено" : "Saved"); }
    catch { setMessage(ru ? "Проверьте сопоставление" : "Check the mapping"); }
  }
  return <section className="provider-settings">
    <label>{ru ? "Профиль для сопоставления" : "Profile to map"} <Select value={id} onChange={(e) => void selectProfile(e.target.value)}>
      <option value="">—</option>{profiles.filter((p) => p.enabled).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </Select></label>
    {id && tools.length > 0 ? <CalendarSettings key={id + revision} locale={locale} tools={tools} calendars={calendars}
      initial={saved?.[0] === id ? saved[1] : undefined} onConnect={onConnect}
      onLoadCalendars={(tool) => void loadCalendars(tool)} onSave={(binding) => void saveCalendar(binding)} />
      : <Button onClick={() => onConnect("https://calendarmcp.googleapis.com/mcp/v1")}>Google Calendar</Button>}
    {id && tools.length > 0 ? <NotionSettings key={"notion" + id + revision} locale={locale} tools={tools}
      initial={notion?.[0] === id ? notion[1] : undefined} onConnect={onConnect} onSave={(binding) => void saveNotion(binding)} />
      : <Button onClick={() => onConnect("https://mcp.notion.com/mcp")}>Notion</Button>}
    {message && <p role="status">{message}</p>}
  </section>;
}
