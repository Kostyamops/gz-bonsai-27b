mod glass;
mod mcp_bindings;
pub mod mcp_client;
mod mcp_http;
mod mcp_profiles;
mod mcp_writes;
#[path = "mcp/confirmation.rs"]
#[allow(dead_code)]
mod write_confirmation;
use futures_util::StreamExt;
mod diagnostics;
mod external;
mod installer;
mod itmo_transport;
mod rag;
mod search;
#[allow(dead_code)]
#[path = "mcp/providers/mod.rs"]
mod tool_providers;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    collections::{HashMap, HashSet, VecDeque},
    io::Write,
    net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener},
    path::{Path, PathBuf},
    process::{Child as StdChild, Command as StdCommand, Stdio},
    sync::{Arc, Mutex as StdMutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::{Child, Command},
    sync::{watch, Mutex},
};

const HOST: &str = "127.0.0.1";
const HEALTH_ATTEMPTS: usize = 180;

#[derive(Default)]
struct ManagedServer {
    child: Option<Child>,
    watchdog: Option<StdChild>,
    instance_id: Option<String>,
    status: ServerStatus,
}

pub(crate) struct AppState {
    server: Mutex<ManagedServer>,
    client: reqwest::Client,
    chat_requests: Mutex<ChatRequests>,
}

