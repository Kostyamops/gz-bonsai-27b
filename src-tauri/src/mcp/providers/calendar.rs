use super::{
    cursor, make_card, page_items, result_body, safe_url, tool_arguments, CardItem, ToolCard,
    ToolSpec,
};
use chrono::{DateTime, Days, LocalResult, NaiveDate, TimeZone, Utc};
use chrono_tz::Tz;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;

pub const OFFICIAL_MCP: &str = "https://calendarmcp.googleapis.com/mcp/v1";

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Period {
    Today,
    Tomorrow,
    Week,
}

#[derive(Clone, Debug)]
pub struct Interval {
    pub start: DateTime<Utc>,
    pub end: DateTime<Utc>,
    pub zone: Tz,
}

fn midnight(date: NaiveDate, zone: Tz) -> Result<DateTime<Utc>, String> {
    let base = date.and_hms_opt(0, 0, 0).ok_or("Invalid date")?;
    for minute in 0..1440 {
        let local = base + chrono::Duration::minutes(minute);
        match zone.from_local_datetime(&local) {
            LocalResult::Single(value) => return Ok(value.with_timezone(&Utc)),
            LocalResult::Ambiguous(first, second) => {
                return Ok(first.min(second).with_timezone(&Utc))
            }
            LocalResult::None => (),
        }
    }
    Err("This date does not exist in the selected time zone".into())
}

pub fn interval(now: DateTime<Utc>, zone: &str, period: Period) -> Result<Interval, String> {
    let zone: Tz = zone.parse().map_err(|_| "Invalid time zone")?;
    let today = now.with_timezone(&zone).date_naive();
    let (offset, days) = match period {
        Period::Today => (0, 1),
        Period::Tomorrow => (1, 1),
        Period::Week => (0, 7),
    };
    let start = today
        .checked_add_days(Days::new(offset))
        .ok_or("Date out of range")?;
    let end = start
        .checked_add_days(Days::new(days))
        .ok_or("Date out of range")?;
    Ok(Interval {
        start: midnight(start, zone)?,
        end: midnight(end, zone)?,
        zone,
    })
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarBinding {
    pub calendars_tool: String,
    pub events_tool: String,
    pub calendar_field: String,
    pub start_field: String,
    pub end_field: String,
    pub zone_field: Option<String>,
    pub cursor_field: Option<String>,
    pub expand_field: Option<String>,
    pub time_zone: String,
    pub calendar_ids: Vec<String>,
}

impl CalendarBinding {
    pub fn calendars(&self, tools: &[ToolSpec]) -> Result<(String, Value), String> {
        tool_arguments(tools, &self.calendars_tool, json!({}))
    }
    pub fn events(
        &self,
        tools: &[ToolSpec],
        calendar: &str,
        range: &Interval,
        next: Option<&str>,
    ) -> Result<(String, Value), String> {
        if !self.calendar_ids.iter().any(|id| id == calendar) {
            return Err("Calendar is not selected".into());
        }
        let mut args = serde_json::Map::new();
        args.insert(self.calendar_field.clone(), json!(calendar));
        let format_time = |time: DateTime<Utc>| {
            if self.zone_field.is_some() && self.start_field == "startTime" {
                time.with_timezone(&range.zone)
                    .format("%Y-%m-%dT%H:%M:%S")
                    .to_string()
            } else {
                time.to_rfc3339()
            }
        };
        args.insert(self.start_field.clone(), json!(format_time(range.start)));
        args.insert(self.end_field.clone(), json!(format_time(range.end)));
        if let Some(field) = &self.zone_field {
            args.insert(field.clone(), json!(range.zone.name()));
        }
        if let Some(field) = &self.expand_field {
            args.insert(field.clone(), json!(true));
        }
        if let Some(next) = next {
            let field = self
                .cursor_field
                .as_ref()
                .ok_or("Pagination is not mapped")?;
            args.insert(field.clone(), json!(next));
        }
        tool_arguments(tools, &self.events_tool, Value::Object(args))
    }
}

fn event_time(value: &Value, zone: Tz) -> Option<(String, DateTime<Utc>)> {
    if let Some(raw) = value.as_str().or_else(|| value["dateTime"].as_str()) {
        let time = DateTime::parse_from_rfc3339(raw).ok()?.with_timezone(&Utc);
        return Some((raw.into(), time));
    }
    let raw = value["date"].as_str()?;
    let date = NaiveDate::parse_from_str(raw, "%Y-%m-%d").ok()?;
    Some((raw.into(), midnight(date, zone).ok()?))
}

pub fn calendar_card(
    id: &str,
    server: &str,
    calendar: &str,
    fetched: &str,
    range: &Interval,
    response: &Value,
) -> Result<(ToolCard, Option<String>), String> {
    let body = result_body(response)?;
    let mut seen = HashSet::new();
    let mut items = Vec::new();
    for event in page_items(&body)? {
        if event["status"] == "cancelled" {
            continue;
        }
        let Some(id) = event["id"].as_str() else {
            continue;
        };
        let Some((display, start)) = event_time(&event["start"], range.zone) else {
            continue;
        };
        let end = event_time(&event["end"], range.zone)
            .map(|(_, time)| time)
            .unwrap_or(start + chrono::Duration::seconds(1));
        if start >= range.end || end <= range.start {
            continue;
        }
        if !seen.insert((calendar.to_owned(), id.to_owned(), display.clone())) {
            continue;
        }
        items.push(CardItem {
            id: format!("{calendar}:{id}:{display}"),
            title: event["summary"]
                .as_str()
                .unwrap_or("—")
                .chars()
                .take(500)
                .collect(),
            status: event["status"].as_str().map(str::to_owned),
            date: Some(display),
            location: event["location"]
                .as_str()
                .map(|s| s.chars().take(500).collect()),
            source_url: safe_url(event["htmlLink"].as_str()),
        });
    }
    let next = cursor(&body).or_else(|| body["nextPageToken"].as_str().map(str::to_owned));
    Ok((
        make_card(id, server, "calendar", "Calendar", fetched, items),
        next,
    ))
}
