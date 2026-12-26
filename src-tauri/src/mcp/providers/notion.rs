use super::{
    cursor, make_card, mapped_arguments, page_items, result_body, safe_url, text_value,
    tool_arguments, CardItem, ToolCard, ToolSpec,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const OFFICIAL_MCP: &str = "https://mcp.notion.com/mcp";

/// Bindings are selected from tools/list by the user when the schema is unfamiliar.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotionBinding {
    pub search_tool: String,
    pub query_field: String,
    pub read_tool: Option<String>,
    pub read_field: Option<String>,
    pub query_database_tool: Option<String>,
    pub database_field: Option<String>,
    pub title_property: String,
    pub status_property: Option<String>,
    pub due_property: Option<String>,
}

impl NotionBinding {
    pub fn search(&self, tools: &[ToolSpec], query: &str) -> Result<(String, Value), String> {
        tool_arguments(
            tools,
            &self.search_tool,
            mapped_arguments(&[("query", &self.query_field, Some(query))]),
        )
    }
    pub fn read_page(&self, tools: &[ToolSpec], page_id: &str) -> Result<(String, Value), String> {
        let tool = self
            .read_tool
            .as_deref()
            .ok_or("Page reading is unavailable")?;
        let field = self
            .read_field
            .as_deref()
            .ok_or("Page field is not mapped")?;
        tool_arguments(
            tools,
            tool,
            mapped_arguments(&[("page", field, Some(page_id))]),
        )
    }
    pub fn query_database(
        &self,
        tools: &[ToolSpec],
        database: &str,
    ) -> Result<(String, Value), String> {
        let tool = self
            .query_database_tool
            .as_deref()
            .ok_or("Database query is unavailable")?;
        let field = self
            .database_field
            .as_deref()
            .ok_or("Database field is not mapped")?;
        tool_arguments(
            tools,
            tool,
            mapped_arguments(&[("database", field, Some(database))]),
        )
    }
    pub fn card(
        &self,
        id: &str,
        server: &str,
        fetched: &str,
        response: &Value,
    ) -> Result<(ToolCard, Option<String>), String> {
        let body = result_body(response)?;
        let items = page_items(&body)?
            .iter()
            .filter_map(|page| {
                let id = page["id"].as_str()?.to_owned();
                let props = &page["properties"];
                let title = text_value(&props[&self.title_property]["title"])
                    .or_else(|| text_value(&page["title"]))
                    .unwrap_or_else(|| id.clone());
                let status = self.status_property.as_ref().and_then(|key| {
                    let field = &props[key];
                    field["status"]["name"]
                        .as_str()
                        .or_else(|| field["select"]["name"].as_str())
                        .or_else(|| field.as_str())
                        .map(str::to_owned)
                });
                let date = self.due_property.as_ref().and_then(|key| {
                    props[key]["date"]["start"]
                        .as_str()
                        .or_else(|| props[key].as_str())
                        .map(str::to_owned)
                });
                Some(CardItem {
                    id,
                    title,
                    status,
                    date,
                    location: None,
                    source_url: safe_url(page["url"].as_str()),
                })
            })
            .collect();
        Ok((
            make_card(id, server, "notion", "Notion", fetched, items),
            cursor(&body),
        ))
    }
}
