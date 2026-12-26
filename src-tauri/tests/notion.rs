#[allow(dead_code)]
#[path = "../src/mcp/providers/mod.rs"]
mod providers;
use providers::{notion::NotionBinding, ToolSpec};
use serde_json::json;

fn binding() -> NotionBinding {
    NotionBinding {
        search_tool: "search".into(),
        query_field: "query".into(),
        read_tool: None,
        read_field: None,
        query_database_tool: None,
        database_field: None,
        title_property: "Name".into(),
        status_property: Some("Status".into()),
        due_property: Some("Due".into()),
    }
}

#[test]
fn search_uses_discovered_schema_and_database_is_optional() {
    let tools = vec![ToolSpec {
        name: "search".into(),
        input_schema: json!({"type":"object","properties":{"query":{"type":"string"}},"required":["query"]}),
    }];
    assert_eq!(
        binding().search(&tools, "план").unwrap().1,
        json!({"query":"план"})
    );
    assert!(binding().query_database(&tools, "db").is_err());
    assert!(binding().search(&[], "test").is_err());
}

#[test]
fn maps_only_selected_fields_and_rejects_unsafe_links() {
    let result = json!({"structuredContent":{"results":[
        {"id":"p1","url":"javascript:alert(1)","properties":{"Name":{"title":[{"plain_text":"План"}]},"Status":{"status":{"name":"Open"}},"Due":{"date":{"start":"2030-01-02"}}}},
        {"id":"p2","url":"https://notion.so/page","title":[{"plain_text":"Page"}]}
    ],"next_cursor":"next"}});
    let (card, cursor) = binding()
        .card("card", "profile", "2030-01-01", &result)
        .unwrap();
    assert_eq!(card.items[0].title, "План");
    assert_eq!(card.items[0].status.as_deref(), Some("Open"));
    assert_eq!(card.items[0].date.as_deref(), Some("2030-01-02"));
    assert!(card.items[0].source_url.is_none());
    assert!(card.items[1].source_url.is_some());
    assert_eq!(cursor.as_deref(), Some("next"));
}

#[test]
fn official_endpoint_is_https() {
    assert_eq!(
        providers::notion::OFFICIAL_MCP,
        "https://mcp.notion.com/mcp"
    );
}

#[test]
fn page_read_requires_a_mapped_field() {
    let mut binding = binding();
    assert!(binding.read_page(&[], "page").is_err());
    binding.read_tool = Some("retrieve".into());
    binding.read_field = Some("page_id".into());
    let tools = vec![ToolSpec {
        name: "retrieve".into(),
        input_schema: json!({"properties":{"page_id":{"type":"string"}}}),
    }];
    assert_eq!(
        binding.read_page(&tools, "page").unwrap().1,
        json!({"page_id":"page"})
    );
}
