use crate::{
    mcp_client::{with_stdio, ServerProfile},
    mcp_http,
};
use keyring::{Entry, Error as KeyringError};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Mutex, OnceLock},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

static FILE_LOCK: Mutex<()> = Mutex::new(());
const SERVICE: &str = "io.github.kostyamops.bonsai-local.mcp";

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|_| "MCP_STORAGE")?
        .join("mcp-profiles.json"))
}
fn read(app: &AppHandle) -> Result<Vec<ServerProfile>, String> {
    match std::fs::read(path(app)?) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| "MCP_STORAGE".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(_) => Err("MCP_STORAGE".into()),
    }
}
fn write(app: &AppHandle, profiles: &[ServerProfile]) -> Result<(), String> {
    let path = path(app)?;
    std::fs::create_dir_all(path.parent().ok_or("MCP_STORAGE")?).map_err(|_| "MCP_STORAGE")?;
    let tmp = path.with_extension("tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec(profiles).map_err(|_| "MCP_STORAGE")?,
    )
    .map_err(|_| "MCP_STORAGE")?;
    std::fs::rename(tmp, path).map_err(|_| "MCP_STORAGE".into())
}
fn entry(id: &str) -> Result<Entry, String> {
    Entry::new(SERVICE, id).map_err(|_| "MCP_KEYCHAIN".into())
}
fn new_id() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::getrandom(&mut bytes).map_err(|_| "MCP_STORAGE")?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Imported {
    command: String,
    #[serde(default)]
    args: Vec<String>,
    #[serde(default)]
    env: std::collections::BTreeMap<String, String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct ImportFile {
    mcp_servers: std::collections::BTreeMap<String, Imported>,
}

fn parse_import(raw: &str) -> Result<ImportFile, String> {
    if raw.len() > 128 * 1024 {
        return Err("MCP_IMPORT".into());
    }
    let file: ImportFile = serde_json::from_str(raw).map_err(|_| "MCP_IMPORT")?;
    if file.mcp_servers.is_empty() || file.mcp_servers.len() > 20 {
        return Err("MCP_IMPORT".into());
    }
    for (name, server) in &file.mcp_servers {
        if name.trim().is_empty()
            || name.len() > 80
            || server.command.trim().is_empty()
            || server.command.contains('\0')
            || server.args.iter().any(|a| a.contains('\0'))
            || server
                .env
                .keys()
                .any(|k| k.is_empty() || !k.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_'))
        {
            return Err("MCP_IMPORT".into());
        }
    }
    Ok(file)
}
#[tauri::command]
pub fn mcp_preview_import(raw: String) -> Result<Value, String> {
    let file = parse_import(&raw)?;
    Ok(json!(file.mcp_servers.iter().map(|(name, s)| json!({
        "name": name, "command": s.command, "args": s.args, "envNames": s.env.keys().collect::<Vec<_>>()
    })).collect::<Vec<_>>()))
}
#[tauri::command]
pub fn mcp_import(
    app: AppHandle,
    raw: String,
    confirmed: bool,
) -> Result<Vec<ServerProfile>, String> {
    if !confirmed {
        return Err("MCP_CONFIRM".into());
    }
    let file = parse_import(&raw)?;
    let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    let mut profiles = read(&app)?;
    let mut added = Vec::new();
    for (name, server) in file.mcp_servers {
        let id = new_id()?;
        let env_names = server.env.keys().cloned().collect::<Vec<_>>();
        if !server.env.is_empty() {
            let secret = serde_json::to_string(&server.env).map_err(|_| "MCP_KEYCHAIN")?;
            entry(&id)?
                .set_password(&secret)
                .map_err(|_| "MCP_KEYCHAIN")?;
        }
        added.push(ServerProfile {
            id,
            name,
            command: server.command,
            url: None,
            client_id: None,
            allow_loopback: false,
            args: server.args,
            env_names,
            enabled: true,
            read_tools: vec![],
            write_tools: vec![],
        });
    }
    profiles.extend(added.clone());
    if let Err(error) = write(&app, &profiles) {
        for p in &added {
            if let Ok(e) = entry(&p.id) {
                let _ = e.delete_credential();
            }
        }
        return Err(error);
    }
    Ok(profiles)
}
#[tauri::command]
pub fn mcp_profiles(app: AppHandle) -> Result<Vec<ServerProfile>, String> {
    let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    read(&app)
}
#[tauri::command]
pub fn mcp_update(
    app: AppHandle,
    id: String,
    enabled: bool,
    read_tools: Vec<String>,
) -> Result<Vec<ServerProfile>, String> {
    let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    let mut profiles = read(&app)?;
    let p = profiles
        .iter_mut()
        .find(|p| p.id == id)
        .ok_or("MCP_PROFILE")?;
    if !enabled && p.url.is_some() {
        mcp_http::mcp_cancel_login(id.clone());
        mcp_http::clear_credentials(&id)?;
    }
    if !enabled {
        p.write_tools.clear();
    }
    p.enabled = enabled;
    p.read_tools = if enabled {
        read_tools
            .into_iter()
            .take(100)
            .filter(|n| known_read(n))
            .collect()
    } else {
        vec![]
    };
    write(&app, &profiles)?;
    Ok(profiles)
}
fn known_read(name: &str) -> bool {
    matches!(
        name,
        "itmo_get_schedule"
            | "bars_get_scores"
            | "itmo_get_grades"
            | "list_calendars"
            | "list_events"
            | "search"
            | "retrieve_page"
            | "query_database"
    )
}
#[tauri::command]
pub fn mcp_remove(app: AppHandle, id: String) -> Result<Vec<ServerProfile>, String> {
    let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    let mut profiles = read(&app)?;
    let p = profiles.iter().find(|p| p.id == id).ok_or("MCP_PROFILE")?;
    if p.url.is_some() {
        mcp_http::clear_credentials(&id)?;
    }
    if !p.env_names.is_empty() {
        match entry(&id)?.delete_credential() {
            Ok(()) | Err(KeyringError::NoEntry) => (),
            Err(_) => return Err("MCP_KEYCHAIN".into()),
        }
    }
    profiles.retain(|p| p.id != id);
    write(&app, &profiles)?;
    Ok(profiles)
}
pub(crate) async fn execute_internal(
    app: &AppHandle,
    id: &str,
    call: Option<(&str, Value)>,
    confirmed: bool,
) -> Result<Value, String> {
    let (profile, secrets) = {
        let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
        let mut profile = read(app)?
            .into_iter()
            .find(|p| p.id == id)
            .ok_or("MCP_PROFILE")?;
        if !profile.enabled {
            return Err("MCP_DISABLED".into());
        }
        if confirmed {
            if let Some((name, _)) = &call {
                profile.read_tools.push((*name).to_owned());
            }
        }
        let secrets: std::collections::BTreeMap<String, String> = if profile.env_names.is_empty() {
            Default::default()
        } else {
            let password = entry(id)?.get_password().map_err(|_| "MCP_KEYCHAIN")?;
            serde_json::from_str(&password).map_err(|_| "MCP_KEYCHAIN")?
        };
        (profile, secrets.into_iter().collect::<Vec<_>>())
    };
    if profile.url.is_some() {
        mcp_http::with_http(&profile, call).await
    } else {
        with_stdio(&profile, &secrets, call).await
    }
}
#[tauri::command]
pub fn mcp_add_http(
    app: AppHandle,
    name: String,
    url: String,
    client_id: Option<String>,
    allow_loopback: bool,
    confirmed: bool,
) -> Result<Vec<ServerProfile>, String> {
    if !confirmed || name.trim().is_empty() || name.len() > 80 {
        return Err("MCP_CONFIRM".into());
    }
    let url = mcp_http::validate_url(&url, allow_loopback)?.to_string();
    let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    let mut profiles = read(&app)?;
    profiles.push(ServerProfile {
        id: new_id()?,
        name,
        command: String::new(),
        args: vec![],
        env_names: vec![],
        enabled: true,
        read_tools: vec![],
        write_tools: vec![],
        url: Some(url),
        client_id: client_id.filter(|v| !v.trim().is_empty()),
        allow_loopback,
    });
    write(&app, &profiles)?;
    Ok(profiles)
}
fn profile_for(app: &AppHandle, id: &str) -> Result<ServerProfile, String> {
    let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    read(app)?
        .into_iter()
        .find(|p| p.id == id && p.url.is_some())
        .ok_or("MCP_PROFILE".into())
}
#[tauri::command]
pub async fn mcp_login(app: AppHandle, id: String) -> Result<(), String> {
    let profile = profile_for(&app, &id)?;
    mcp_http::login(app, profile).await
}
#[tauri::command]
pub fn mcp_logout(app: AppHandle, id: String) -> Result<(), String> {
    profile_for(&app, &id)?;
    mcp_http::clear_credentials(&id)
}
#[tauri::command]
pub async fn mcp_tools(app: AppHandle, id: String) -> Result<Value, String> {
    execute_internal(&app, &id, None, false).await
}
#[derive(Clone)]
struct PendingCall {
    profile: String,
    tool: String,
    args: Value,
    expires: Instant,
}
static CALLS: OnceLock<Mutex<HashMap<String, PendingCall>>> = OnceLock::new();
static RUNNING: OnceLock<Mutex<HashMap<String, tokio::sync::watch::Sender<bool>>>> =
    OnceLock::new();
fn calls() -> &'static Mutex<HashMap<String, PendingCall>> {
    CALLS.get_or_init(Default::default)
}
fn running() -> &'static Mutex<HashMap<String, tokio::sync::watch::Sender<bool>>> {
    RUNNING.get_or_init(Default::default)
}

