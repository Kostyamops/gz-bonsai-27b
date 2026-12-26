import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { Locale } from "./i18n";
import "./integrations.css";

interface Profile { id: string; name: string; command: string; args: string[]; envNames: string[]; enabled: boolean; readTools: string[] }
interface Preview { name: string; command: string; args: string[]; envNames: string[] }
export interface Tool { name: string; inputSchema: Record<string, unknown> }
const known = new Set(["itmo_get_schedule", "bars_get_scores", "itmo_get_grades", "list_calendars", "list_events", "search", "retrieve_page", "query_database"]);
const copy = {
  ru: { title: "Интеграции", hint: "Подключайте только доверенные MCP-серверы. Команда получает доступ к файлам пользователя.",
    name: "Название", command: "Исполняемый файл", args: "Аргументы JSON", choose: "Выбрать файл", manual: "Подключить команду",
    import: "Импорт mcpServers JSON", preview: "Проверить конфигурацию", confirm: "Подтверждаю запуск кода. npx может скачать пакет.",
    save: "Сохранить подключение", refresh: "Обновить инструменты", enabled: "Включено", remove: "Удалить профиль",
    tools: "Инструменты", allow: "Разрешить известные чтения", error: "Не удалось выполнить операцию. Проверьте конфигурацию и доступ к Keychain.",
    ready: "Готово", env: "Переменные окружения", search: "Поиск инструментов", deleteConfirm: "Удалить профиль и его секреты?" },
  en: { title: "Integrations", hint: "Connect trusted MCP servers only. Commands can access your user files.",
    name: "Name", command: "Executable", args: "Arguments JSON", choose: "Choose file", manual: "Connect command",
    import: "Import mcpServers JSON", preview: "Review configuration", confirm: "I approve running this code. npx may download a package.",
    save: "Save connection", refresh: "Refresh tools", enabled: "Enabled", remove: "Remove profile",
    tools: "Tools", allow: "Allow known reads", error: "Operation failed. Check the configuration and Keychain access.",
    ready: "Ready", env: "Environment variables", search: "Search tools", deleteConfirm: "Remove profile and its secrets?" },
} as const;

export function Integrations({ locale, available }: { locale: Locale; available: boolean }) {
  const t = copy[locale];
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [mode, setMode] = useState<"manual" | "import">("manual");
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("[]");
  const [raw, setRaw] = useState("");
  const [reviewRaw, setReviewRaw] = useState("");
  const [preview, setPreview] = useState<Preview[] | null>(null);
  const [consent, setConsent] = useState(false);
  const [tools, setTools] = useState<Record<string, Tool[]>>({});
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (available) void invoke<Profile[]>("mcp_profiles").then(setProfiles).catch(() => setMessage(t.error));
  }, [available, t.error]);
  async function review() {
    setMessage(""); setPreview(null); setConsent(false);
    try {
      let input = raw;
      if (mode === "manual") {
        const parsed: unknown = JSON.parse(args);
        if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === "string")) throw new Error();
        input = JSON.stringify({ mcpServers: { [name.trim()]: { command: command.trim(), args: parsed } } });
      }
      const result = await invoke<Preview[]>("mcp_preview_import", { raw: input });
      setReviewRaw(input); setPreview(result);
    } catch { setMessage(t.error); }
  }
  async function save() {
    if (!consent || !preview || busy) return;
    setBusy(true);
    try {
      setProfiles(await invoke<Profile[]>("mcp_import", { raw: reviewRaw, confirmed: true }));
      setRaw(""); setReviewRaw(""); setPreview(null); setConsent(false); setMessage(t.ready);
    } catch { setMessage(t.error); } finally { setBusy(false); }
  }
  async function update(profile: Profile, enabled: boolean, readTools: string[]) {
    setBusy(true);
    try {
      setProfiles(await invoke<Profile[]>("mcp_update", { id: profile.id, enabled, readTools }));
      if (!enabled) setTools((old) => { const next = { ...old }; delete next[profile.id]; return next; });
    } catch { setMessage(t.error); } finally { setBusy(false); }
  }
  async function refresh(id: string) {
    setBusy(true); setMessage("");
    try { setTools((old) => ({ ...old, [id]: [] })); const list = await invoke<Tool[]>("mcp_tools", { id });
      setTools((old) => ({ ...old, [id]: list })); setMessage(t.ready);
    } catch { setMessage(t.error); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm(t.deleteConfirm)) return;
    setBusy(true);
    try { setProfiles(await invoke<Profile[]>("mcp_remove", { id })); }
    catch { setMessage(t.error); } finally { setBusy(false); }
  }
  if (!available) return null;
  return <section className="content-page narrow integrations">
    <h1>{t.title}</h1><p>{t.hint}</p>
    <div className="integration-form">
      <select value={mode} onChange={(e) => { setMode(e.target.value as typeof mode); setPreview(null); setConsent(false); }}>
        <option value="manual">{t.manual}</option><option value="import">{t.import}</option>
      </select>
      {mode === "manual" ? <>
        <label>{t.name}<input value={name} onChange={(e) => { setName(e.target.value); setPreview(null); }} /></label>
        <label>{t.command}<input value={command} onChange={(e) => { setCommand(e.target.value); setPreview(null); }} /></label>
        <button onClick={() => void open({ multiple: false }).then((path) => { if (typeof path === "string") { setCommand(path); setPreview(null); } })}>{t.choose}</button>
        <label>{t.args}<input value={args} onChange={(e) => { setArgs(e.target.value); setPreview(null); }} /></label>
      </> : <label>{t.import}<textarea value={raw} onChange={(e) => { setRaw(e.target.value); setPreview(null); }} /></label>}
      <button disabled={busy} onClick={() => void review()}>{t.preview}</button>
      {preview && <div>{preview.map((p) => <article key={p.name}><strong>{p.name}</strong>
        <pre>{JSON.stringify([p.command, ...p.args])}</pre><small>{t.env}: {p.envNames.join(", ") || "—"}</small></article>)}
        <label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t.confirm}</label>
        <button disabled={!consent || busy} onClick={() => void save()}>{t.save}</button>
      </div>}
    </div>
    {message && <p role="status">{message}</p>}
    {profiles.map((p) => <article className="integration-profile" key={p.id}>
      <strong>{p.name}</strong>
      <label><input type="checkbox" checked={p.enabled} disabled={busy} onChange={(e) => void update(p, e.target.checked, p.readTools)} />{t.enabled}</label>
      <button disabled={busy || !p.enabled} onClick={() => void refresh(p.id)}>{t.refresh}</button>
      <button disabled={busy} onClick={() => void remove(p.id)}>{t.remove}</button>
      {tools[p.id] && <><input type="search" aria-label={t.search} placeholder={t.search} value={search} onChange={(e) => setSearch(e.target.value)} />
        {tools[p.id].filter((tool) => tool.name.toLowerCase().includes(search.toLowerCase())).map((tool) => <label key={tool.name}>
          <input type="checkbox" checked={p.readTools.includes(tool.name)} disabled={busy || !known.has(tool.name)}
            onChange={(e) => void update(p, true, e.target.checked ? [...p.readTools, tool.name] : p.readTools.filter((n) => n !== tool.name))} />
          {tool.name} {known.has(tool.name) && <small>{t.allow}</small>}
        </label>)}</>}
    </article>)}
  </section>;
}
