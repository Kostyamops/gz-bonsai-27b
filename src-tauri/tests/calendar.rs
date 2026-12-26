#[allow(dead_code)]
#[path = "../src/mcp/providers/mod.rs"]
mod providers;
use chrono::{DateTime, Utc};
use providers::{calendar::*, ToolSpec};
use serde_json::json;
fn now(s: &str) -> DateTime<Utc> {
    s.parse().unwrap()
}

#[test]
fn periods_use_local_midnight_across_dst() {
    let range = interval(
        now("2030-03-10T12:00:00Z"),
        "America/New_York",
        Period::Today,
    )
    .unwrap();
    assert_eq!((range.end - range.start).num_hours(), 23);
    let tomorrow = interval(
        now("2030-03-10T12:00:00Z"),
        "America/New_York",
        Period::Tomorrow,
    )
    .unwrap();
    assert_eq!(range.end, tomorrow.start);
    let week = interval(
        now("2030-03-10T12:00:00Z"),
        "America/New_York",
        Period::Week,
    )
    .unwrap();
    assert_eq!((week.end - week.start).num_hours(), 167);
    assert!(interval(now("2030-03-10T12:00:00Z"), "invalid", Period::Today).is_err());
}

#[test]
fn cards_filter_cancelled_duplicates_and_unsafe_links() {
    let range = interval(now("2030-01-02T09:00:00Z"), "UTC", Period::Today).unwrap();
    let event = json!({"id":"a","summary":"Test","start":{"date":"2030-01-02"},"end":{"date":"2030-01-03"},"htmlLink":"javascript:bad"});
    let response = json!({"structuredContent":{"events":[event, event, {"id":"b","status":"cancelled"}],"nextPageToken":"next"}});
    let (card, next) = calendar_card("id", "server", "cal", "now", &range, &response).unwrap();
    assert_eq!(card.items.len(), 1);
    assert!(card.items[0].source_url.is_none());
    assert_eq!(next.as_deref(), Some("next"));
}

#[test]
fn requests_only_selected_calendars_and_validates_schema() {
    let binding = CalendarBinding {
        calendars_tool: "list_calendars".into(),
        events_tool: "list_events".into(),
        calendar_field: "calendarId".into(),
        start_field: "startTime".into(),
        end_field: "endTime".into(),
        zone_field: None,
        cursor_field: Some("pageToken".into()),
        expand_field: None,
        time_zone: "UTC".into(),
        calendar_ids: vec!["a".into()],
    };
    let tools = vec![
        ToolSpec {
            name: "list_calendars".into(),
            input_schema: json!({"properties":{}}),
        },
        ToolSpec {
            name: "list_events".into(),
            input_schema: json!({"properties":{"calendarId":{"type":"string"},"startTime":{"type":"string"},"endTime":{"type":"string"},"pageToken":{"type":"string"}}}),
        },
    ];
    assert!(binding.calendars(&tools).is_ok());
    let range = interval(now("2030-01-02T09:00:00Z"), "UTC", Period::Today).unwrap();
    assert!(binding.events(&tools, "b", &range, None).is_err());
    assert_eq!(
        binding.events(&tools, "a", &range, Some("next")).unwrap().1["pageToken"],
        "next"
    );
    assert!(OFFICIAL_MCP.starts_with("https://"));
}
