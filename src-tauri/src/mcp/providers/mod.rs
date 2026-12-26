pub mod calendar;
pub mod notion;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolSpec {
    pub name: String,
    #[serde(rename = "inputSchema")]
    pub input_schema: Value,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CardItem {
    pub id: String,
    pub title: String,
    pub status: Option<String>,
    pub date: Option<String>,
    pub location: Option<String>,
    pub source_url: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ToolCard {
    pub version: u8,
    pub id: String,
    pub server_id: String,
    pub kind: String,
    pub title: String,
    pub items: Vec<CardItem>,
    pub fetched_at: String,
}

pub fn safe_url(value: Option<&str>) -> Option<String> {
    let url = reqwest::Url::parse(value?).ok()?;
    (url.scheme() == "https" && url.username().is_empty() && url.password().is_none())
        .then(|| url.to_string())
}

pub fn result_body(result: &Value) -> Result<Value, String> {
    if result["isError"] == true {
        return Err("The tool returned an error".into());
    }
    if let Some(value) = result.get("structuredContent") {
        return Ok(value.clone());
    }
    if let Some(parts) = result["content"].as_array() {
        for part in parts {
            if let Some(text) = part["text"].as_str() {
                if let Ok(value) = serde_json::from_str(text) {
                    return Ok(value);
                }
            }
        }
        return Err("The tool did not return structured data".into());
    }
    Ok(result.clone())
}

pub fn tool_arguments(
    tools: &[ToolSpec],
    name: &str,
    args: Value,
) -> Result<(String, Value), String> {
    let tool = tools
        .iter()
        .find(|tool| tool.name == name)
        .ok_or("Tool is unavailable")?;
    let object = args.as_object().ok_or("Tool arguments must be an object")?;
    let schema = &tool.input_schema;
    let properties = schema["properties"]
        .as_object()
        .ok_or("Unsupported tool schema")?;
    for (key, value) in object {
        let field = properties
            .get(key)
            .ok_or_else(|| format!("Unknown field {key}"))?;
        let valid = match field["type"].as_str() {
            Some("string") => value.is_string(),
            Some("number") => value.is_number(),
            Some("integer") => value.is_i64() || value.is_u64(),
            Some("boolean") => value.is_boolean(),
            Some("object") => value.is_object(),
            Some("array") => value.is_array(),
            None => true,
            _ => false,
        };
        if !valid {
            return Err(format!("Invalid field {key}"));
        }
    }
    if let Some(required) = schema["required"].as_array() {
        for key in required.iter().filter_map(Value::as_str) {
            if !object.contains_key(key) {
                return Err(format!("Missing field {key}"));
            }
        }
    }
    Ok((name.into(), args))
}

pub fn page_items(body: &Value) -> Result<&Vec<Value>, String> {
    body["results"]
        .as_array()
        .or_else(|| body["items"].as_array())
        .or_else(|| body["events"].as_array())
        .ok_or("Unexpected tool response".into())
}

pub fn cursor(body: &Value) -> Option<String> {
    body["next_cursor"]
        .as_str()
        .or_else(|| body["nextCursor"].as_str())
        .map(str::to_owned)
}

pub fn text_value(value: &Value) -> Option<String> {
    if let Some(text) = value.as_str() {
        return Some(text.chars().take(500).collect());
    }
    if let Some(parts) = value.as_array() {
        let text = parts
            .iter()
            .filter_map(|part| {
                part["plain_text"]
                    .as_str()
                    .or_else(|| part["text"]["content"].as_str())
            })
            .collect::<Vec<_>>()
            .join("");
        return (!text.is_empty()).then(|| text.chars().take(500).collect());
    }
    None
}

pub fn make_card(
    id: &str,
    server: &str,
    kind: &str,
    title: &str,
    fetched: &str,
    items: Vec<CardItem>,
) -> ToolCard {
    ToolCard {
        version: 1,
        id: id.into(),
        server_id: server.into(),
        kind: kind.into(),
        title: title.into(),
        fetched_at: fetched.into(),
        items: items.into_iter().take(100).collect(),
    }
}

pub fn mapped_arguments(fields: &[(&str, &str, Option<&str>)]) -> Value {
    let mut args = serde_json::Map::new();
    for (_, target, value) in fields {
        if let Some(value) = value {
            args.insert((*target).into(), json!(value));
        }
    }
    Value::Object(args)
}

pub mod itmo;
