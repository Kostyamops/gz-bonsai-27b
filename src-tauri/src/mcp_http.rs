use crate::{
    mcp_client::{validate_arguments, ServerProfile},
    tool_providers::ToolSpec,
};
use keyring::{Entry, Error as KeyringError};
use rmcp::{
    model::CallToolRequestParams,
    transport::{
        auth::{
            AuthClient, AuthError, AuthorizationManager, AuthorizationRequest, CredentialStore,
            OAuthState, StoredCredentials,
        },
        streamable_http_client::StreamableHttpClientTransportConfig,
        StreamableHttpClientTransport,
    },
    ServiceExt,
};
use serde_json::Value;
use std::{
    collections::HashMap,
    net::IpAddr,
    sync::{Mutex, OnceLock},
    time::Duration,
};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::TcpListener,
    sync::watch,
};

const SERVICE: &str = "io.github.kostyamops.bonsai-local.mcp.oauth";
static LOGINS: OnceLock<Mutex<HashMap<String, watch::Sender<bool>>>> = OnceLock::new();
fn logins() -> &'static Mutex<HashMap<String, watch::Sender<bool>>> {
    LOGINS.get_or_init(Default::default)
}

#[derive(Clone)]
struct KeychainStore(String);
impl KeychainStore {
    fn entry(&self) -> Result<Entry, AuthError> {
        Entry::new(SERVICE, &self.0).map_err(|_| AuthError::CredentialStoreError("Keychain".into()))
    }
}
#[async_trait::async_trait]
impl CredentialStore for KeychainStore {
    async fn load(&self) -> Result<Option<StoredCredentials>, AuthError> {
        match self.entry()?.get_password() {
            Ok(raw) => serde_json::from_str(&raw)
                .map(Some)
                .map_err(|_| AuthError::CredentialStoreError("Invalid credentials".into())),
            Err(KeyringError::NoEntry) => Ok(None),
            Err(_) => Err(AuthError::CredentialStoreError("Keychain".into())),
        }
    }
    async fn save(&self, credentials: StoredCredentials) -> Result<(), AuthError> {
        let raw = serde_json::to_string(&credentials)
            .map_err(|_| AuthError::CredentialStoreError("Credentials".into()))?;
        self.entry()?
            .set_password(&raw)
            .map_err(|_| AuthError::CredentialStoreError("Keychain".into()))
    }
    async fn clear(&self) -> Result<(), AuthError> {
        clear_credentials(&self.0).map_err(|_| AuthError::CredentialStoreError("Keychain".into()))
    }
}
pub fn clear_credentials(id: &str) -> Result<(), String> {
    match Entry::new(SERVICE, id)
        .map_err(|_| "MCP_KEYCHAIN")?
        .delete_credential()
    {
        Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
        Err(_) => Err("MCP_KEYCHAIN".into()),
    }
}
pub fn validate_url(raw: &str, allow_loopback: bool) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(raw).map_err(|_| "MCP_URL")?;
    let host = url.host_str().ok_or("MCP_URL")?;
    let loopback = host == "127.0.0.1" || host == "[::1]" || host == "localhost";
    if !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || (url.scheme() != "https" && !(allow_loopback && loopback && url.scheme() == "http"))
        || (loopback && !allow_loopback)
    {
        return Err("MCP_URL".into());
    }
    Ok(url)
}
fn public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            !(v.is_private()
                || v.is_loopback()
                || v.is_link_local()
                || v.is_unspecified()
                || v.is_broadcast()
                || v.is_multicast()
                || v.octets()[0] == 0)
        }
        IpAddr::V6(v) => {
            !(v.is_loopback()
                || v.is_unspecified()
                || v.is_multicast()
                || (v.segments()[0] & 0xfe00) == 0xfc00
                || (v.segments()[0] & 0xffc0) == 0xfe80
                || v.to_ipv4_mapped().is_some())
        }
    }
}
async fn http_client(
    url: &reqwest::Url,
    allow_loopback: bool,
) -> Result<reqwest13::Client, String> {
    let _ = rustls::crypto::ring::default_provider().install_default();
    let host = url.host_str().ok_or("MCP_URL")?.trim_matches(['[', ']']);
    let port = url.port_or_known_default().ok_or("MCP_URL")?;
    let addresses: Vec<_> = tokio::net::lookup_host((host, port))
        .await
        .map_err(|_| "MCP_URL")?
        .collect();
    if addresses.is_empty()
        || addresses.iter().any(|a| {
            !public_ip(a.ip())
                && !(allow_loopback
                    && a.ip().is_loopback()
                    && matches!(host, "localhost" | "127.0.0.1" | "::1"))
        })
    {
        return Err("MCP_URL".into());
    }
    reqwest13::Client::builder()
        .redirect(reqwest13::redirect::Policy::none())
        .no_proxy()
        .resolve_to_addrs(host, &addresses)
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(|_| "MCP_CONNECT".into())
}