#[derive(Default)]
struct ChatRequests {
    active: HashMap<String, watch::Sender<bool>>,
    pending_cancel: HashSet<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TokenizeRequest {
    port: u16,
    text: String,
}

#[derive(Debug, Deserialize)]
struct PromptTokenRequest {
    port: u16,
    messages: Vec<ChatMessage>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct ServerStatus {
    phase: ServerPhase,
    port: u16,
    detail: Option<String>,
    model_name: Option<String>,
    context_size: Option<u32>,
    model_context_limit: Option<u32>,
    memory_bytes: Option<u64>,
    backend: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "lowercase")]
enum ServerPhase {
    #[default]
    Stopped,
    Starting,
    Ready,
    Stopping,
    Error,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StartConfig {
    runtime_path: String,
    model_path: String,
    projector_path: Option<String>,
    port: u16,
    context_size: u32,
    #[serde(default)]
    external_profile_id: Option<String>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ChatMessage {
    role: String,
    content: serde_json::Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChatRequest {
    request_id: String,
    port: u16,
    messages: Vec<ChatMessage>,
    #[serde(default)]
    web_search: bool,
    #[serde(default)]
    allowed_repetitions: Option<u16>,
    #[serde(default)]
    max_tokens: Option<u32>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TokenEvent {
    request_id: String,
    content: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ChatMetrics {
    prompt_tokens: u64,
    completion_tokens: u64,
    total_tokens: u64,
    elapsed_ms: u64,
    tokens_per_second: f64,
    prompt_tokens_per_second: Option<f64>,
}

#[derive(Debug, Default, PartialEq)]
struct SseChunk {
    content: Option<String>,
    prompt_tokens: Option<u64>,
    completion_tokens: Option<u64>,
    total_tokens: Option<u64>,
    tokens_per_second: Option<f64>,
    prompt_tokens_per_second: Option<f64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SystemInfo {
    app_version: String,
    architecture: String,
    macos_version: String,
    chip: String,
    memory_bytes: u64,
    free_disk_bytes: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AttachmentRequest {
    path: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AttachmentPayload {
    name: String,
    mime: String,
    size: u64,
    kind: String,
    content: String,
}

fn command_text(program: &str, args: &[&str]) -> Option<String> {
    let output = StdCommand::new(program).args(args).output().ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

fn process_memory_bytes(pid: u32) -> Option<u64> {
    let pid = pid.to_string();
    command_text("/bin/ps", &["-o", "rss=", "-p", &pid])
        .and_then(|value| value.trim().parse::<u64>().ok())
        .map(|kilobytes| kilobytes.saturating_mul(1024))
}

#[tauri::command]
fn system_info() -> SystemInfo {
    let memory_bytes = command_text("/usr/sbin/sysctl", &["-n", "hw.memsize"])
        .and_then(|value| value.parse().ok())
        .unwrap_or_default();
    let free_disk_bytes = command_text("/bin/df", &["-Pk", "/"])
        .and_then(|output| output.lines().last().map(ToOwned::to_owned))
        .and_then(|line| line.split_whitespace().nth(3)?.parse::<u64>().ok())
        .unwrap_or_default()
        .saturating_mul(1024);
    SystemInfo {
        app_version: env!("CARGO_PKG_VERSION").into(),
        architecture: std::env::consts::ARCH.into(),
        macos_version: command_text("/usr/bin/sw_vers", &["-productVersion"])
            .unwrap_or_else(|| "unknown".into()),
        chip: command_text("/usr/sbin/sysctl", &["-n", "machdep.cpu.brand_string"])
            .unwrap_or_else(|| "unknown".into()),
        memory_bytes,
        free_disk_bytes,
    }
}

#[tauri::command]
async fn read_attachment(request: AttachmentRequest) -> Result<AttachmentPayload, String> {
    let path = validate_file(&request.path, "attachment")?;
    let metadata = tokio::fs::metadata(&path)
        .await
        .map_err(|error| format!("Could not inspect attachment: {error}"))?;
    let size = metadata.len();
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let name = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("attachment")
        .to_owned();
    let image_mime = match extension.as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        _ => None,
    };
    if let Some(mime) = image_mime {
        if size > 12 * 1024 * 1024 {
            return Err("Images are limited to 12 MB".into());
        }
        let bytes = tokio::fs::read(&path)
            .await
            .map_err(|error| format!("Could not read image: {error}"))?;
        return Ok(AttachmentPayload {
            name,
            mime: mime.into(),
            size,
            kind: "image".into(),
            content: format!("data:{mime};base64,{}", BASE64.encode(bytes)),
        });
    }
    let mime =
        match extension.as_str() {
            "txt" => "text/plain",
            "md" | "markdown" => "text/markdown",
            "csv" => "text/csv",
            "json" => "application/json",
            "rs" | "swift" | "js" | "jsx" | "ts" | "tsx" | "py" | "sh" | "toml" | "yaml"
            | "yml" | "xml" | "html" | "css" => "text/plain",
            _ => return Err(
                "Supported attachments: PNG, JPEG, WebP, TXT, Markdown, CSV, JSON and source code"
                    .into(),
            ),
        };
    if size > 2 * 1024 * 1024 {
        return Err("Text attachments are limited to 2 MB".into());
    }
    let content = tokio::fs::read_to_string(&path)
        .await
        .map_err(|error| format!("Attachment must contain valid UTF-8 text: {error}"))?;
    Ok(AttachmentPayload {
        name,
        mime: mime.into(),
        size,
        kind: "text".into(),
        content,
    })
}

fn validate_file(path: &str, label: &str) -> Result<PathBuf, String> {
    if path.trim().is_empty() {
        return Err(format!("{label}: path is empty"));
    }
    let canonical = Path::new(path)
        .canonicalize()
        .map_err(|error| format!("{label}: {error}"))?;
    if !canonical.is_file() {
        return Err(format!("{label}: not a file"));
    }
    Ok(canonical)
}

fn validate_config(config: &StartConfig) -> Result<(PathBuf, PathBuf, Option<PathBuf>), String> {
    if config.port < 1024 {
        return Err("Port must be between 1024 and 65535".into());
    }
    if !(1024..=262_144).contains(&config.context_size) {
        return Err("Context must be between 1024 and 262144 tokens".into());
    }
    let runtime = validate_file(&config.runtime_path, "llama-server")?;
    let model = validate_file(&config.model_path, "model")?;
    if model.extension().and_then(|value| value.to_str()) != Some("gguf") {
        return Err("The model must be a .gguf file".into());
    }
    let projector = config
        .projector_path
        .as_deref()
        .filter(|path| !path.trim().is_empty())
        .map(|path| validate_file(path, "vision projector"))
        .transpose()?;
    Ok((runtime, model, projector))
}

fn server_args(
    config: &StartConfig,
    model: &Path,
    projector: Option<&Path>,
    instance_id: &str,
) -> Vec<String> {
    let mut args = vec![
        "--host".into(),
        HOST.into(),
        "--port".into(),
        config.port.to_string(),
        "--alias".into(),
        instance_id.into(),
        "-m".into(),
        model.display().to_string(),
        "-c".into(),
        config.context_size.to_string(),
        "--parallel".into(),
        "1".into(),
        "-ngl".into(),
        "99".into(),
    ];
    if let Some(projector) = projector {
        args.push("--mmproj".into());
        args.push(projector.display().to_string());
    }
    args
}

fn new_instance_id() -> Result<String, String> {
    let mut bytes = [0u8; 16];
    getrandom::getrandom(&mut bytes)
        .map_err(|error| format!("Could not identify server instance: {error}"))?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn matches_instance(models: &serde_json::Value, instance_id: &str) -> bool {
    models["data"].as_array().is_some_and(|items| {
        items
            .iter()
            .any(|item| item["id"].as_str() == Some(instance_id))
    })
}

fn verified_slot_size(slots: &serde_json::Value, requested: u32) -> Result<u32, String> {
    let slots = slots.as_array().ok_or("Invalid slots response")?;
    if slots.len() != 1 {
        return Err("The runtime must expose exactly one context slot".into());
    }
    let actual = slots[0]["n_ctx"]
        .as_u64()
        .and_then(|value| u32::try_from(value).ok())
        .ok_or("The runtime did not report the slot context size")?;
    if actual < requested {
        return Err(format!(
            "Runtime slot has {actual} tokens, fewer than the requested {requested}"
        ));
    }
    Ok(actual)
}

fn bind_probe(address: SocketAddr) -> Result<TcpListener, String> {
    TcpListener::bind(address).map_err(|error| {
        if error.kind() == std::io::ErrorKind::AddrInUse {
            format!("PORT_IN_USE:{}", address.port())
        } else {
            format!("Could not bind port {}: {error}", address.port())
        }
    })
}

fn emit_status(app: &AppHandle, status: &ServerStatus) {
    let _ = app.emit("server-status", status);
}

fn pipe_logs<R>(
    app: AppHandle,
    reader: R,
    prefix: &'static str,
    recent: Option<Arc<StdMutex<VecDeque<String>>>>,
) where
    R: tokio::io::AsyncRead + Unpin + Send + 'static,
{
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(reader).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let line = diagnostics::redact(&line);
            if let Some(recent) = &recent {
                if let Ok(mut lines) = recent.lock() {
                    if lines.len() == 4 {
                        lines.pop_front();
                    }
                    lines.push_back(line.chars().take(300).collect());
                }
            }
            diagnostics::push(
                &app,
                "runtime",
                "debug",
                "server_output",
                Some(format!("[{prefix}] {line}")),
            );
            let _ = app.emit("server-log", format!("[{prefix}] {line}"));
        }
    });
}

fn spawn_server_watchdog(server_pid: u32) -> Result<Option<StdChild>, String> {
    #[cfg(target_os = "macos")]
    {
        // The pipe closes even on SIGKILL. A separate process then stops the
        // server, which cannot observe the Tauri Exit event in that case.
        let child = StdCommand::new("/bin/sh")
            .arg("-c")
            .arg("IFS= read -r status || /bin/kill -TERM \"$1\" 2>/dev/null")
            .arg("bonsai-server-watchdog")
            .arg(server_pid.to_string())
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| format!("Could not start server watchdog: {error}"))?;
        Ok(Some(child))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = server_pid;
        Ok(None)
    }
}

fn disarm_server_watchdog(managed: &mut ManagedServer) {
    if let Some(mut watchdog) = managed.watchdog.take() {
        if let Some(mut stdin) = watchdog.stdin.take() {
            let _ = stdin.write_all(b"done\n");
        }
        let _ = watchdog.wait();
    }
}

#[tauri::command]
async fn start_server(
    app: AppHandle,
    state: State<'_, AppState>,
    config: StartConfig,
) -> Result<ServerStatus, String> {
    if let Some(id) = config.external_profile_id.as_deref() {
        external::validate_start(
            &app,
            id,
            &config.runtime_path,
            &config.model_path,
            config.projector_path.as_deref(),
        )?;
    }
    let (runtime, model, projector) = validate_config(&config)?;
    let mut managed = state.server.lock().await;
    if let Some(child) = managed.child.as_mut() {
        if child
            .try_wait()
            .map_err(|error| error.to_string())?
            .is_none()
        {
            return Err("A server process is already running".into());
        }
        managed.child = None;
        disarm_server_watchdog(&mut managed);
    }
    let address = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), config.port);
    // Release the probe before spawning. The per-launch alias below also
    // verifies ownership after startup, covering a bind race.
    let probe = bind_probe(address)?;
    let instance_id = new_instance_id()?;
    drop(probe);

    managed.status = ServerStatus {
        phase: ServerPhase::Starting,
        port: config.port,
        detail: Some("Loading model and waiting for health check".into()),
        model_name: model
            .file_name()
            .and_then(|value| value.to_str())
            .map(ToOwned::to_owned),
        context_size: Some(config.context_size),
        model_context_limit: None,
        memory_bytes: None,
        backend: Some("llama.cpp · Metal · optimized for Apple Silicon".into()),
    };
    emit_status(&app, &managed.status);
    diagnostics::push(
        &app,
        "runtime",
        "info",
        "server_starting",
        Some(format!(
            "runtime={} model={} port={} context={}",
            runtime
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("unknown"),
            model
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("unknown"),
            config.port,
            config.context_size
        )),
    );

    let args = server_args(&config, &model, projector.as_deref(), &instance_id);
    let _ = app.emit(
        "server-log",
        format!(
            "Starting {} on {HOST}:{}",
            runtime
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("llama-server"),
            config.port
        ),
    );
    let mut command = Command::new(&runtime);
    command
        .args(&args)
        .current_dir(runtime.parent().unwrap_or_else(|| Path::new("/")))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not start llama-server: {error}"))?;
    let watchdog = match child.id().map(spawn_server_watchdog) {
        Some(Ok(watchdog)) => watchdog,
        Some(Err(error)) => {
            let _ = child.kill().await;
            let _ = child.wait().await;
            return Err(error);
        }
        None => {
            let _ = child.kill().await;
            let _ = child.wait().await;
            return Err("Could not determine llama-server process id".into());
        }
    };
    let recent_errors = Arc::new(StdMutex::new(VecDeque::new()));
    if let Some(stdout) = child.stdout.take() {
        pipe_logs(app.clone(), stdout, "server", None);
    }
    if let Some(stderr) = child.stderr.take() {
        pipe_logs(app.clone(), stderr, "server", Some(recent_errors.clone()));
    }
    managed.child = Some(child);
    managed.watchdog = watchdog;
    managed.instance_id = Some(instance_id.clone());
    drop(managed);

    let health_url = format!("http://{HOST}:{}/health", config.port);
    for _ in 0..HEALTH_ATTEMPTS {
        tokio::time::sleep(Duration::from_secs(1)).await;
        {
            let mut managed = state.server.lock().await;
            if managed.instance_id.as_deref() != Some(&instance_id) {
                return Err("Server stopped during startup".into());
            }
            if let Some(child) = managed.child.as_mut() {
                if let Some(exit) = child.try_wait().map_err(|error| error.to_string())? {
                    managed.child = None;
                    disarm_server_watchdog(&mut managed);
                    managed.status = ServerStatus {
                        phase: ServerPhase::Error,
                        port: config.port,
                        detail: Some(format!(
                            "llama-server exited before becoming ready: {exit}{}",
                            recent_errors
                                .lock()
                                .map(|lines| {
                                    if lines.is_empty() {
                                        String::new()
                                    } else {
                                        format!(
                                            " · {}",
                                            lines.iter().cloned().collect::<Vec<_>>().join(" | ")
                                        )
                                    }
                                })
                                .unwrap_or_default()
                        )),
                        model_name: model
                            .file_name()
                            .and_then(|value| value.to_str())
                            .map(ToOwned::to_owned),
                        context_size: Some(config.context_size),
                        model_context_limit: None,
                        memory_bytes: None,
                        backend: Some("llama.cpp · Metal · optimized for Apple Silicon".into()),
                    };
                    emit_status(&app, &managed.status);
                    return Err(managed.status.detail.clone().unwrap_or_default());
                }
            }
        }
        let healthy = state
            .client
            .get(&health_url)
            .timeout(Duration::from_secs(2))
            .send()
            .await
            .is_ok_and(|response| response.status().is_success());
        let owned_models = if healthy {
            match state
                .client
                .get(format!("http://{HOST}:{}/v1/models", config.port))
                .timeout(Duration::from_secs(2))
                .send()
                .await
            {
                Ok(response) if response.status().is_success() => response
                    .json::<serde_json::Value>()
                    .await
                    .ok()
                    .filter(|models| matches_instance(models, &instance_id)),
                _ => None,
            }
        } else {
            None
        };
        if let Some(models) = owned_models {
            let model_context_limit = models["data"][0]["meta"]["n_ctx_train"]
                .as_u64()
                .and_then(|value| u32::try_from(value).ok())
                .filter(|value| *value >= 1024);
            let slot_result =
                if model_context_limit.is_some_and(|limit| config.context_size > limit) {
                    Err(format!(
                        "CONTEXT_LIMIT:{}",
                        model_context_limit.unwrap_or_default()
                    ))
                } else {
                    async {
                        let response = state
                            .client
                            .get(format!("http://{HOST}:{}/slots", config.port))
                            .timeout(Duration::from_secs(5))
                            .send()
                            .await
                            .map_err(|error| error.to_string())?
                            .error_for_status()
                            .map_err(|error| error.to_string())?
                            .json::<serde_json::Value>()
                            .await
                            .map_err(|error| error.to_string())?;
                        verified_slot_size(&response, config.context_size)
                    }
                    .await
                };
            let mut managed = state.server.lock().await;
            if managed.instance_id.as_deref() != Some(&instance_id)
                || !managed
                    .child
                    .as_mut()
                    .is_some_and(|child| matches!(child.try_wait(), Ok(None)))
            {
                return Err("Server stopped during startup".into());
            }
            let slot_context = match slot_result {
                Ok(size) => size,
                Err(error) => {
                    if let Some(mut child) = managed.child.take() {
                        let _ = child.kill().await;
                        let _ = child.wait().await;
                    }
                    disarm_server_watchdog(&mut managed);
                    managed.instance_id = None;
                    managed.status.phase = ServerPhase::Error;
                    managed.status.detail = Some(if error.starts_with("CONTEXT_LIMIT:") {
                        error
                    } else {
                        format!("Context verification failed: {error}")
                    });
                    emit_status(&app, &managed.status);
                    return Err(managed.status.detail.clone().unwrap_or_default());
                }
            };
            let memory_bytes = managed
                .child
                .as_ref()
                .and_then(|child| child.id())
                .and_then(process_memory_bytes);
            managed.status = ServerStatus {
                phase: ServerPhase::Ready,
                port: config.port,
                detail: Some(format!("OpenAI endpoint: http://{HOST}:{}/v1", config.port)),
                model_name: model
                    .file_name()
                    .and_then(|value| value.to_str())
                    .map(ToOwned::to_owned),
                context_size: Some(slot_context),
                model_context_limit,
                memory_bytes,
                backend: Some("llama.cpp · Metal · optimized for Apple Silicon".into()),
            };
            emit_status(&app, &managed.status);
            return Ok(managed.status.clone());
        }
    }

    let mut managed = state.server.lock().await;
    if managed.instance_id.as_deref() != Some(&instance_id) {
        return Err("Server stopped during startup".into());
    }
    if let Some(mut child) = managed.child.take() {
        let _ = child.kill().await;
        let _ = child.wait().await;
    }
    disarm_server_watchdog(&mut managed);
    managed.instance_id = None;
    managed.status = ServerStatus {
        phase: ServerPhase::Error,
        port: config.port,
        detail: Some("Health check timed out after 180 seconds".into()),
        model_name: model
            .file_name()
            .and_then(|value| value.to_str())
            .map(ToOwned::to_owned),
        context_size: Some(config.context_size),
        model_context_limit: None,
        memory_bytes: None,
        backend: Some("llama.cpp · Metal · optimized for Apple Silicon".into()),
    };
    emit_status(&app, &managed.status);
    Err(managed.status.detail.clone().unwrap_or_default())
}

#[tauri::command]
async fn stop_server(app: AppHandle, state: State<'_, AppState>) -> Result<ServerStatus, String> {
    let mut managed = state.server.lock().await;
    managed.status.phase = ServerPhase::Stopping;
    emit_status(&app, &managed.status);
    if let Some(mut child) = managed.child.take() {
        child
            .kill()
            .await
            .map_err(|error| format!("Could not stop llama-server: {error}"))?;
        let _ = child.wait().await;
    }
    disarm_server_watchdog(&mut managed);
    managed.instance_id = None;
    managed.status = ServerStatus {
        phase: ServerPhase::Stopped,
        port: managed.status.port,
        detail: None,
        model_name: None,
        context_size: None,
        model_context_limit: None,
        memory_bytes: None,
        backend: None,
    };
    emit_status(&app, &managed.status);
    Ok(managed.status.clone())
}

#[tauri::command]
async fn server_status(state: State<'_, AppState>) -> Result<ServerStatus, String> {
    let mut managed = state.server.lock().await;
    if let Some(child) = managed.child.as_mut() {
        if let Some(exit) = child.try_wait().map_err(|error| error.to_string())? {
            managed.child = None;
            disarm_server_watchdog(&mut managed);
            managed.instance_id = None;
            managed.status.phase = ServerPhase::Error;
            managed.status.detail = Some(format!("llama-server exited: {exit}"));
            managed.status.memory_bytes = None;
        } else if let Some(pid) = child.id() {
            managed.status.memory_bytes = process_memory_bytes(pid);
        }
    }
    Ok(managed.status.clone())
}

#[tauri::command]
async fn probe_server_reply(state: State<'_, AppState>) -> Result<(), String> {
    let (port, instance_id) = {
        let mut managed = state.server.lock().await;
        if !matches!(managed.status.phase, ServerPhase::Ready)
            || !managed
                .child
                .as_mut()
                .is_some_and(|child| matches!(child.try_wait(), Ok(None)))
        {
            return Err("The local model is not ready".into());
        }
        (
            managed.status.port,
            managed
                .instance_id
                .clone()
                .ok_or("The local model is not ready")?,
        )
    };
    let response = state
        .client
        .post(format!("http://{HOST}:{port}/v1/chat/completions"))
        .timeout(Duration::from_secs(30))
        .json(&json!({
            "model": instance_id,
            "messages": [{"role": "user", "content": "Reply with OK."}],
            "max_tokens": 16,
            "temperature": 0,
            "chat_template_kwargs": {"enable_thinking": false}
        }))
        .send()
        .await
        .map_err(|error| format!("Test request failed: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Test request failed: {error}"))?
        .json::<serde_json::Value>()
        .await
        .map_err(|error| error.to_string())?;
    if response["choices"][0]["message"]["content"]
        .as_str()
        .is_some_and(|text| !text.trim().is_empty())
    {
        Ok(())
    } else {
        Err("The model returned an empty test reply".into())
    }
}

fn parse_sse_line(line: &[u8]) -> Result<Option<SseChunk>, String> {
    let line = std::str::from_utf8(line)
        .map_err(|error| error.to_string())?
        .trim();
    let Some(data) = line.strip_prefix("data:") else {
        return Ok(None);
    };
    let data = data.trim();
    if data == "[DONE]" {
        return Ok(None);
    }
    let value: serde_json::Value = serde_json::from_str(data)
        .map_err(|error| format!("Invalid streaming response: {error}"))?;
    let content = value["choices"][0]["delta"]["content"]
        .as_str()
        .map(ToOwned::to_owned);
    let usage = value.get("usage");
    let timings = value.get("timings");
    Ok(Some(SseChunk {
        content,
        prompt_tokens: usage
            .and_then(|item| item.get("prompt_tokens"))
            .and_then(serde_json::Value::as_u64)
            .or_else(|| {
                timings.map(|item| {
                    let prompt = item
                        .get("prompt_n")
                        .and_then(serde_json::Value::as_u64)
                        .unwrap_or_default();
                    let cached = item
                        .get("cache_n")
                        .and_then(serde_json::Value::as_u64)
                        .unwrap_or_default();
                    prompt.saturating_add(cached)
                })
            }),
        completion_tokens: usage
            .and_then(|item| item.get("completion_tokens"))
            .and_then(serde_json::Value::as_u64)
            .or_else(|| {
                timings
                    .and_then(|item| item.get("predicted_n"))
                    .and_then(serde_json::Value::as_u64)
            }),
        total_tokens: usage
            .and_then(|item| item.get("total_tokens"))
            .and_then(serde_json::Value::as_u64),
        tokens_per_second: timings
            .and_then(|item| item.get("predicted_per_second"))
            .and_then(serde_json::Value::as_f64),
        prompt_tokens_per_second: timings
            .and_then(|item| item.get("prompt_per_second"))
            .and_then(serde_json::Value::as_f64),
    }))
}

#[tauri::command]
async fn count_text_tokens(
    state: State<'_, AppState>,
    request: TokenizeRequest,
) -> Result<usize, String> {
    let managed = state.server.lock().await;
    if !matches!(managed.status.phase, ServerPhase::Ready) || managed.status.port != request.port {
        return Err("The local model is not ready".into());
    }
    drop(managed);
    let response = state
        .client
        .post(format!("http://{HOST}:{}/tokenize", request.port))
        .timeout(Duration::from_secs(15))
        .json(&json!({ "content": request.text }))
        .send()
        .await
        .map_err(|error| format!("Token count failed: {error}"))?;
    if !response.status().is_success() {
        return Err(format!("Token count returned {}", response.status()));
    }
    let value: serde_json::Value = response.json().await.map_err(|error| error.to_string())?;
    value["tokens"]
        .as_array()
        .map(Vec::len)
        .ok_or_else(|| "Token count response is invalid".into())
}

#[tauri::command]
async fn count_prompt_tokens(
    state: State<'_, AppState>,
    request: PromptTokenRequest,
) -> Result<usize, String> {
    let managed = state.server.lock().await;
    if !matches!(managed.status.phase, ServerPhase::Ready) || managed.status.port != request.port {
        return Err("The local model is not ready".into());
    }
    drop(managed);
    let base = format!("http://{HOST}:{}", request.port);
    let response: serde_json::Value = state
        .client
        .post(format!("{base}/apply-template"))
        .timeout(Duration::from_secs(15))
        .json(&json!({ "messages": request.messages }))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;
    let prompt = response["prompt"]
        .as_str()
        .ok_or("Invalid template response")?;
    let response: serde_json::Value = state
        .client
        .post(format!("{base}/tokenize"))
        .timeout(Duration::from_secs(15))
        .json(&json!({ "content": prompt, "add_special": true, "parse_special": true }))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;
    response["tokens"]
        .as_array()
        .map(Vec::len)
        .ok_or_else(|| "Invalid token response".into())
}

#[tauri::command]
async fn cancel_chat(state: State<'_, AppState>, request_id: String) -> Result<(), String> {
    let mut requests = state.chat_requests.lock().await;
    if let Some(sender) = requests.active.get(&request_id) {
        sender.send(true).map_err(|error| error.to_string())
    } else {
        // The UI can send Stop just before stream_chat registers the request.
        if requests.pending_cancel.len() >= 256 {
            requests.pending_cancel.clear();
        }
        requests.pending_cancel.insert(request_id);
        Ok(())
    }
}

#[tauri::command]
async fn stream_chat(
    app: AppHandle,
    state: State<'_, AppState>,
    request: ChatRequest,
) -> Result<Option<ChatMetrics>, String> {
    if request
        .max_tokens
        .is_some_and(|tokens| tokens == 0 || tokens > 262144)
    {
        return Err("Invalid response token limit".into());
    }
    let (bonsai2, instance_id) = {
        let managed = state.server.lock().await;
        if !matches!(managed.status.phase, ServerPhase::Ready)
            || managed.status.port != request.port
        {
            return Err("The local model is not ready".into());
        }
        let bonsai2 = managed
            .status
            .model_name
            .as_deref()
            .is_some_and(|name| name.starts_with("Ternary-Bonsai-2-"));
        let instance_id = managed
            .instance_id
            .clone()
            .ok_or("The local model is not ready")?;
        (bonsai2, instance_id)
    };
    let mut requests = state.chat_requests.lock().await;
    let was_cancelled = requests.pending_cancel.remove(&request.request_id);
    let (cancel_sender, cancel_receiver) = watch::channel(was_cancelled);
    requests
        .active
        .insert(request.request_id.clone(), cancel_sender);
    drop(requests);
    let request_id = request.request_id.clone();
    let result =
        stream_chat_inner(app, &state, request, cancel_receiver, bonsai2, &instance_id).await;
    state.chat_requests.lock().await.active.remove(&request_id);
    result
}

fn has_repeated_tail(text: &str, allowed_repetitions: Option<u16>) -> bool {
    let copies = usize::from(allowed_repetitions.unwrap_or(4))
        .saturating_add(1)
        .max(5);
    const MIN_SPAN: usize = 48;
    const MAX_SPAN: usize = 256;
    let mut recent = text
        .chars()
        .rev()
        .take(MAX_SPAN * copies)
        .collect::<Vec<_>>();
    recent.reverse();
    for span in MIN_SPAN..=MAX_SPAN.min(recent.len() / copies) {
        let end = recent.len();
        let pattern = &recent[end - span..end];
        if (1..copies).all(|copy| recent[end - (copy + 1) * span..end - copy * span] == *pattern) {
            return true;
        }
    }
    false
}

fn chat_completion_payload(request: &ChatRequest, bonsai2: bool) -> serde_json::Value {
    let mut payload = json!({
        "model": "bonsai",
        "messages": request.messages,
        "stream": true,
        "stream_options": { "include_usage": true },
        "timings_per_token": true,
        "temperature": if bonsai2 { if request.web_search { 0.7 } else { 1.0 } } else { 0.5 },
        "top_p": if bonsai2 { if request.web_search { 0.8 } else { 0.95 } } else { 0.85 },
        "top_k": 20,
        "thinking_budget_tokens": if request.web_search { 0 } else { request.max_tokens.map_or(512, |tokens| 512.min(tokens / 2)) }
    });
    if let Some(tokens) = request.max_tokens {
        payload["max_tokens"] = json!(tokens);
    }
    if bonsai2 {
        payload["min_p"] = json!(if request.web_search { 0.0 } else { 0.05 });
        payload["presence_penalty"] = json!(if request.web_search { 1.5 } else { 0.0 });
    }
    if request.web_search {
        payload["chat_template_kwargs"] = json!({ "enable_thinking": false });
    }
    payload
}

async fn stream_chat_inner(
    app: AppHandle,
    state: &AppState,
    request: ChatRequest,
    mut cancelled: watch::Receiver<bool>,
    bonsai2: bool,
    instance_id: &str,
) -> Result<Option<ChatMetrics>, String> {
    if *cancelled.borrow() {
        return Err("CHAT_CANCELLED".into());
    }
    let started_at = Instant::now();
    let mut payload = chat_completion_payload(&request, bonsai2);
    payload["model"] = json!(instance_id);
    let response_future = state
        .client
        .post(format!(
            "http://{HOST}:{}/v1/chat/completions",
            request.port
        ))
        .json(&payload)
        .send();
    let response = tokio::select! {
        response = response_future => response.map_err(|error| format!("Chat request failed: {error}"))?,
        _ = cancelled.changed() => return Err("CHAT_CANCELLED".into()),
    };
    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("llama-server returned {status}: {body}"));
    }

    let mut stream = response.bytes_stream();
    let mut buffer = Vec::<u8>::new();
    let mut prompt_tokens = None;
    let mut completion_tokens = None;
    let mut total_tokens = None;
    let mut tokens_per_second = None;
    let mut prompt_tokens_per_second = None;
    let mut generated = String::new();
    loop {
        let chunk = tokio::select! {
            chunk = stream.next() => chunk,
            _ = cancelled.changed() => return Err("CHAT_CANCELLED".into()),
        };
        let Some(chunk) = chunk else {
            break;
        };
        buffer.extend_from_slice(&chunk.map_err(|error| format!("Stream interrupted: {error}"))?);
        while let Some(position) = buffer.iter().position(|byte| *byte == b'\n') {
            let line: Vec<u8> = buffer.drain(..=position).collect();
            if let Some(parsed) = parse_sse_line(&line)? {
                if let Some(content) = parsed.content {
                    generated.push_str(&content);
                    app.emit(
                        "chat-token",
                        TokenEvent {
                            request_id: request.request_id.clone(),
                            content,
                        },
                    )
                    .map_err(|error| error.to_string())?;
                    if has_repeated_tail(&generated, request.allowed_repetitions) {
                        return Err("CHAT_REPETITION".into());
                    }
                }
                prompt_tokens = parsed.prompt_tokens.or(prompt_tokens);
                completion_tokens = parsed.completion_tokens.or(completion_tokens);
                total_tokens = parsed.total_tokens.or(total_tokens);
                tokens_per_second = parsed.tokens_per_second.or(tokens_per_second);
                prompt_tokens_per_second =
                    parsed.prompt_tokens_per_second.or(prompt_tokens_per_second);
            }
        }
    }
    if !buffer.is_empty() {
        if let Some(parsed) = parse_sse_line(&buffer)? {
            if let Some(content) = parsed.content {
                generated.push_str(&content);
                app.emit(
                    "chat-token",
                    TokenEvent {
                        request_id: request.request_id.clone(),
                        content,
                    },
                )
                .map_err(|error| error.to_string())?;
                if has_repeated_tail(&generated, request.allowed_repetitions) {
                    return Err("CHAT_REPETITION".into());
                }
            }
            prompt_tokens = parsed.prompt_tokens.or(prompt_tokens);
            completion_tokens = parsed.completion_tokens.or(completion_tokens);
            total_tokens = parsed.total_tokens.or(total_tokens);
            tokens_per_second = parsed.tokens_per_second.or(tokens_per_second);
            prompt_tokens_per_second = parsed.prompt_tokens_per_second.or(prompt_tokens_per_second);
        }
    }
    let prompt_tokens = prompt_tokens.unwrap_or_default();
    let completion_tokens = completion_tokens.unwrap_or_default();
    if prompt_tokens == 0 && completion_tokens == 0 {
        return Ok(None);
    }
    let elapsed_ms = started_at.elapsed().as_millis().min(u128::from(u64::MAX)) as u64;
    let tokens_per_second = tokens_per_second.unwrap_or({
        if elapsed_ms == 0 {
            0.0
        } else {
            completion_tokens as f64 / (elapsed_ms as f64 / 1000.0)
        }
    });
    Ok(Some(ChatMetrics {
        prompt_tokens,
        completion_tokens,
        total_tokens: total_tokens.unwrap_or(prompt_tokens.saturating_add(completion_tokens)),
        elapsed_ms,
        tokens_per_second,
        prompt_tokens_per_second,
    }))
}

pub fn run() {
    let http_client = reqwest::Client::builder()
        .user_agent(format!("Bonsai-Local/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("could not create HTTP client");
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(diagnostics::DiagnosticsState::default())
        .manage(external::ExternalState::default())
        .manage(AppState {
            server: Mutex::new(ManagedServer::default()),
            client: http_client.clone(),
            chat_requests: Mutex::new(ChatRequests::default()),
        })
        .manage(search::SearchState::new(http_client.clone()))
        .manage(installer::InstallerState::new(http_client))
        .invoke_handler(tauri::generate_handler![
            glass::sync_glass,
            system_info,
            start_server,
            stop_server,
            server_status,
            probe_server_reply,
            stream_chat,
            cancel_chat,
            count_text_tokens,
            count_prompt_tokens,
            external::inspect_external_folder,
            external::list_external_profiles,
            external::save_external_profile,
            external::remove_external_profile,
            external::external_engine_version,
            mcp_profiles::mcp_write_permission,
            mcp_writes::write_prepare,
            mcp_writes::write_cancel,
            mcp_writes::write_execute,
            mcp_bindings::notion_binding,
            mcp_bindings::notion_save,
            mcp_bindings::notion_search,
            mcp_bindings::notion_page,
            mcp_bindings::calendar_binding,
            mcp_bindings::calendar_list,
            mcp_bindings::calendar_save,
            mcp_bindings::calendar_read,
            mcp_http::mcp_cancel_login,
            mcp_profiles::mcp_add_http,
            mcp_profiles::mcp_login,
            mcp_profiles::mcp_logout,
            mcp_profiles::mcp_preview_import,
            mcp_profiles::mcp_import,
            mcp_profiles::mcp_profiles,
            mcp_profiles::mcp_update,
            mcp_profiles::mcp_remove,
            mcp_profiles::mcp_tools,
            mcp_profiles::mcp_prepare_call,
            mcp_profiles::mcp_call,
            mcp_profiles::mcp_read_card,
            mcp_profiles::mcp_cancel_call,
            mcp_profiles::itmo_card_read,
            itmo_transport::itmo_profile,
            itmo_transport::itmo_suggest_command,
            itmo_transport::itmo_save_profile,
            itmo_transport::itmo_remove_profile,
            itmo_transport::itmo_check,
            itmo_transport::itmo_read,
            read_attachment,
            search::web_search,
            search::search_provider_status,
            search::save_brave_api_key,
            search::delete_brave_api_key,
            diagnostics::record_diagnostic,
            diagnostics::diagnostic_snapshot,
            diagnostics::clear_diagnostics,
            rag::import_rag_document,
            rag::list_rag_documents,
            rag::remove_rag_document,
            rag::search_rag_documents,
            installer::managed_catalog,
            installer::install_runtime,
            installer::install_model,
            installer::install_projector,
            installer::pause_install,
            installer::cancel_install,
            installer::remove_model
        ])
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                terminate_server_on_exit(&window.state::<AppState>());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Bonsai Desktop")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                terminate_server_on_exit(&app.state::<AppState>());
            }
        });
}

fn terminate_server_on_exit(state: &AppState) {
    if let Ok(mut managed) = state.server.try_lock() {
        if let Some(child) = managed.child.as_mut() {
            let _ = child.start_kill();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_the_actual_single_slot_context() {
        assert_eq!(
            verified_slot_size(&json!([{"n_ctx": 4096}]), 4096),
            Ok(4096)
        );
        assert_eq!(
            verified_slot_size(&json!([{"n_ctx": 8192}]), 8000),
            Ok(8192)
        );
        assert!(verified_slot_size(&json!([{"n_ctx": 2048}]), 4096).is_err());
        assert!(verified_slot_size(&json!([{"n_ctx": 4096}, {"n_ctx": 4096}]), 4096).is_err());
        assert!(verified_slot_size(&json!({}), 4096).is_err());
    }

    #[test]
    fn occupied_port_is_reported_without_touching_the_listener() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let address = listener.local_addr().unwrap();
        assert_eq!(
            bind_probe(address).unwrap_err(),
            format!("PORT_IN_USE:{}", address.port())
        );
        assert!(listener.local_addr().is_ok());
    }

    #[test]
    fn only_our_launch_alias_is_accepted() {
        let id = new_instance_id().unwrap();
        assert_ne!(id, new_instance_id().unwrap());
        assert!(matches_instance(&json!({"data": [{"id": id}]}), &id));
        assert!(!matches_instance(&json!({"data": [{"id": "other"}]}), &id));
        assert!(!matches_instance(&json!({"data": []}), &id));
    }

    #[test]
    fn stops_long_identical_loops_without_flagging_numbered_items() {
        let repeated = "Сигнализация: назови первый и последний маркеры документа. ";
        assert!(has_repeated_tail(&repeated.repeat(6), None));
        assert!(!has_repeated_tail(&repeated.repeat(12), Some(12)));
        assert!(has_repeated_tail(&repeated.repeat(13), Some(12)));
        let numbered = (1..=20)
            .map(|number| format!("Item {number}: document retrieval keeps the source visible. "))
            .collect::<String>();
        assert!(!has_repeated_tail(&numbered, None));
    }

    #[test]
    fn server_arguments_always_bind_to_loopback() {
        let config = StartConfig {
            runtime_path: "/tmp/llama-server".into(),
            model_path: "/tmp/model.gguf".into(),
            projector_path: None,
            port: 8080,
            context_size: 8192,
            external_profile_id: None,
        };
        let args = server_args(&config, Path::new("/tmp/model.gguf"), None, "test-instance");
        assert!(args.windows(2).any(|pair| pair == ["--host", "127.0.0.1"]));
        assert!(!args.iter().any(|argument| argument == "0.0.0.0"));
    }

    #[test]
    fn server_arguments_include_optional_projector() {
        let config = StartConfig {
            runtime_path: "/tmp/llama-server".into(),
            model_path: "/tmp/model.gguf".into(),
            projector_path: Some("/tmp/mmproj.gguf".into()),
            port: 8080,
            context_size: 4096,
            external_profile_id: None,
        };
        let args = server_args(
            &config,
            Path::new("/tmp/model.gguf"),
            Some(Path::new("/tmp/mmproj.gguf")),
            "test-instance",
        );
        assert!(args
            .windows(2)
            .any(|pair| pair == ["--mmproj", "/tmp/mmproj.gguf"]));
    }

    #[test]
    fn parses_openai_stream_content() {
        let line = br#"data: {"choices":[{"delta":{"content":"hello"}}]}"#;
        let parsed = parse_sse_line(line).unwrap().unwrap();
        assert_eq!(parsed.content.as_deref(), Some("hello"));
        assert_eq!(parse_sse_line(b"data: [DONE]").unwrap(), None);
        assert_eq!(parse_sse_line(b": keep-alive").unwrap(), None);
    }

    #[test]
    fn parses_openai_stream_usage_and_timings() {
        let line = br#"data: {"choices":[],"usage":{"prompt_tokens":120,"completion_tokens":30,"total_tokens":150},"timings":{"prompt_per_second":48.5,"predicted_per_second":12.25}}"#;
        let parsed = parse_sse_line(line).unwrap().unwrap();
        assert!(parsed.content.is_none());
        assert_eq!(parsed.prompt_tokens, Some(120));
        assert_eq!(parsed.completion_tokens, Some(30));
        assert_eq!(parsed.total_tokens, Some(150));
        assert_eq!(parsed.tokens_per_second, Some(12.25));
        assert_eq!(parsed.prompt_tokens_per_second, Some(48.5));
    }

    #[test]
    fn web_search_disables_template_thinking() {
        let mut request = ChatRequest {
            request_id: "test".into(),
            port: 18080,
            messages: vec![ChatMessage {
                role: "user".into(),
                content: json!("latest news"),
            }],
            web_search: true,
            allowed_repetitions: None,
            max_tokens: None,
        };
        let web_payload = chat_completion_payload(&request, true);
        assert_eq!(web_payload["thinking_budget_tokens"], 0);
        assert_eq!(web_payload["temperature"], 0.7);
        assert_eq!(web_payload["top_p"], 0.8);
        assert_eq!(web_payload["min_p"], 0.0);
        assert_eq!(web_payload["presence_penalty"], 1.5);
        assert_eq!(
            web_payload["chat_template_kwargs"]["enable_thinking"],
            false
        );

        request.web_search = false;
        let chat_payload = chat_completion_payload(&request, true);
        assert_eq!(chat_payload["thinking_budget_tokens"], 512);
        assert_eq!(chat_payload["temperature"], 1.0);
        assert_eq!(chat_payload["top_p"], 0.95);
        assert_eq!(chat_payload["min_p"], 0.05);
        assert_eq!(chat_payload["presence_penalty"], 0.0);
        assert!(chat_payload.get("chat_template_kwargs").is_none());

        let other_model_payload = chat_completion_payload(&request, false);
        assert_eq!(other_model_payload["temperature"], 0.5);
        assert!(other_model_payload.get("min_p").is_none());
    }
}
