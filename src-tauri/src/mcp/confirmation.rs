use chrono::{DateTime, NaiveDate};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    future::Future,
    sync::Mutex,
    time::{Duration, Instant},
};

const TTL: Duration = Duration::from_secs(120);

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
pub enum WriteDraft {
    CreateEvent {
        title: String,
        start: String,
        end: String,
        time_zone: String,
        calendar_id: String,
    },
    CreateTask {
        title: String,
        database_id: String,
        due: Option<String>,
    },
}

impl WriteDraft {
    pub fn operation(&self) -> &'static str {
        match self {
            Self::CreateEvent { .. } => "create_event",
            Self::CreateTask { .. } => "create_task",
        }
    }
    fn validate(&self) -> Result<(), String> {
        let nonempty = |value: &str| {
            !value.trim().is_empty() && value.len() <= 2048 && !value.chars().any(char::is_control)
        };
        match self {
            Self::CreateEvent {
                title,
                start,
                end,
                time_zone,
                calendar_id,
            } => {
                if ![title, start, end, time_zone, calendar_id]
                    .iter()
                    .all(|v| nonempty(v))
                {
                    return Err("Invalid event fields".into());
                }
                let start =
                    DateTime::parse_from_rfc3339(start).map_err(|_| "Invalid start time")?;
                let end = DateTime::parse_from_rfc3339(end).map_err(|_| "Invalid end time")?;
                if end <= start {
                    return Err("End must follow start".into());
                }
            }
            Self::CreateTask {
                title,
                database_id,
                due,
            } => {
                if !nonempty(title)
                    || !nonempty(database_id)
                    || due.as_ref().is_some_and(|v| {
                        NaiveDate::parse_from_str(v, "%Y-%m-%d").is_err()
                            && DateTime::parse_from_rfc3339(v).is_err()
                    })
                {
                    return Err("Invalid task fields".into());
                }
            }
        }
        Ok(())
    }
}

/// Construct only from the backend's discovered tool and the user's profile permissions.
#[derive(Clone, Debug)]
pub struct WriteCapability {
    pub profile_id: String,
    pub operation: String,
    pub tool_name: String,
    pub allowed: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WriteRequest {
    pub profile_id: String,
    pub draft: WriteDraft,
}

struct Pending {
    request: WriteRequest,
    tool_name: String,
    expires: Instant,
}

#[derive(Default)]
pub struct ConfirmationStore {
    pending: Mutex<HashMap<String, Pending>>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum WriteFailure {
    Rejected(String),
    Failed(String),
    UnknownOutcome,
}

impl ConfirmationStore {
    pub fn prepare(
        &self,
        request: WriteRequest,
        capability: &WriteCapability,
    ) -> Result<String, String> {
        request.draft.validate()?;
        if !capability.allowed
            || capability.profile_id != request.profile_id
            || capability.operation != request.draft.operation()
            || capability.tool_name.trim().is_empty()
        {
            return Err("Write permission is unavailable".into());
        }
        let mut bytes = [0u8; 32];
        getrandom::getrandom(&mut bytes).map_err(|_| "Could not create confirmation")?;
        let token = bytes.iter().map(|b| format!("{b:02x}")).collect::<String>();
        let mut pending = self
            .pending
            .lock()
            .map_err(|_| "Confirmation unavailable")?;
        let now = Instant::now();
        pending.retain(|_, entry| entry.expires > now);
        pending.insert(
            token.clone(),
            Pending {
                request,
                tool_name: capability.tool_name.clone(),
                expires: now + TTL,
            },
        );
        Ok(token)
    }

    pub fn cancel(&self, token: &str) {
        if let Ok(mut pending) = self.pending.lock() {
            pending.remove(token);
        }
    }

    /// The caller rechecks current profile permissions and discovered tool before invoking.
    /// A token is consumed before any I/O, including on mismatch or timeout.
    pub async fn execute<F, Fut>(
        &self,
        token: &str,
        request: &WriteRequest,
        capability: &WriteCapability,
        invoke: F,
    ) -> Result<Value, WriteFailure>
    where
        F: FnOnce(String, WriteRequest) -> Fut,
        Fut: Future<Output = Result<Value, String>>,
    {
        let entry = self
            .pending
            .lock()
            .map_err(|_| WriteFailure::Rejected("Confirmation unavailable".into()))?
            .remove(token)
            .ok_or_else(|| WriteFailure::Rejected("Confirmation missing or already used".into()))?;
        if entry.expires <= Instant::now()
            || &entry.request != request
            || !capability.allowed
            || capability.profile_id != request.profile_id
            || capability.operation != request.draft.operation()
            || capability.tool_name != entry.tool_name
        {
            return Err(WriteFailure::Rejected(
                "Confirmation expired or changed".into(),
            ));
        }
        match tokio::time::timeout(
            Duration::from_secs(30),
            invoke(entry.tool_name, entry.request),
        )
        .await
        {
            Ok(Ok(value)) => Ok(value),
            Ok(Err(error)) => Err(WriteFailure::Failed(error)),
            Err(_) => Err(WriteFailure::UnknownOutcome),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn expired_tokens_are_rejected() {
        let request = WriteRequest {
            profile_id: "notion".into(),
            draft: WriteDraft::CreateTask {
                title: "Test".into(),
                database_id: "db".into(),
                due: None,
            },
        };
        let cap = WriteCapability {
            profile_id: "notion".into(),
            operation: "create_task".into(),
            tool_name: "create_task".into(),
            allowed: true,
        };
        let store = ConfirmationStore::default();
        let token = store.prepare(request.clone(), &cap).unwrap();
        store
            .pending
            .lock()
            .unwrap()
            .get_mut(&token)
            .unwrap()
            .expires = Instant::now();
        assert!(matches!(
            store
                .execute(&token, &request, &cap, |_, _| async { panic!("expired") })
                .await,
            Err(WriteFailure::Rejected(_))
        ));
    }
}
