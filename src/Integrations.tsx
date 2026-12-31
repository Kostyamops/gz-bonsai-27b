import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { Locale } from "./i18n";
import { ProviderSettings } from "./ProviderSettings";
import "./integrations.css";

interface Profile { id: string; name: string; command: string; args: string[]; envNames: string[]; enabled: boolean; readTools: string[]; writeTools?: string[]; url?: string | null }
interface Preview { name: string; command: string; args: string[]; envNames: string[] }
export interface Tool { name: string; inputSchema: Record<string, unknown> }
const known = new Set(["itmo_get_schedule", "bars_get_scores", "itmo_get_grades", "list_calendars", "list_events", "search", "retrieve_page", "query_database"]);
const copy = {
  ru: { services: "Сервисы", profiles: "Профили MCP", connect: "Подключить MCP", title: "Интеграции", desktop: "Откройте Bonsai на Mac, чтобы подключить сервисы и настроить их разрешения.", hint: "Подключайте только доверенные MCP-серверы. Команда получает доступ к файлам пользователя.",
    name: "Название", command: "Исполняемый файл", args: "Аргументы JSON", choose: "Выбрать файл", manual: "Подключить команду",
    import: "Импорт mcpServers JSON", preview: "Проверить конфигурацию", confirm: "Подтверждаю запуск кода. npx может скачать пакет.",
    save: "Сохранить подключение", refresh: "Обновить инструменты", enabled: "Включено", remove: "Удалить профиль",
    tools: "Инструменты", allow: "Разрешить известные чтения", error: "Не удалось выполнить операцию. Проверьте конфигурацию и доступ к Keychain.",
    remote: "Подключить URL", url: "Адрес MCP", clientId: "Client ID (если требуется)", loopback: "Разрешить HTTP на loopback для разработки", login: "Войти в браузере", logout: "Удалить авторизацию", cancel: "Отменить вход",
    write: "Разрешить создание", ready: "Готово", env: "Переменные окружения", search: "Поиск инструментов", deleteConfirm: "Удалить профиль и его секреты?" },
  en: { services: "Services", profiles: "MCP profiles", connect: "Connect MCP", title: "Integrations", desktop: "Open Bonsai on your Mac to connect services and manage their permissions.", hint: "Connect trusted MCP servers only. Commands can access your user files.",
    name: "Name", command: "Executable", args: "Arguments JSON", choose: "Choose file", manual: "Connect command",
    import: "Import mcpServers JSON", preview: "Review configuration", confirm: "I approve running this code. npx may download a package.",
    save: "Save connection", refresh: "Refresh tools", enabled: "Enabled", remove: "Remove profile",
    tools: "Tools", allow: "Allow known reads", error: "Operation failed. Check the configuration and Keychain access.",
    remote: "Connect URL", url: "MCP URL", clientId: "Client ID (if required)", loopback: "Allow loopback HTTP for development", login: "Sign in with browser", logout: "Remove authorization", cancel: "Cancel sign-in",
    write: "Allow creation", ready: "Ready", env: "Environment variables", search: "Search tools", deleteConfirm: "Remove profile and its secrets?" },
} as const;