pub fn current_profile(app: &AppHandle, id: &str) -> Result<ServerProfile, String> {
    let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    read(app)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or("MCP_PROFILE".into())
}
#[tauri::command]
pub async fn mcp_write_permission(
    app: AppHandle,
    id: String,
    tool: String,
    allowed: bool,
) -> Result<Vec<ServerProfile>, String> {
    if !matches!(tool.as_str(), "create_event" | "create_page") {
        return Err("MCP_DENIED".into());
    }
    if allowed {
        let list = execute_internal(&app, &id, None, false).await?;
        let specs: Vec<crate::tool_providers::ToolSpec> =
            serde_json::from_value(list).map_err(|_| "MCP_LIST")?;
        if !specs.iter().any(|s| s.name == tool) {
            return Err("MCP_DENIED".into());
        }
    }
    let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    let mut profiles = read(&app)?;
    let p = profiles
        .iter_mut()
        .find(|p| p.id == id && p.enabled)
        .ok_or("MCP_DENIED")?;
    p.write_tools.retain(|t| t != &tool);
    if allowed {
        p.write_tools.push(tool);
    }
    write(&app, &profiles)?;
    Ok(profiles)
}

#[tauri::command]
pub async fn mcp_prepare_call(
    app: AppHandle,
    id: String,
    tool: String,
    args: Value,
) -> Result<String, String> {
    if matches!(tool.as_str(), "create_event" | "create_page") {
        return Err("MCP_DENIED".into());
    }
    let list = execute_internal(&app, &id, None, false).await?;
    let tools: Vec<crate::tool_providers::ToolSpec> =
        serde_json::from_value(list).map_err(|_| "MCP_LIST")?;
    let spec = tools.iter().find(|t| t.name == tool).ok_or("MCP_DENIED")?;
    crate::mcp_client::validate_arguments(spec, &args)?;
    let token = new_id()?;
    let mut pending = calls().lock().map_err(|_| "MCP_DENIED")?;
    pending.retain(|_, p| p.expires > Instant::now());
    if pending.len() >= 100 {
        return Err("MCP_DENIED".into());
    }
    pending.insert(
        token.clone(),
        PendingCall {
            profile: id,
            tool,
            args,
            expires: Instant::now() + Duration::from_secs(120),
        },
    );
    Ok(token)
}

