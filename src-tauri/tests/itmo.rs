#[allow(dead_code)]
#[path = "../src/mcp/providers/mod.rs"]
mod providers;
use providers::{
    itmo::{card, plan, ItmoAction},
    ToolSpec,
};
use serde_json::json;

#[test]
fn schedule_uses_moscow_day_and_only_discovered_read_tools() {
    let now = "2030-01-01T22:30:00Z".parse().unwrap();
    let tools = vec![ToolSpec {
        name: "itmo_get_schedule".into(),
        input_schema: json!({"properties":{
        "date_from":{"type":"string"},"date_to":{"type":"string"}}}),
    }];
    let (name, args) = plan(ItmoAction::Today, now, &tools).unwrap();
    assert_eq!(name, "itmo_get_schedule");
    assert_eq!(
        args,
        json!({"date_from":"2030-01-02","date_to":"2030-01-02"})
    );
    assert_eq!(
        plan(ItmoAction::Tomorrow, now, &tools).unwrap().1["date_from"],
        "2030-01-03"
    );
    assert!(plan(ItmoAction::Scores, now, &tools).is_err());
    assert!(plan(ItmoAction::Grades, now, &tools).is_err());
}

#[test]
fn maps_lessons_without_private_join_credentials() {
    let response = json!({"content":[{"type":"text","text":serde_json::to_string(&json!({"days":[
        {"date":"2030-01-02","lessons":[
            {"subject":"Test","time":"10:00-11:30","teacher":"Teacher","building":"A","room":"101","group":"G","online_password":"secret"},
            {"subject":"Other","group":"H"}
        ]}]})).unwrap()}]});
    let card = card(ItmoAction::Today, &response).unwrap();
    assert_eq!(card.items.len(), 2);
    assert_eq!(card.items[0].room.as_deref(), Some("A · 101"));
    assert_eq!(card.items[1].teacher, None);
    assert!(!format!("{card:?}").contains("secret"));
}

#[test]
fn handles_empty_and_expired_sessions_and_scores() {
    assert!(
        card(ItmoAction::Today, &json!({"content":[{"text":"No data."}]}))
            .unwrap()
            .items
            .is_empty()
    );
    assert_eq!(
        card(
            ItmoAction::Scores,
            &json!({"isError":true,"content":[{"text":"401 login expired"}]})
        )
        .unwrap_err(),
        "ITMO_AUTH"
    );
    let scores = card(
        ItmoAction::Scores,
        &json!({"structuredContent":{"disciplines":[{"discipline":"Math","total":42}]}}),
    )
    .unwrap();
    assert_eq!(scores.items[0].points.as_deref(), Some("42"));
}
