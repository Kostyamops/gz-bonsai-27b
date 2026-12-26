use crate::{
    mcp_profiles::{cancelable, execute_internal},
    tool_providers::{
        self,
        calendar::{self, CalendarBinding, Period},
        notion::NotionBinding,
        ToolSpec,
    },
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Manager};

static LOCK: Mutex<()> = Mutex::new(());
#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Bindings {
    calendar: Option<(String, CalendarBinding)>,
    notion: Option<(String, NotionBinding)>,
}
fn path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|_| "MCP_STORAGE")?
        .join("mcp-bindings.json"))
}
fn load(app: &AppHandle) -> Result<Bindings, String> {
    match std::fs::read(path(app)?) {
        Ok(data) => serde_json::from_slice(&data).map_err(|_| "MCP_STORAGE".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Bindings::default()),
        Err(_) => Err("MCP_STORAGE".into()),
    }
}
fn save(app: &AppHandle, bindings: &Bindings) -> Result<(), String> {
    let path = path(app)?;
    std::fs::create_dir_all(path.parent().ok_or("MCP_STORAGE")?).map_err(|_| "MCP_STORAGE")?;
    let tmp = path.with_extension("tmp");
    std::fs::write(
        &tmp,
        serde_json::to_vec(bindings).map_err(|_| "MCP_STORAGE")?,
    )
    .map_err(|_| "MCP_STORAGE")?;
    std::fs::rename(tmp, path).map_err(|_| "MCP_STORAGE".into())
}
async fn tools(app: &AppHandle, id: &str) -> Result<Vec<ToolSpec>, String> {
    serde_json::from_value(execute_internal(app, id, None, false).await?)
        .map_err(|_| "MCP_LIST".into())
}
#[tauri::command]
pub fn calendar_binding(app: AppHandle) -> Result<Option<(String, CalendarBinding)>, String> {
    let _guard = LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    Ok(load(&app)?.calendar)
}
#[tauri::command]
pub async fn calendar_list(app: AppHandle, id: String, tool: String) -> Result<Value, String> {
    if tool != "list_calendars" {
        return Err("MCP_DENIED".into());
    }
    let specs = tools(&app, &id).await?;
    let spec = specs.iter().find(|t| t.name == tool).ok_or("MCP_DENIED")?;
    crate::mcp_client::validate_arguments(spec, &json!({}))?;
    let body = tool_providers::result_body(
        &execute_internal(&app, &id, Some((&tool, json!({}))), true).await?,
    )?;
    Ok(json!(tool_providers::page_items(&body)?.iter().filter_map(|v| {
        Some(json!({"id": v["id"].as_str()?, "title": v["summary"].as_str().or_else(|| v["title"].as_str()).unwrap_or("—")}))
    }).collect::<Vec<_>>()))
}
#[tauri::command]
pub async fn calendar_save(
    app: AppHandle,
    id: String,
    binding: CalendarBinding,
) -> Result<(), String> {
    let specs = tools(&app, &id).await?;
    binding.calendars(&specs)?;
    let range = calendar::interval(
        DateTime::<Utc>::from(std::time::SystemTime::now()),
        &binding.time_zone,
        Period::Today,
    )?;
    let first = binding.calendar_ids.first().ok_or("MCP_ARGUMENTS")?;
    binding.events(&specs, first, &range, None)?;
    let _guard = LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    let mut bindings = load(&app)?;
    bindings.calendar = Some((id, binding));
    save(&app, &bindings)
}
#[tauri::command]
async fn calendar_read_inner(
    app: AppHandle,
    period: Period,
    request_id: String,
) -> Result<tool_providers::ToolCard, String> {
    let (id, binding) = {
        let _guard = LOCK.lock().map_err(|_| "MCP_STORAGE")?;
        load(&app)?.calendar.ok_or("MCP_PROFILE")?
    };
    let specs = tools(&app, &id).await?;
    let now = DateTime::<Utc>::from(std::time::SystemTime::now());
    let range = calendar::interval(now, &binding.time_zone, period)?;
    let mut items = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for calendar in &binding.calendar_ids {
        let mut cursor = None;
        for _ in 0..10 {
            let (tool, args) = binding.events(&specs, calendar, &range, cursor.as_deref())?;
            let response = execute_internal(&app, &id, Some((&tool, args)), true).await?;
            let (page, next) = calendar::calendar_card(
                &request_id,
                &id,
                calendar,
                &now.to_rfc3339(),
                &range,
                &response,
            )?;
            items.extend(
                page.items
                    .into_iter()
                    .filter(|item| seen.insert(item.id.clone())),
            );
            cursor = next;
            if cursor.is_none() {
                break;
            }
        }
    }
    Ok(tool_providers::make_card(
        &request_id,
        &id,
        "calendar",
        "Calendar",
        &now.to_rfc3339(),
        items,
    ))
}