pub async fn cancelable<T, F>(request_id: String, future: F) -> Result<T, String>
where
    F: std::future::Future<Output = Result<T, String>>,
{
    let (tx, mut rx) = tokio::sync::watch::channel(false);
    {
        let mut active = running().lock().map_err(|_| "MCP_DENIED")?;
        if active.contains_key(&request_id) {
            return Err("MCP_DENIED".into());
        }
        active.insert(request_id.clone(), tx);
    }
    let result = tokio::select! {
        result = future => result,
        _ = rx.changed() => Err("MCP_CANCELLED".into()),
    };
    if let Ok(mut active) = running().lock() {
        active.remove(&request_id);
    }
    result
}

#[tauri::command]
pub async fn itmo_card_read(
    app: AppHandle,
    action: crate::tool_providers::itmo::ItmoAction,
    request_id: String,
) -> Result<crate::tool_providers::itmo::ItmoCard, String> {
    cancelable(request_id, crate::itmo_transport::itmo_read(app, action)).await
}

#[tauri::command]
pub fn mcp_cancel_call(request_id: String) {
    if let Ok(active) = running().lock() {
        if let Some(tx) = active.get(&request_id) {
            let _ = tx.send(true);
        }
    }
}

#[tauri::command]
pub async fn mcp_read_card(
    app: AppHandle,
    id: String,
    tool: String,
    args: Value,
    request_id: String,
) -> Result<crate::tool_providers::ToolCard, String> {
    let (tx, mut rx) = tokio::sync::watch::channel(false);
    {
        let mut active = running().lock().map_err(|_| "MCP_DENIED")?;
        if active.contains_key(&request_id) {
            return Err("MCP_DENIED".into());
        }
        active.insert(request_id.clone(), tx);
    }
    let result = tokio::select! {
        result = execute_internal(&app, &id, Some((&tool, args)), false) => result,
        _ = rx.changed() => Err("MCP_CANCELLED".into()),
    };
    if let Ok(mut active) = running().lock() {
        active.remove(&request_id);
    }
    let body = card_body(&result?)?;
    Ok(normalize_card(&request_id, &id, &tool, &body))
}

