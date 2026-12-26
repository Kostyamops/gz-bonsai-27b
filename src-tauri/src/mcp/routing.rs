use serde::Deserialize;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Itmo,
    Calendar,
    Notion,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionArgs {
    pub period: Option<String>,
    pub query: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ActionChoice {
    pub action: String,
    pub args: ActionArgs,
}

pub fn validate_choice(
    raw: &str,
    allowed: &[Provider],
) -> Result<Option<(Provider, ActionArgs)>, String> {
    if raw.len() > 2048 || allowed.len() > 3 {
        return Err("Invalid routing response".into());
    }
    let choice: ActionChoice = serde_json::from_str(raw).map_err(|_| "Invalid routing response")?;
    if choice.action == "none" {
        if choice.args.period.is_some() || choice.args.query.is_some() {
            return Err("Invalid empty action".into());
        }
        return Ok(None);
    }
    let provider = match choice.action.as_str() {
        "itmo" => Provider::Itmo,
        "calendar" => Provider::Calendar,
        "notion" => Provider::Notion,
        _ => return Err("Action is not permitted".into()),
    };
    if !allowed.contains(&provider) {
        return Err("Action is not permitted".into());
    }
    if choice
        .args
        .period
        .as_deref()
        .is_some_and(|p| !["today", "tomorrow", "week"].contains(&p))
        || choice.args.query.as_ref().is_some_and(|q| {
            provider != Provider::Notion
                || q.chars().count() > 256
                || q.chars().any(char::is_control)
        })
        || (provider == Provider::Notion && choice.args.period.is_some())
    {
        return Err("Invalid action arguments".into());
    }
    Ok(Some((provider, choice.args)))
}
