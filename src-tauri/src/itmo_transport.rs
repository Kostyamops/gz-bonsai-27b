use crate::tool_providers::{
    itmo::{self, ItmoAction, ItmoCard, ItmoConfig},
    ToolSpec,
};
use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use std::{path::PathBuf, process::Stdio, time::Duration};
use tauri::{AppHandle, Manager};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, ChildStdout, Command},
};

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|p| p.join("itmo-profile.json"))
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn itmo_profile(app: AppHandle) -> Result<Option<ItmoConfig>, String> {
    match std::fs::read(config_path(&app)?) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map(Some)
            .map_err(|_| "ITMO_PROFILE_INVALID".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("ITMO_PROFILE_INVALID".into()),
    }
}

#[tauri::command]
pub fn itmo_suggest_command() -> ItmoConfig {
    let paths = std::env::var_os("PATH")
        .map(|v| std::env::split_paths(&v).collect::<Vec<_>>())
        .unwrap_or_default();
    for dir in paths {
        let path = dir.join("itmo-mcp");
        if path.is_file() {
            return ItmoConfig {
                command: path.to_string_lossy().into_owned(),
                installed_command: true,
            };
        }
    }
    ItmoConfig {
        command: itmo::PRESET_COMMAND.into(),
        installed_command: false,
    }
}

#[tauri::command]
pub fn itmo_save_profile(
    app: AppHandle,
    config: ItmoConfig,
    confirmed: bool,
) -> Result<(), String> {
    if !confirmed
        || config.command.trim().is_empty()
        || config.command.contains('\0')
        || config.command.len() > 4096
    {
        return Err("ITMO_CONFIRM_REQUIRED".into());
    }
    let path = config_path(&app)?;
    std::fs::create_dir_all(path.parent().ok_or("ITMO_PROFILE_INVALID")?)
        .map_err(|_| "ITMO_PROFILE_INVALID")?;
    let tmp = path.with_extension("tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec(&config).map_err(|_| "ITMO_PROFILE_INVALID")?,
    )
    .map_err(|_| "ITMO_PROFILE_INVALID")?;
    std::fs::rename(tmp, path).map_err(|_| "ITMO_PROFILE_INVALID".into())
}

#[tauri::command]
pub fn itmo_remove_profile(app: AppHandle) -> Result<(), String> {
    match std::fs::remove_file(config_path(&app)?) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("ITMO_PROFILE_INVALID".into()),
    }
}

