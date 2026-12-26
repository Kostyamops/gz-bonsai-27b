//! MCP connections are created only after the caller has checked user consent.
use crate::tool_providers::ToolSpec;
use rmcp::{model::CallToolRequestParams, transport::TokioChildProcess, ServiceExt};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{process::Stdio, time::Duration};
use tokio::process::Command;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerProfile {
    pub id: String,
    pub name: String,
    pub command: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub client_id: Option<String>,
    #[serde(default)]
    pub allow_loopback: bool,
    pub args: Vec<String>,
    #[serde(default)]
    pub env_names: Vec<String>,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub read_tools: Vec<String>,
    #[serde(default)]
    pub write_tools: Vec<String>,
}

pub fn validate_arguments(tool: &ToolSpec, arguments: &Value) -> Result<(), String> {
    if !arguments.is_object() || !tool.input_schema.is_object() {
        return Err("MCP_SCHEMA".into());
    }
    let validator = jsonschema::validator_for(&tool.input_schema).map_err(|_| "MCP_SCHEMA")?;
    if !validator.is_valid(arguments) {
        return Err("MCP_ARGUMENTS".into());
    }
    Ok(())
}

pub async fn with_stdio(
    profile: &ServerProfile,
    secrets: &[(String, String)],
    call: Option<(&str, Value)>,
) -> Result<Value, String> {
    if !profile.enabled || profile.command.trim().is_empty() {
        return Err("MCP_DISABLED".into());
    }
    let mut command = Command::new(&profile.command);
    command
        .args(&profile.args)
        .env_clear()
        .stderr(Stdio::null());
    for name in ["PATH", "HOME", "LANG", "TMPDIR", "SYSTEMROOT"] {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    for (name, value) in secrets {
        if profile.env_names.contains(name) {
            command.env(name, value);
        }
    }
    let transport = TokioChildProcess::builder(command)
        .max_line_length(1024 * 1024)
        .spawn()
        .map_err(|_| "MCP_COMMAND")?
        .0;
    let client = tokio::time::timeout(Duration::from_secs(30), ().serve(transport))
        .await
        .map_err(|_| "MCP_TIMEOUT")?
        .map_err(|_| "MCP_CONNECT")?;
    let result = tokio::time::timeout(Duration::from_secs(15), async {
        let tools = client
            .list_all_tools_with_max_pages(10)
            .await
            .map_err(|_| "MCP_LIST")?
            .items;
        let specs: Vec<ToolSpec> = tools
            .into_iter()
            .map(|tool| ToolSpec {
                name: tool.name.to_string(),
                input_schema: Value::Object((*tool.input_schema).clone()),
            })
            .collect();
        if let Some((name, args)) = call {
            if !profile.read_tools.iter().any(|allowed| allowed == name) {
                return Err("MCP_DENIED".into());
            }
            let tool = specs
                .iter()
                .find(|tool| tool.name == name)
                .ok_or("MCP_DENIED")?;
            validate_arguments(tool, &args)?;
            let params = CallToolRequestParams::new(name.to_owned())
                .with_arguments(args.as_object().cloned().ok_or("MCP_ARGUMENTS")?);
            let result = client.call_tool(params).await.map_err(|_| "MCP_CALL")?;
            serde_json::to_value(result).map_err(|_| "MCP_CALL".into())
        } else {
            serde_json::to_value(specs).map_err(|_| "MCP_LIST".into())
        }
    })
    .await
    .map_err(|_| "MCP_TIMEOUT".to_string());
    let _ = client.cancel().await;
    result?
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[tokio::test]
    async fn stdio_lists_pages_and_enforces_permissions() {
        let profile = ServerProfile {
            id: "test".into(),
            name: "test".into(),
            command: "python3".into(),
            url: None,
            client_id: None,
            allow_loopback: false,
            args: vec![format!(
                "{}/tests/fixtures/mcp_stdio.py",
                env!("CARGO_MANIFEST_DIR")
            )],
            env_names: vec![],
            enabled: true,
            read_tools: vec!["read".into()],
            write_tools: vec![],
        };
        let tools = with_stdio(&profile, &[], None).await.unwrap();
        assert_eq!(tools.as_array().unwrap().len(), 2);
        assert!(with_stdio(&profile, &[], Some(("read", json!({"n": 1}))))
            .await
            .is_ok());
        assert_eq!(
            with_stdio(&profile, &[], Some(("second", json!({}))))
                .await
                .unwrap_err(),
            "MCP_DENIED"
        );
        assert_eq!(
            with_stdio(&profile, &[], Some(("read", json!({"n": "bad"}))))
                .await
                .unwrap_err(),
            "MCP_ARGUMENTS"
        );
        let disabled = ServerProfile {
            enabled: false,
            ..profile
        };
        assert_eq!(
            with_stdio(&disabled, &[], None).await.unwrap_err(),
            "MCP_DISABLED"
        );
    }
    #[test]
    fn rejects_invalid_and_external_schemas() {
        let spec = ToolSpec {
            name: "read".into(),
            input_schema: json!({"type":"object","properties":{"n":{"type":"integer","minimum":1}},"required":["n"],"additionalProperties":false}),
        };
        assert!(validate_arguments(&spec, &json!({"n":1})).is_ok());
        assert!(validate_arguments(&spec, &json!({"n":0})).is_err());
        assert!(validate_arguments(&spec, &json!({"n":1,"extra":2})).is_err());
        let external = ToolSpec {
            name: "bad".into(),
            input_schema: json!({"$ref":"https://example.invalid/schema"}),
        };
        assert!(validate_arguments(&external, &json!({})).is_err());
    }
}
