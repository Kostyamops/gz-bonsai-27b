use super::{tool_arguments, ToolSpec};
use chrono::{DateTime, Days, Utc};
use chrono_tz::Europe::Moscow;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const PRESET_COMMAND: &str = "npx";
pub const PRESET_ARGS: [&str; 2] = ["-y", "itmo-mcp"];

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ItmoConfig {
    pub command: String,
    pub installed_command: bool,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ItmoAction {
    Today,
    Tomorrow,
    Scores,
    Grades,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ItmoItem {
    pub id: String,
    pub title: String,
    pub date: Option<String>,
    pub time: Option<String>,
    pub teacher: Option<String>,
    pub room: Option<String>,
    pub group: Option<String>,
    pub points: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItmoCard {
    pub version: u8,
    pub kind: String,
    pub items: Vec<ItmoItem>,
}

pub fn plan(
    action: ItmoAction,
    now: DateTime<Utc>,
    tools: &[ToolSpec],
) -> Result<(String, Value), String> {
    let (name, args) = match action {
        ItmoAction::Today | ItmoAction::Tomorrow => {
            let today = now.with_timezone(&Moscow).date_naive();
            let date = if matches!(action, ItmoAction::Tomorrow) {
                today
                    .checked_add_days(Days::new(1))
                    .ok_or("Date out of range")?
            } else {
                today
            };
            let date = date.format("%Y-%m-%d").to_string();
            (
                "itmo_get_schedule",
                json!({"date_from":date,"date_to":date}),
            )
        }
        ItmoAction::Scores => ("bars_get_scores", json!({})),
        ItmoAction::Grades => ("itmo_get_grades", json!({})),
    };
    tool_arguments(tools, name, args)
}

fn field(value: &Value, key: &str) -> Option<String> {
    value[key].as_str().map(|s| s.chars().take(300).collect())
}
fn number(value: &Value) -> Option<String> {
    value
        .as_str()
        .map(str::to_owned)
        .or_else(|| value.as_f64().map(|n| n.to_string()))
        .map(|s| s.chars().take(40).collect())
}

pub fn card(action: ItmoAction, result: &Value) -> Result<ItmoCard, String> {
    if result["isError"] == true {
        let message = result["content"].to_string().to_lowercase();
        return Err(
            if ["auth", "login", "вход", "сесси", "401", "403", "cookie"]
                .iter()
                .any(|s| message.contains(s))
            {
                "ITMO_AUTH".into()
            } else {
                "ITMO_TOOL_ERROR".into()
            },
        );
    }
    let body = if let Some(body) = result.get("structuredContent") {
        body.clone()
    } else if let Some(text) = result["content"]
        .as_array()
        .and_then(|parts| parts.iter().find_map(|p| p["text"].as_str()))
    {
        if text == "No data." {
            json!({})
        } else {
            serde_json::from_str(text).map_err(|_| "ITMO_INVALID_RESPONSE")?
        }
    } else {
        return Err("ITMO_INVALID_RESPONSE".into());
    };
    let mut items = Vec::new();
    match action {
        ItmoAction::Today | ItmoAction::Tomorrow => {
            for day in body["days"].as_array().into_iter().flatten() {
                for lesson in day["lessons"].as_array().into_iter().flatten() {
                    let date = field(day, "date");
                    let title = field(lesson, "subject").unwrap_or_else(|| "—".into());
                    items.push(ItmoItem {
                        id: format!("lesson-{}", items.len()),
                        title,
                        date,
                        time: field(lesson, "time"),
                        teacher: field(lesson, "teacher"),
                        room: [field(lesson, "building"), field(lesson, "room")]
                            .into_iter()
                            .flatten()
                            .collect::<Vec<_>>()
                            .join(" · ")
                            .into_nonempty(),
                        group: field(lesson, "group"),
                        points: None,
                    });
                }
            }
        }
        ItmoAction::Scores | ItmoAction::Grades => {
            let rows = body["disciplines"]
                .as_array()
                .or_else(|| body["grades"].as_array())
                .or_else(|| body["entries"].as_array());
            for row in rows.into_iter().flatten() {
                items.push(ItmoItem {
                    id: format!("grade-{}", items.len()),
                    title: field(row, "discipline")
                        .or_else(|| field(row, "subject"))
                        .or_else(|| field(row, "name"))
                        .unwrap_or_else(|| "—".into()),
                    date: field(row, "date"),
                    time: None,
                    teacher: None,
                    room: None,
                    group: None,
                    points: number(&row["total"])
                        .or_else(|| number(&row["points"]))
                        .or_else(|| number(&row["grade"])),
                });
            }
        }
    }
    items.truncate(100);
    Ok(ItmoCard {
        version: 1,
        kind: if matches!(action, ItmoAction::Today | ItmoAction::Tomorrow) {
            "schedule"
        } else {
            "scores"
        }
        .into(),
        items,
    })
}

trait Nonempty {
    fn into_nonempty(self) -> Option<String>;
}
impl Nonempty for String {
    fn into_nonempty(self) -> Option<String> {
        (!self.is_empty()).then_some(self)
    }
}
