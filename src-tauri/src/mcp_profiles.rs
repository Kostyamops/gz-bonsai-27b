use crate::{
    mcp_client::{with_stdio, ServerProfile},
    mcp_http,
};
use keyring::{Entry, Error as KeyringError};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Mutex};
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
pub async fn execute(
    app: &AppHandle,
    id: &str,
    call: Option<(&str, Value)>,
) -> Result<Value, String> {
    let (profile, secrets) = {
        let _guard = FILE_LOCK.lock().map_err(|_| "MCP_STORAGE")?;
        let profile = read(app)?
            .into_iter()
            .find(|p| p.id == id)
            .ok_or("MCP_PROFILE")?;
        if !profile.enabled {
            return Err("MCP_DISABLED".into());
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
    execute(&app, &id, None).await
}
#[cfg(test)]
mod tests {
    use super::*;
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