#[tauri::command]
pub fn notion_binding(app: AppHandle) -> Result<Option<(String, NotionBinding)>, String> {
    let _guard = LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    Ok(load(&app)?.notion)
}
#[tauri::command]
pub async fn notion_save(app: AppHandle, id: String, binding: NotionBinding) -> Result<(), String> {
    let specs = tools(&app, &id).await?;
    binding.search(&specs, "test")?;
    if let Some(name) = &binding.read_tool {
        if !specs.iter().any(|t| &t.name == name) || binding.read_field.is_none() {
            return Err("MCP_SCHEMA".into());
        }
    }
    if binding.query_database_tool.is_some() {
        binding.query_database(&specs, "test")?;
    }
    let _guard = LOCK.lock().map_err(|_| "MCP_STORAGE")?;
    let mut bindings = load(&app)?;
    bindings.notion = Some((id, binding));
    save(&app, &bindings)
}
#[tauri::command]
async fn notion_search_inner(
    app: AppHandle,
    query: String,
    request_id: String,
) -> Result<tool_providers::ToolCard, String> {
    if query.chars().count() > 256 || query.chars().any(char::is_control) {
        return Err("MCP_ARGUMENTS".into());
    }
    let (id, binding) = {
        let _guard = LOCK.lock().map_err(|_| "MCP_STORAGE")?;
        load(&app)?.notion.ok_or("MCP_PROFILE")?
    };
    let specs = tools(&app, &id).await?;
    let now = DateTime::<Utc>::from(std::time::SystemTime::now()).to_rfc3339();
    let mut cursor: Option<String> = None;
    let mut items = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for _ in 0..10 {
        let (tool, mut args) = binding.search(&specs, &query)?;
        if let Some(next) = &cursor {
            let schema = &specs
                .iter()
                .find(|t| t.name == tool)
                .ok_or("MCP_SCHEMA")?
                .input_schema;
            let field = ["start_cursor", "cursor", "page_token"]
                .into_iter()
                .find(|key| schema["properties"].get(*key).is_some())
                .ok_or("MCP_SCHEMA")?;
            args[field] = json!(next);
        }
        let result = execute_internal(&app, &id, Some((&tool, args)), true).await?;
        let (page, next) = binding.card(&request_id, &id, &now, &result)?;
        items.extend(
            page.items
                .into_iter()
                .filter(|item| seen.insert(item.id.clone())),
        );
        if items.len() >= 100 || next.is_none() || next == cursor {
            break;
        }
        cursor = next;
    }
    Ok(tool_providers::make_card(
        &request_id,
        &id,
        "notion",
        "Notion",
        &now,
        items,
    ))
}
#[tauri::command]
pub async fn notion_page(app: AppHandle, page_id: String) -> Result<String, String> {
    if page_id.len() > 100 || !page_id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return Err("MCP_ARGUMENTS".into());
    }
    let (id, binding) = {
        let _guard = LOCK.lock().map_err(|_| "MCP_STORAGE")?;
        load(&app)?.notion.ok_or("MCP_PROFILE")?
    };
    let specs = tools(&app, &id).await?;
    let (tool, args) = binding.read_page(&specs, &page_id)?;
    let result = execute_internal(&app, &id, Some((&tool, args)), true).await?;
    let body = tool_providers::result_body(&result)?;
    fn collect(value: &Value, out: &mut String) {
        if out.len() >= 512 {
            return;
        }
        if let Some(text) = value.as_str() {
            for c in text.chars() {
                if out.len() + c.len_utf8() > 512 {
                    break;
                }
                out.push(c);
            }
            out.push(' ');
        } else if let Some(items) = value.as_array() {
            for item in items {
                collect(item, out);
            }
        } else if value.is_object() {
            for key in [
                "text",
                "plain_text",
                "content",
                "title",
                "rich_text",
                "results",
            ] {
                if let Some(part) = value.get(key) {
                    collect(part, out);
                }
            }
        }
    }
    let mut text = String::new();
    collect(&body, &mut text);
    Ok(text.trim().to_owned())
}

#[tauri::command]
pub async fn calendar_read(
    app: AppHandle,
    period: Period,
    request_id: String,
) -> Result<tool_providers::ToolCard, String> {
    cancelable(
        request_id.clone(),
        calendar_read_inner(app, period, request_id),
    )
    .await
}
#[tauri::command]
pub async fn notion_search(
    app: AppHandle,
    query: String,
    request_id: String,
) -> Result<tool_providers::ToolCard, String> {
    cancelable(
        request_id.clone(),
        notion_search_inner(app, query, request_id),
    )
    .await
}