export function Integrations({ locale, available }: { locale: Locale; available: boolean }) {
  const t = copy[locale];
  const form = useRef<HTMLDivElement>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [mode, setMode] = useState<"manual" | "import" | "remote">("manual");
  const [url, setUrl] = useState("");
  const [clientId, setClientId] = useState("");
  const [loopback, setLoopback] = useState(false);
  const [loginId, setLoginId] = useState<string | null>(null);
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
  async function saveRemote() {
    if (!consent || busy) return;
    setBusy(true);
    try {
      setProfiles(await invoke<Profile[]>("mcp_add_http", { name, url, clientId: clientId || null, allowLoopback: loopback, confirmed: true }));
      setConsent(false); setUrl(""); setClientId(""); setMessage(t.ready);
    } catch { setMessage(t.error); } finally { setBusy(false); }
  }
  async function login(id: string) {
    setLoginId(id); setMessage("");
    try { await invoke("mcp_login", { id }); setMessage(t.ready); }
    catch { setMessage(t.error); } finally { setLoginId(null); }
  }
  async function logout(id: string) {
    try { await invoke("mcp_logout", { id }); setMessage(t.ready); }
    catch { setMessage(t.error); }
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
  async function writePermission(id: string, tool: string, allowed: boolean) {
    setBusy(true);
    try { setProfiles(await invoke<Profile[]>("mcp_write_permission", { id, tool, allowed })); }
    catch { setMessage(t.error); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm(t.deleteConfirm)) return;
    setBusy(true);
    try { setProfiles(await invoke<Profile[]>("mcp_remove", { id })); }
    catch { setMessage(t.error); } finally { setBusy(false); }
  }
  function focusConnection() {
    form.current?.querySelector("select")?.focus({ preventScroll: true });
    form.current?.scrollIntoView?.({ block: "start" });
  }

  return <section className="content-page narrow integrations">
    <header className="page-heading">
      <div><h1>{t.title}</h1><p>{available ? t.hint : t.desktop}</p></div>
      {available && <button className="primary" onClick={focusConnection}>{t.connect}</button>}
    </header>
    {available && <>
      <h2>{t.services}</h2>
      <ProviderSettings locale={locale} profiles={profiles} onConnect={(address) => {
        setMode("remote"); setUrl(address); setName(address.includes("notion") ? "Notion" : "Google Calendar");
        setConsent(false); setPreview(null); focusConnection();
      }} />
      <h2>{t.profiles}</h2>
      <div ref={form} className="integration-form">
        <select aria-label={t.title} value={mode} onChange={(e) => { setMode(e.target.value as typeof mode); setPreview(null); setConsent(false); }}>
          <option value="manual">{t.manual}</option><option value="import">{t.import}</option><option value="remote">{t.remote}</option>
        </select>
        {mode === "remote" ? <>
          <label>{t.name}<input value={name} onChange={(e) => { setName(e.target.value); setConsent(false); }} /></label>
          <label>{t.url}<input type="url" value={url} onChange={(e) => { setUrl(e.target.value); setConsent(false); }} /></label>
          <label>{t.clientId}<input value={clientId} onChange={(e) => { setClientId(e.target.value); setConsent(false); }} /></label>
          <label><input type="checkbox" checked={loopback} onChange={(e) => { setLoopback(e.target.checked); setConsent(false); }} />{t.loopback}</label>
          <label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t.confirm}</label>
          <button disabled={!consent || busy || !name.trim() || !url.trim()} onClick={() => void saveRemote()}>{t.save}</button>
        </> : mode === "manual" ? <>
          <label>{t.name}<input value={name} onChange={(e) => { setName(e.target.value); setPreview(null); }} /></label>
          <label>{t.command}<input value={command} onChange={(e) => { setCommand(e.target.value); setPreview(null); }} /></label>
          <button onClick={() => void open({ multiple: false }).then((path) => { if (typeof path === "string") { setCommand(path); setPreview(null); } })}>{t.choose}</button>
          <label>{t.args}<input value={args} onChange={(e) => { setArgs(e.target.value); setPreview(null); }} /></label>
        </> : <label>{t.import}<textarea value={raw} onChange={(e) => { setRaw(e.target.value); setPreview(null); }} /></label>}
        {mode !== "remote" && <button disabled={busy} onClick={() => void review()}>{t.preview}</button>}
        {preview && <div>{preview.map((p) => <article key={p.name}><strong>{p.name}</strong>
          <pre>{JSON.stringify([p.command, ...p.args])}</pre><small>{t.env}: {p.envNames.join(", ") || "—"}</small></article>)}
          <label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t.confirm}</label>
          <button disabled={!consent || busy} onClick={() => void save()}>{t.save}</button>
        </div>}
      </div>
      {message && <p role="status">{message}</p>}
      {profiles.map((p) => <article className="integration-profile" key={p.id}>
        <strong>{p.name}</strong>
        {p.url && <><small>{p.url}</small>
          {loginId === p.id ? <button onClick={() => void invoke("mcp_cancel_login", { id: p.id })}>{t.cancel}</button>
            : <button disabled={!p.enabled || Boolean(loginId)} onClick={() => void login(p.id)}>{t.login}</button>}
          <button onClick={() => void logout(p.id)}>{t.logout}</button>
        </>}
        <label><input className="profile-switch" type="checkbox" checked={p.enabled} disabled={busy} onChange={(e) => void update(p, e.target.checked, p.readTools)} />{t.enabled}</label>
        <button disabled={busy || !p.enabled} onClick={() => void refresh(p.id)}>{t.refresh}</button>
        <button className="danger" disabled={busy} onClick={() => void remove(p.id)}>{t.remove}</button>
        {tools[p.id] && <><input type="search" aria-label={t.search} placeholder={t.search} value={search} onChange={(e) => setSearch(e.target.value)} />
          {tools[p.id].filter((tool) => tool.name.toLowerCase().includes(search.toLowerCase())).map((tool) => <label key={tool.name}>
            <input type="checkbox" checked={p.readTools.includes(tool.name)} disabled={busy || !known.has(tool.name)}
              onChange={(e) => void update(p, true, e.target.checked ? [...p.readTools, tool.name] : p.readTools.filter((n) => n !== tool.name))} />
            {tool.name} {known.has(tool.name) && <small>{t.allow}</small>}
          </label>)}
          {tools[p.id].filter((tool) => ["create_event", "create_page"].includes(tool.name)).map((tool) => <label key={"write" + tool.name}>
            <input type="checkbox" disabled={busy} checked={p.writeTools?.includes(tool.name) ?? false}
              onChange={(e) => void writePermission(p.id, tool.name, e.target.checked)} />{t.write} · {tool.name}
          </label>)}</>}
      </article>)}
    </>}
  </section>;
}