pub async fn with_http(
    profile: &ServerProfile,
    call: Option<(&str, Value)>,
) -> Result<Value, String> {
    if !profile.enabled {
        return Err("MCP_DISABLED".into());
    }
    let raw = profile.url.as_deref().ok_or("MCP_URL")?;
    let url = validate_url(raw, profile.allow_loopback)?;
    let http = http_client(&url, profile.allow_loopback).await?;
    let store = KeychainStore(profile.id.clone());
    let transport_config = StreamableHttpClientTransportConfig::with_uri(raw);
    let result = tokio::time::timeout(Duration::from_secs(30), async {
        let client = if store.load().await.map_err(|_| "MCP_KEYCHAIN")?.is_some() {
            let mut manager = if profile.allow_loopback {
                AuthorizationManager::new_allowing_private_addresses(raw).await
            } else {
                AuthorizationManager::new(raw).await
            }
            .map_err(|_| "MCP_AUTH")?;
            manager.set_credential_store(store);
            if !manager
                .initialize_from_store()
                .await
                .map_err(|_| "MCP_AUTH")?
            {
                return Err("MCP_AUTH".to_string());
            }
            let auth = AuthClient::new(http, manager);
            ().serve(StreamableHttpClientTransport::with_client(
                auth,
                transport_config,
            ))
            .await
            .map_err(|_| "MCP_AUTH")?
        } else {
            ().serve(StreamableHttpClientTransport::with_client(
                http,
                transport_config,
            ))
            .await
            .map_err(|e| {
                if e.auth_challenge().is_some() {
                    "MCP_AUTH"
                } else {
                    "MCP_CONNECT"
                }
            })?
        };
        let outcome = tokio::time::timeout(Duration::from_secs(15), async {
            let tools = client
                .list_all_tools_with_max_pages(10)
                .await
                .map_err(|_| "MCP_LIST")?
                .items;
            let specs: Vec<ToolSpec> = tools
                .into_iter()
                .map(|t| ToolSpec {
                    name: t.name.to_string(),
                    input_schema: Value::Object((*t.input_schema).clone()),
                })
                .collect();
            if let Some((name, args)) = call {
                if !profile.read_tools.iter().any(|n| n == name) {
                    return Err("MCP_DENIED".to_string());
                }
                let tool = specs.iter().find(|t| t.name == name).ok_or("MCP_DENIED")?;
                validate_arguments(tool, &args)?;
                let result = client
                    .call_tool(
                        CallToolRequestParams::new(name.to_owned())
                            .with_arguments(args.as_object().cloned().ok_or("MCP_ARGUMENTS")?),
                    )
                    .await
                    .map_err(|_| "MCP_CALL")?;
                serde_json::to_value(result).map_err(|_| "MCP_CALL".into())
            } else {
                serde_json::to_value(specs).map_err(|_| "MCP_LIST".into())
            }
        })
        .await
        .map_err(|_| "MCP_TIMEOUT".to_string());
        let _ = client.cancel().await;
        outcome?
    })
    .await
    .map_err(|_| "MCP_TIMEOUT".to_string())?;
    result
}

