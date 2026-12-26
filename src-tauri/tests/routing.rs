#[path = "../src/mcp/routing.rs"]
mod routing;
use routing::{validate_choice, Provider};

#[test]
fn accepts_only_allowed_read_actions_and_fields() {
    assert!(validate_choice(
        r#"{"action":"notion","args":{"query":"план"}}"#,
        &[Provider::Notion]
    )
    .is_ok());
    assert!(validate_choice(
        r#"{"action":"calendar","args":{"period":"tomorrow"}}"#,
        &[Provider::Calendar]
    )
    .is_ok());
    assert!(validate_choice(r#"{"action":"none","args":{}}"#, &[])
        .unwrap()
        .is_none());
    for raw in [
        r#"{"action":"create_event","args":{}}"#,
        r#"{"action":"calendar","args":{}}"#,
        r#"{"action":"notion","args":{"query":"x","write":true}}"#,
        r#"{"action":"notion","args":{"period":"week"}}"#,
        r#"{"action":"none","args":{"query":"x"}}"#,
    ] {
        assert!(validate_choice(raw, &[Provider::Notion]).is_err());
    }
    assert!(validate_choice(
        r#"{"action":"itmo","args":{"period":"year"}}"#,
        &[Provider::Itmo]
    )
    .is_err());
}
