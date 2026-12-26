use crate::tool_providers::ToolSpec;
use crate::{
    mcp_bindings,
    mcp_client::validate_arguments,
    mcp_profiles::{current_profile, execute_internal},
    write_confirmation::{
        ConfirmationStore, WriteCapability, WriteDraft, WriteFailure, WriteRequest,
    },
};
use serde_json::{json, Value};
use std::sync::OnceLock;
use tauri::AppHandle;

static CONFIRMATIONS: OnceLock<ConfirmationStore> = OnceLock::new();
fn store() -> &'static ConfirmationStore {
    CONFIRMATIONS.get_or_init(Default::default)
}

async fn capability(
    app: &AppHandle,
    request: &WriteRequest,
) -> Result<(WriteCapability, Value), String> {
    let profile = current_profile(app, &request.profile_id)?;
    let tool = match &request.draft {
        WriteDraft::CreateEvent { .. } => "create_event",
        WriteDraft::CreateTask { .. } => "create_page",
    };
    if !profile.enabled || !profile.write_tools.iter().any(|t| t == tool) {
        return Err("MCP_DENIED".into());
    }
    let specs: Vec<ToolSpec> =
        serde_json::from_value(execute_internal(app, &profile.id, None, false).await?)
            .map_err(|_| "MCP_LIST")?;
    let spec = specs.iter().find(|t| t.name == tool).ok_or("MCP_DENIED")?;
    let properties = spec.input_schema["properties"]
        .as_object()
        .ok_or("MCP_SCHEMA")?;
    let field = |names: &[&str]| {
        names
            .iter()
            .find(|name| properties.contains_key(**name))
            .map(|s| (*s).to_string())
            .ok_or("MCP_SCHEMA")
    };
    let mut args = serde_json::Map::new();
    match &request.draft {
        WriteDraft::CreateEvent {
            title,
            start,
            end,
            time_zone,
            calendar_id,
        } => {
            args.insert(field(&["calendarId", "calendar_id"])?, json!(calendar_id));
            args.insert(field(&["summary", "title"])?, json!(title));
            for (names, time) in [(&["start"][..], start), (&["end"][..], end)] {
                let key = field(names)?;
                let value = if properties[&key]["type"] == "object" {
                    json!({"dateTime": time, "timeZone": time_zone})
                } else {
                    json!(time)
                };
                args.insert(key, value);
            }
            if let Ok(key) = field(&["timeZone", "time_zone"]) {
                args.insert(key, json!(time_zone));
            }
            if let Ok(key) = field(&["sendUpdates", "send_updates"]) {
                args.insert(key, json!("none"));
            }
        }
        WriteDraft::CreateTask {
            title,
            database_id,
            due,
        } => {
            let (_, binding) = mcp_bindings::notion_binding(app.clone())?
                .filter(|(id, _)| id == &profile.id)
                .ok_or("MCP_DENIED")?;
            args.insert(field(&["parent"])?, json!({"database_id":database_id}));
            let mut props = serde_json::Map::new();
            props.insert(
                binding.title_property,
                json!({"type":"title","title":[{"type":"text","text":{"content":title}}]}),
            );
            if let Some(date) = due {
                let key = binding.due_property.ok_or("MCP_SCHEMA")?;
                props.insert(key, json!({"type":"date","date":{"start":date}}));
            }
            args.insert(field(&["properties"])?, Value::Object(props));
        }
    }
    let args = Value::Object(args);
    validate_arguments(spec, &args)?;
    Ok((
        WriteCapability {
            profile_id: profile.id,
            operation: request.draft.operation().into(),
            tool_name: tool.into(),
            allowed: true,
        },
        args,
    ))
}
#[tauri::command]
pub async fn write_prepare(app: AppHandle, request: WriteRequest) -> Result<String, String> {
    let (cap, _) = capability(&app, &request).await?;
    store().prepare(request, &cap)
}
#[tauri::command]
pub fn write_cancel(token: String) {
    store().cancel(&token);
}
#[tauri::command]
pub async fn write_execute(
    app: AppHandle,
    token: String,
    request: WriteRequest,
) -> Result<Value, String> {
    let (cap, args) = capability(&app, &request).await?;
    let result = store()
        .execute(&token, &request, &cap, |tool, req| async move {
            execute_internal(&app, &req.profile_id, Some((&tool, args)), true).await
        })
        .await;
    match result {
        Ok(body) => {
            let value = crate::tool_providers::result_body(&body).unwrap_or(Value::Null);
            let url = crate::tool_providers::safe_url(
                value["htmlLink"].as_str().or_else(|| value["url"].as_str()),
            );
            Ok(json!({"url":url}))
        }
        Err(WriteFailure::Rejected(_)) => Err("MCP_DENIED".into()),
        Err(WriteFailure::Failed(_)) | Err(WriteFailure::UnknownOutcome) => {
            Ok(json!({"unknown":true}))
        }
    }
}