async fn authorize(app: AppHandle, profile: ServerProfile) -> Result<(), String> {
    if !profile.enabled {
        return Err("MCP_DISABLED".into());
    }
    let raw = profile.url.as_deref().ok_or("MCP_URL")?;
    let url = validate_url(raw, profile.allow_loopback)?;
    let _ = http_client(&url, profile.allow_loopback).await?;
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(|_| "MCP_AUTH")?;
    let redirect = format!(
        "http://127.0.0.1:{}/callback",
        listener.local_addr().map_err(|_| "MCP_AUTH")?.port()
    );
    let mut manager = if profile.allow_loopback {
        AuthorizationManager::new_allowing_private_addresses(raw).await
    } else {
        AuthorizationManager::new(raw).await
    }
    .map_err(|_| "MCP_AUTH")?;
    manager.set_credential_store(KeychainStore(profile.id));
    let mut state = OAuthState::Unauthorized(manager);
    let mut request = AuthorizationRequest::new(redirect).with_client_name("Bonsai Local");
    if let Some(id) = profile.client_id {
        request = request.with_preregistered_client(id);
    }
    state
        .start_authorization(request)
        .await
        .map_err(|_| "MCP_AUTH")?;
    let authorization = state
        .get_authorization_url()
        .await
        .map_err(|_| "MCP_AUTH")?;
    if !authorization.starts_with("https://")
        && !(profile.allow_loopback && authorization.starts_with("http://127.0.0.1:"))
    {
        return Err("MCP_AUTH".into());
    }
    app.opener()
        .open_url(authorization, None::<&str>)
        .map_err(|_| "MCP_AUTH")?;
    let (stream, _) = listener.accept().await.map_err(|_| "MCP_AUTH")?;
    let (read, mut write) = stream.into_split();
    let mut line = Vec::new();
    BufReader::new(read)
        .take(8192)
        .read_until(b'\n', &mut line)
        .await
        .map_err(|_| "MCP_AUTH")?;
    let line = std::str::from_utf8(&line).map_err(|_| "MCP_AUTH")?;
    let target = line
        .strip_prefix("GET ")
        .and_then(|s| s.split_whitespace().next())
        .ok_or("MCP_AUTH")?;
    if !target.starts_with("/callback?") {
        return Err("MCP_AUTH".into());
    }
    let callback =
        reqwest::Url::parse(&format!("http://127.0.0.1{target}")).map_err(|_| "MCP_AUTH")?;
    let pairs: HashMap<_, _> = callback.query_pairs().into_owned().collect();
    let code = pairs.get("code").ok_or("MCP_AUTH")?;
    let csrf = pairs.get("state").ok_or("MCP_AUTH")?;
    let result = state
        .handle_callback_with_issuer(code, csrf, pairs.get("iss").map(String::as_str))
        .await;
    let _ = write.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nYou can close this window.").await;
    result.map_err(|_| "MCP_AUTH".into())
}

pub async fn login(app: AppHandle, profile: ServerProfile) -> Result<(), String> {
    let id = profile.id.clone();
    let (tx, mut rx) = watch::channel(false);
    {
        let mut active = logins().lock().map_err(|_| "MCP_AUTH")?;
        if active.contains_key(&id) {
            return Err("MCP_AUTH_BUSY".into());
        }
        active.insert(id.clone(), tx);
    }
    let result = tokio::time::timeout(Duration::from_secs(180), async {
        tokio::select! {
            result = authorize(app, profile) => result,
            _ = rx.changed() => Err("MCP_AUTH_CANCELLED".into()),
        }
    })
    .await
    .map_err(|_| "MCP_TIMEOUT".to_string())
    .and_then(|r| r);
    if let Ok(mut active) = logins().lock() {
        active.remove(&id);
    }
    result
}
#[tauri::command]
pub fn mcp_cancel_login(id: String) {
    if let Ok(active) = logins().lock() {
        if let Some(tx) = active.get(&id) {
            let _ = tx.send(true);
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_insecure_and_credential_urls() {
        assert!(validate_url("https://example.com/mcp", false).is_ok());
        assert!(validate_url("http://127.0.0.1:3000/mcp", false).is_err());
        assert!(validate_url("http://127.0.0.1:3000/mcp", true).is_ok());
        assert!(validate_url("http://example.com/mcp", true).is_err());
        assert!(validate_url("https://user:pass@example.com/mcp", false).is_err());
        assert!(!public_ip("192.168.1.1".parse().unwrap()));
    }
}