#[tauri::command]
pub async fn mcp_call(
    app: AppHandle,
    token: String,
    request_id: String,
) -> Result<crate::tool_providers::ToolCard, String> {
    let pending = calls()
        .lock()
        .map_err(|_| "MCP_DENIED")?
        .remove(&token)
        .ok_or("MCP_DENIED")?;
    if pending.expires <= Instant::now() {
        return Err("MCP_DENIED".into());
    }
    let (tx, mut rx) = tokio::sync::watch::channel(false);
    {
        let mut active = running().lock().map_err(|_| "MCP_DENIED")?;
        if active.contains_key(&request_id) {
            return Err("MCP_DENIED".into());
        }
        active.insert(request_id.clone(), tx);
    }
    let result = tokio::select! {
        result = execute_internal(&app, &pending.profile, Some((&pending.tool, pending.args.clone())), true) => result,
        _ = rx.changed() => Err("MCP_CANCELLED".into()),
    };
    if let Ok(mut active) = running().lock() {
        active.remove(&request_id);
    }
    let body = card_body(&result?)?;
    Ok(normalize_card(
        &request_id,
        &pending.profile,
        &pending.tool,
        &body,
    ))
}

fn card_body(result: &Value) -> Result<Value, String> {
    if result["isError"] == true {
        return Err("MCP_CALL".into());
    }
    if let Some(body) = result.get("structuredContent") {
        return Ok(body.clone());
    }
    if let Some(parts) = result["content"].as_array() {
        let texts: Vec<_> = parts
            .iter()
            .filter_map(|p| p["text"].as_str())
            .take(100)
            .collect();
        if texts.len() == 1 {
            if let Ok(value) = serde_json::from_str(texts[0]) {
                return Ok(value);
            }
        }
        return Ok(Value::Array(
            texts
                .into_iter()
                .map(|t| Value::String(t.chars().take(500).collect()))
                .collect(),
        ));
    }
    Err("MCP_RESPONSE".into())
}