struct Session {
    _child: Child,
    #[cfg(unix)]
    process_group: Option<u32>,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    next: u64,
}
#[cfg(unix)]
impl Drop for Session {
    fn drop(&mut self) {
        if let Some(id) = self.process_group {
            if let Ok(id) = i32::try_from(id) {
                // The child starts its own group, including any npx descendants.
                unsafe {
                    libc::kill(-id, libc::SIGKILL);
                }
            }
        }
    }
}
impl Session {
    async fn send(&mut self, value: Value) -> Result<(), String> {
        let mut bytes = serde_json::to_vec(&value).map_err(|_| "ITMO_PROTOCOL")?;
        bytes.push(b'\n');
        self.input
            .write_all(&bytes)
            .await
            .map_err(|_| "ITMO_PROTOCOL")?;
        self.input.flush().await.map_err(|_| "ITMO_PROTOCOL".into())
    }
    async fn request(&mut self, method: &str, params: Value) -> Result<Value, String> {
        self.next += 1;
        let id = self.next;
        self.send(json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}))
            .await?;
        loop {
            let mut line = Vec::new();
            let count = (&mut self.output)
                .take(4 * 1024 * 1024)
                .read_until(b'\n', &mut line)
                .await
                .map_err(|_| "ITMO_PROTOCOL")?;
            if count == 0 || !line.ends_with(b"\n") {
                return Err("ITMO_PROTOCOL".into());
            }
            let message: Value = serde_json::from_slice(&line).map_err(|_| "ITMO_PROTOCOL")?;
            if message["id"].as_u64() != Some(id) {
                continue;
            }
            if message.get("error").is_some() {
                return Err("ITMO_PROTOCOL".into());
            }
            return message.get("result").cloned().ok_or("ITMO_PROTOCOL".into());
        }
    }
    async fn open(config: &ItmoConfig) -> Result<Self, String> {
        let mut command = Command::new(&config.command);
        if !config.installed_command {
            command.args(itmo::PRESET_ARGS);
        }
        command
            .env("ITMO_MCP_ENABLE_WRITES", "false")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        #[cfg(unix)]
        {
            use std::os::unix::process::CommandExt;
            command.as_std_mut().process_group(0);
        }
        let mut child = command.spawn().map_err(|_| "ITMO_COMMAND")?;
        #[cfg(unix)]
        let process_group = child.id();
        let input = child.stdin.take().ok_or("ITMO_PROTOCOL")?;
        let output = BufReader::new(child.stdout.take().ok_or("ITMO_PROTOCOL")?);
        let mut session = Self {
            _child: child,
            #[cfg(unix)]
            process_group,
            input,
            output,
            next: 0,
        };
        session.request("initialize", json!({"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"Bonsai Local","version":"0.6.6"}})).await?;
        session
            .send(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))
            .await?;
        Ok(session)
    }
    async fn tools(&mut self) -> Result<Vec<ToolSpec>, String> {
        let mut tools = Vec::new();
        let mut cursor: Option<String> = None;
        for _ in 0..10 {
            let params = cursor
                .as_ref()
                .map(|c| json!({"cursor":c}))
                .unwrap_or_else(|| json!({}));
            let result = self.request("tools/list", params).await?;
            let page: Vec<ToolSpec> =
                serde_json::from_value(result["tools"].clone()).map_err(|_| "ITMO_PROTOCOL")?;
            tools.extend(page);
            cursor = result["nextCursor"].as_str().map(str::to_owned);
            if cursor.is_none() {
                return Ok(tools);
            }
        }
        Err("ITMO_PROTOCOL".into())
    }
}

#[tauri::command]
pub async fn itmo_check(app: AppHandle) -> Result<Vec<String>, String> {
    let config = itmo_profile(app)?.ok_or("ITMO_PROFILE_MISSING")?;
    tokio::time::timeout(Duration::from_secs(90), async {
        let mut session = Session::open(&config).await?;
        let tools = session.tools().await?;
        Ok(["itmo_get_schedule", "bars_get_scores", "itmo_get_grades"]
            .into_iter()
            .filter(|name| tools.iter().any(|tool| tool.name == *name))
            .map(str::to_owned)
            .collect())
    })
    .await
    .map_err(|_| "ITMO_TIMEOUT".to_string())?
}

#[tauri::command]
pub async fn itmo_read(app: AppHandle, action: ItmoAction) -> Result<ItmoCard, String> {
    let config = itmo_profile(app)?.ok_or("ITMO_PROFILE_MISSING")?;
    tokio::time::timeout(Duration::from_secs(90), async {
        let mut session = Session::open(&config).await?;
        let tools = session.tools().await?;
        let (name, args) = itmo::plan(
            action,
            DateTime::<Utc>::from(std::time::SystemTime::now()),
            &tools,
        )
        .map_err(|_| "ITMO_TOOL_UNAVAILABLE".to_string())?;
        let result = session
            .request("tools/call", json!({"name":name,"arguments":args}))
            .await?;
        itmo::card(action, &result)
    })
    .await
    .map_err(|_| "ITMO_TIMEOUT".to_string())?
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    #[tokio::test]
    async fn talks_to_a_local_stdio_fixture() {
        let path =
            std::env::temp_dir().join(format!("bonsai-itmo-{}", crate::new_instance_id().unwrap()));
        std::fs::write(&path, r#"#!/bin/sh
while IFS= read -r line; do
  case "$line" in
    *'"method":"initialize"'*) printf '%s\n' '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2024-11-05"}}' ;;
    *'"method":"tools/list"'*) printf '%s\n' '{"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"itmo_get_schedule","inputSchema":{"type":"object","properties":{"date_from":{"type":"string"},"date_to":{"type":"string"}}}}]}}' ;;
    *'"method":"tools/call"'*) printf '%s\n' '{"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"No data."}]}}' ;;
  esac
done
"#).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        let config = ItmoConfig {
            command: path.to_string_lossy().into_owned(),
            installed_command: true,
        };
        let mut session = Session::open(&config).await.unwrap();
        let tools = session.tools().await.unwrap();
        let (name, args) = itmo::plan(
            ItmoAction::Today,
            DateTime::<Utc>::from(std::time::SystemTime::now()),
            &tools,
        )
        .unwrap();
        let result = session
            .request("tools/call", json!({"name":name,"arguments":args}))
            .await
            .unwrap();
        assert!(itmo::card(ItmoAction::Today, &result)
            .unwrap()
            .items
            .is_empty());
        drop(session);
        std::fs::remove_file(path).unwrap();
    }
}
