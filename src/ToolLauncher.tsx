import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button, Popover, TextField, TextArea, Select } from "./ui";
import type { Locale } from "./i18n";
import type { Tool } from "./Integrations";
import { ConnectedWriteForm, emptyWrite } from "./ConnectedWriteForm";
import type { WriteRequest } from "./WriteDraftForm";
interface Profile { id: string; name: string; enabled: boolean; readTools: string[]; writeTools?: string[] }
export type ItmoAction = "today" | "tomorrow" | "scores" | "grades";
export type Period = "today" | "tomorrow" | "week";
export interface ToolRun { profile: string; tool: string; args: Record<string, unknown>; token?: string }
const labels = {
  ru: { title: "Инструменты", profile: "Источник", tool: "Инструмент", params: "Параметры JSON", run: "Выполнить", review: "Проверить вызов", confirm: "Подтвердить точные параметры", error: "Не удалось подготовить вызов", settings: "Настроить интеграции", none: "Нет включённых профилей" },
  en: { title: "Tools", profile: "Source", tool: "Tool", params: "Arguments JSON", run: "Run", review: "Review call", confirm: "Confirm these arguments", error: "Could not prepare the call", settings: "Configure integrations", none: "No enabled profiles" },
} as const;
interface Field { type?: string; enum?: unknown[]; description?: string }
export function ToolLauncher({ locale, onRun, onSettings, onCalendar, onNotion, onItmo }: { locale: Locale; onRun: (run: ToolRun) => void; onSettings: () => void; onCalendar: (period: Period) => void; onNotion: (query: string) => void; onItmo: (action: ItmoAction) => void }) {
  const t = labels[locale];
  const [open, setOpen] = useState(false);
  const [writeDraft, setWriteDraft] = useState<WriteRequest | null>(null);
  const [itmo, setItmo] = useState(false);
  const [notion, setNotion] = useState(false);
  const [query, setQuery] = useState("");
  const [calendar, setCalendar] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profile, setProfile] = useState("");
  const [tools, setTools] = useState<Tool[]>([]);
  const [tool, setTool] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [json, setJson] = useState("{}");
  const [review, setReview] = useState<ToolRun | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = tools.find((item) => item.name === tool);
  const schema = selected?.inputSchema as { properties?: Record<string, Field>; required?: string[] } | undefined;
  const fields = Object.entries(schema?.properties ?? {});
  const simple = Boolean(schema && schema.properties && fields.every(([, f]) => ["string", "number", "integer", "boolean"].includes(f.type ?? "") && (!f.enum || f.enum.every((v) => typeof v === "string"))));
  const allowed = profiles.find((p) => p.id === profile)?.readTools.includes(tool);
  async function loadProfiles(open: boolean) {
    if (!open) return;
    void invoke("itmo_profile").then((value) => setItmo(Boolean(value))).catch(() => undefined);
    void invoke("notion_binding").then((value) => setNotion(Boolean(value))).catch(() => undefined);
    void invoke("calendar_binding").then((value) => setCalendar(Boolean(value))).catch(() => undefined);
    try { setProfiles((await invoke<Profile[]>("mcp_profiles")).filter((p) => p.enabled)); }
    catch { setError(t.error); }
  }
  async function chooseProfile(id: string) {
    setWriteDraft(null); setProfile(id); setTools([]); setTool(""); setReview(null); setValues({}); setError("");
    if (!id) return;
    setBusy(true);
    try { setTools(await invoke<Tool[]>("mcp_tools", { id })); }
    catch { setError(t.error); } finally { setBusy(false); }
  }
  function argsFromForm(): Record<string, unknown> {
    if (!simple) {
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      return parsed as Record<string, unknown>;
    }
    const args: Record<string, unknown> = {};
    for (const [key, field] of fields) {
      const value = values[key];
      if (value === undefined || value === "") {
        if (schema?.required?.includes(key)) {
          if (field.type === "boolean") args[key] = false;
          else throw new Error();
        }
        continue;
      }
      if (field.type === "number" || field.type === "integer") {
        const n = Number(value);
        if (!Number.isFinite(n) || (field.type === "integer" && !Number.isInteger(n))) throw new Error();
        args[key] = n;
      } else args[key] = field.type === "boolean" ? value === "true" : value;
    }
    return args;
  }
  async function submit() {
    setError("");
    try {
      const run = { profile, tool, args: argsFromForm() };
      if (allowed) { onRun(run); setReview(null); return; }
      setBusy(true);
      const token = await invoke<string>("mcp_prepare_call", { id: profile, tool, args: run.args });
      setReview({ ...run, token });
    } catch { setError(t.error); } finally { setBusy(false); }
  }
  return <Popover open={open} onOpenChange={(value) => { setOpen(value); void loadProfiles(value); }}
    label={t.title} trigger={<Button variant="ghost" className="composer-chip" leadingIcon="tools" aria-label={t.title}><span>{t.title}</span></Button>}>
    <div className="tool-launcher-panel">
      <strong>{t.title}</strong>
      {itmo && <div className="tool-card-actions">{(["today", "tomorrow", "scores", "grades"] as const).map((action, i) =>
        <Button key={action} onClick={() => onItmo(action)}>ITMO · {(locale === "ru" ? ["пары сегодня", "пары завтра", "баллы", "зачётка"] : ["classes today", "classes tomorrow", "points", "grades"])[i]}</Button>)}</div>}
      {calendar && <div className="tool-card-actions">{(["today", "tomorrow", "week"] as const).map((period, i) =>
        <Button key={period} onClick={() => onCalendar(period)}>Calendar · {(locale === "ru" ? ["сегодня", "завтра", "неделя"] : ["today", "tomorrow", "week"])[i]}</Button>)}</div>}
      {notion && <form onSubmit={(e) => { e.preventDefault(); if (query.trim()) onNotion(query.trim().slice(0, 256)); }}>
        <label>Notion<TextField value={query} onChange={(e) => setQuery(e.target.value)} maxLength={256} /></label>
        <Button type="submit" disabled={!query.trim()}>{locale === "ru" ? "Найти" : "Search"}</Button>
      </form>}
      {!profiles.length && <p>{t.none}</p>}
      <label>{t.profile}<Select value={profile} disabled={busy} onChange={(e) => void chooseProfile(e.target.value)}>
        <option value="">—</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select></label>
      {tools.length > 0 && <label>{t.tool}<Select value={tool} onChange={(e) => { setTool(e.target.value); setValues({}); setJson("{}"); setReview(null); }}>
        <option value="">—</option>{tools.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
      </Select></label>}
      {profiles.find((p) => p.id === profile)?.writeTools?.map((name) => <Button key={name}
        onClick={() => setWriteDraft(emptyWrite(profile, name === "create_event" ? "create_event" : "create_task"))}>{locale === "ru" ? "Создать" : "Create"} · {name}</Button>)}
      {writeDraft && <ConnectedWriteForm key={writeDraft.draft.operation + writeDraft.profileId} locale={locale} initial={writeDraft}
        destination={profiles.find((p) => p.id === writeDraft.profileId)?.name ?? writeDraft.profileId} />}
      {tool && (simple ? fields.map(([key, field]) => <label key={key}>{key}{schema?.required?.includes(key) ? " *" : ""}
        {field.enum || field.type === "boolean" ? <Select value={values[key] ?? ""} onChange={(e) => { setValues({ ...values, [key]: e.target.value }); setReview(null); }}>
          <option value="">—</option>{(field.enum ?? ["true", "false"]).map((v) => <option key={String(v)} value={String(v)}>{String(v)}</option>)}
        </Select> : <TextField type={field.type === "string" ? "text" : "number"} value={values[key] ?? ""} onChange={(e) => { setValues({ ...values, [key]: e.target.value }); setReview(null); }} />}
      </label>) : <label>{t.params}<TextArea value={json} onChange={(e) => { setJson(e.target.value); setReview(null); }} /></label>)}
      {review ? <><pre>{JSON.stringify({ tool: review.tool, arguments: review.args }, null, 2)}</pre>
        <Button onClick={() => { onRun(review); setReview(null); }}>{t.confirm}</Button></>
        : tool && !["create_event", "create_page"].includes(tool) && <Button disabled={busy} onClick={() => void submit()}>{allowed ? t.run : t.review}</Button>}
      {error && <p role="alert">{error}</p>}
      <Button onClick={onSettings}>{t.settings}</Button>
    </div>
  </Popover>;
}