fn normalize_card(
    id: &str,
    profile: &str,
    tool: &str,
    body: &Value,
) -> crate::tool_providers::ToolCard {
    use crate::tool_providers::{make_card, safe_url, text_value, CardItem};
    let entries: Vec<&Value> = body
        .as_array()
        .or_else(|| body["results"].as_array())
        .or_else(|| body["items"].as_array())
        .or_else(|| body["events"].as_array())
        .map(|a| a.iter().take(100).collect())
        .unwrap_or_else(|| if body.is_null() { vec![] } else { vec![body] });
    let items = entries
        .into_iter()
        .enumerate()
        .filter_map(|(i, item)| {
            let title = text_value(&item["title"])
                .or_else(|| text_value(&item["name"]))
                .or_else(|| text_value(&item["text"]))
                .or_else(|| item.as_str().map(|s| s.chars().take(500).collect()))?;
            Some(CardItem {
                id: i.to_string(),
                title,
                status: text_value(&item["status"]),
                date: text_value(&item["date"]).or_else(|| text_value(&item["start"])),
                location: text_value(&item["location"]),
                source_url: safe_url(item["url"].as_str()),
            })
        })
        .collect();
    make_card(
        id,
        profile,
        tool,
        tool,
        &chrono::DateTime::<chrono::Utc>::from(std::time::SystemTime::now()).to_rfc3339(),
        items,
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn cancellation_stops_a_pending_read() {
        let task = tokio::spawn(cancelable("test-cancel".into(), async {
            std::future::pending::<Result<(), String>>().await
        }));
        for _ in 0..100 {
            if running().lock().unwrap().contains_key("test-cancel") {
                break;
            }
            tokio::task::yield_now().await;
        }
        mcp_cancel_call("test-cancel".into());
        assert_eq!(task.await.unwrap(), Err("MCP_CANCELLED".into()));
        assert!(!running().lock().unwrap().contains_key("test-cancel"));
    }
    #[test]
    fn cards_bound_text_and_reject_unsafe_links() {
        let body = json!({"results": (0..120).map(|i| json!({"title": format!("Item {i}"), "url": "javascript:alert(1)"})).collect::<Vec<_>>()});
        let card = normalize_card("id", "profile", "search", &body);
        assert_eq!(card.items.len(), 100);
        assert!(card.items.iter().all(|i| i.source_url.is_none()));
        assert!(
            normalize_card("id", "profile", "search", &json!({"results": []}))
                .items
                .is_empty()
        );
        let text = card_body(&json!({"content":[{"type":"text","text":"<script>hello</script>"}]}))
            .unwrap();
        assert_eq!(
            normalize_card("id", "profile", "search", &text).items[0].title,
            "<script>hello</script>"
        );
        assert!(card_body(&json!({"isError":true})).is_err());
    }
    #[test]
    fn import_rejects_unsupported_fields_and_hides_values_in_preview_shape() {
        let raw = r#"{"mcpServers":{"test":{"command":"node","args":["server.js"],"env":{"TOKEN":"secret"}}}}"#;
        let preview = mcp_preview_import(raw.into()).unwrap().to_string();
        assert!(preview.contains("TOKEN"));
        assert!(!preview.contains("secret"));
        assert!(parse_import(
            r#"{"mcpServers":{"x":{"command":"x","url":"https://example.com"}}}"#
        )
        .is_err());
    }
}
