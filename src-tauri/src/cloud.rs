//! `cloud`, part of the model_settings module: every rule for the one cloud service Huginn can
//! use, OpenRouter. It is off until the person saves a key, and all rules live in this file.
//!
//! Every model request in the app passes `apply_rules` (called by `model_client::send_with_key`),
//! so no feature can reach the cloud in another way. The rules:
//! - https goes to openrouter.ai only, and openrouter.ai is reached over https only.
//! - Only three addresses are used: the model list, the key check and chat answers. Ghost text
//!   (`/completions`) is refused: it would send code at nearly every pause in typing.
//! - Only models whose id ends in ":free" are asked, so a key with credits is never charged.
//! - Every question says `data_collection: "deny"`: providers that may store and train on what
//!   they are sent are skipped.
//! - The key comes from the macOS Keychain (cloud_key.rs), never from the settings file or the UI.
//!
//! Commands: `cloud_key_save`, `cloud_key_delete`. Docs: src/modules/model_settings/README.md.

use crate::cloud_key;
use crate::model_server::ServerModel;
use reqwest::header::{HeaderValue, AUTHORIZATION};
use reqwest::{Request, StatusCode, Url};
use serde_json::{json, Value};
use std::time::Duration;

/// The only internet host model requests may go to.
const CLOUD_HOST: &str = "openrouter.ai";
/// The ending OpenRouter gives the free version of a model.
const FREE_ENDING: &str = ":free";
/// The least room for an answer and its thinking, in tokens. The prompts keep answers short.
const MIN_ANSWER_TOKENS: u64 = 4000;
/// The only paths used on CLOUD_HOST.
const CHAT_PATH: &str = "/api/v1/chat/completions";
const MODELS_PATH: &str = "/api/v1/models";
/// Answers with facts about the key it is sent, or 401 for a wrong one.
const KEY_CHECK_URL: &str = "https://openrouter.ai/api/v1/key";
/// How long the key check may take.
const KEY_CHECK_TIMEOUT: Duration = Duration::from_secs(15);

/// Checks `key` with OpenRouter, then keeps it in the Keychain. This is what turns cloud models on.
///
/// Side effects: one request to openrouter.ai carrying only the key; writes to the Keychain.
/// Errors: OpenRouter refuses the key or can't be reached, or the Keychain can't be written.
#[tauri::command]
pub async fn cloud_key_save(key: String) -> Result<(), String> {
    let key = key.trim();
    if key.is_empty() {
        return Err("Paste your OpenRouter key first.".into());
    }
    let answer = reqwest::Client::new().get(KEY_CHECK_URL).bearer_auth(key).timeout(KEY_CHECK_TIMEOUT).send().await;
    let status = answer.map_err(|_| "Cannot reach OpenRouter. Check your internet connection.".to_string())?.status();
    if !status.is_success() {
        return Err(explain_refusal(status, "").unwrap_or_else(|| format!("OpenRouter could not check the key ({status}). Try again later.")));
    }
    cloud_key::save(key)
}

/// Removes the key from the Keychain. This is what turns cloud models off: without a key every
/// cloud request is refused. Fine to call when there is none.
#[tauri::command]
pub fn cloud_key_delete() -> Result<(), String> {
    cloud_key::delete()
}

/// True when an address the person typed or saved points at the cloud service.
pub(crate) fn is_cloud(base_url: &str) -> bool {
    Url::parse(base_url.trim()).is_ok_and(|url| is_cloud_url(&url))
}

/// True for openrouter.ai and anything under it, however the host is written.
fn is_cloud_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").trim_end_matches('.').to_lowercase();
    host == CLOUD_HOST || host.ends_with(&format!(".{CLOUD_HOST}"))
}

/// Applies the rules in the file header to a request about to be sent. A request to a local
/// server is left as it is. `load_key` reads the saved key (a parameter so tests need no Keychain).
///
/// Returns whether the request goes to the cloud. Errors: the request breaks a rule, or no key is saved.
pub(crate) fn apply_rules(request: &mut Request, load_key: impl FnOnce() -> Result<Option<String>, String>) -> Result<bool, String> {
    let url = request.url();
    if !is_cloud_url(url) {
        if url.scheme() == "https" {
            return Err("Huginn uses https only for OpenRouter. For your own server, use its http:// address.".into());
        }
        return Ok(false);
    }
    if url.scheme() != "https" || url.host_str() != Some(CLOUD_HOST) || url.port().is_some() {
        return Err("OpenRouter's address must be https://openrouter.ai/api/v1.".into());
    }
    match url.path() {
        MODELS_PATH => {}
        CHAT_PATH => protect_question(request)?,
        _ => return Err("Cloud models are only used for the Mentor and the Planner.".into()),
    }
    let key = load_key()?.ok_or("Cloud models are off. Turn them on in Settings › Models.")?;
    let mut value = HeaderValue::from_str(&format!("Bearer {key}")).map_err(|_| "The saved OpenRouter key can't be used. Save it again in Settings › Models.")?;
    value.set_sensitive(true); // Keeps the key out of debug output.
    request.headers_mut().insert(AUTHORIZATION, value);
    Ok(true)
}

/// Refuses a model that isn't free, asks OpenRouter to skip providers that keep the data, and fits
/// the thinking to models that always think.
fn protect_question(request: &mut Request) -> Result<(), String> {
    let bytes = request.body().and_then(|body| body.as_bytes()).unwrap_or_default();
    let mut body: Value = serde_json::from_slice(bytes).map_err(|_| "The question for OpenRouter could not be read.")?;
    if !body["model"].as_str().is_some_and(|model| model.ends_with(FREE_ENDING)) {
        return Err("Only OpenRouter's free models can be used. Choose another in Settings › Models.".into());
    }
    body["provider"] = json!({ "data_collection": "deny" });
    // Half of the free models (7 of 14 on 2026-12-24) refuse "none", and a refused try can count
    // toward the day's limit. OpenRouter turns "minimal" into the lowest level a model has.
    if body["reasoning_effort"] == "none" {
        body["reasoning_effort"] = json!("minimal");
    }
    // Thinking counts toward the length, so a hint's 700 tokens could end before its first word.
    if body["max_tokens"].as_u64().is_some_and(|tokens| tokens < MIN_ANSWER_TOKENS) {
        body["max_tokens"] = json!(MIN_ANSWER_TOKENS);
    }
    *request.body_mut() = Some(body.to_string().into());
    Ok(())
}

/// Turns OpenRouter's refusals into a next step, or None for any other answer.
///
/// None of these gets better by asking again with other options, so the text must not start with
/// "The server said 4", which `model_client::rejected_json_mode` takes as a reason to retry.
pub(crate) fn explain_refusal(status: StatusCode, message: &str) -> Option<String> {
    let next_step = match status.as_u16() {
        401 => "OpenRouter didn't accept the key. Turn cloud models off and on again in Settings › Models with a new key.",
        402 => "OpenRouter says the account's balance is below zero, which also blocks free models.",
        403 => "OpenRouter refused this question.",
        404 => "No provider offers this model for free without keeping your code. Choose another model in Settings › Models.",
        429 => "OpenRouter's free limit is reached for now. Wait a minute; if today's questions are used up, use a local model until tomorrow.",
        _ => return None,
    };
    Some(if message.is_empty() { next_step.to_string() } else { format!("{next_step} (OpenRouter: {message})") })
}

/// Reads OpenRouter's model list down to what Huginn may use: free models that answer in text,
/// sorted by name. Errors: the list is not in the expected format.
pub(crate) fn parse_free_models(body: &Value) -> Result<Vec<ServerModel>, String> {
    let items = body["data"].as_array().ok_or("OpenRouter's model list was not in the expected format.")?;
    let mut models: Vec<ServerModel> = items
        .iter()
        .filter(|m| writes_only_text(m))
        .filter_map(|m| m["id"].as_str().filter(|id| id.ends_with(FREE_ENDING)).map(|id| (id, m["context_length"].as_u64())))
        .map(|(id, context)| ServerModel {
            id: id.to_string(),
            loaded: true,
            size_bytes: None,
            kind: "llm".into(),
            thinking_options: vec![],
            max_context: context,
            loaded_context: context,
        })
        .collect();
    models.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(models)
}

/// False for models that also make pictures or sound. A list without this fact is trusted.
fn writes_only_text(model: &Value) -> bool {
    model["architecture"]["output_modalities"].as_array().is_none_or(|kinds| kinds.iter().all(|kind| kind == "text"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A POST with a JSON body, as the model calls build it.
    fn post(url: &str, body: Value) -> Request {
        reqwest::Client::new().post(url).bearer_auth("from-the-settings-file").json(&body).build().unwrap()
    }
    fn key() -> Result<Option<String>, String> {
        Ok(Some("sk-or-saved".into()))
    }
    fn body_of(request: &Request) -> Value {
        serde_json::from_slice(request.body().unwrap().as_bytes().unwrap()).unwrap()
    }

    #[test]
    fn a_cloud_question_uses_the_saved_key_and_refuses_data_collection() {
        let mut request = post("https://openrouter.ai/api/v1/chat/completions", json!({ "model": "a/b:free", "messages": [], "provider": { "data_collection": "allow" } }));
        assert_eq!(apply_rules(&mut request, key), Ok(true));
        assert_eq!(request.headers().get_all(AUTHORIZATION).iter().collect::<Vec<_>>(), vec!["Bearer sk-or-saved"]);
        assert_eq!(body_of(&request)["provider"], json!({ "data_collection": "deny" }));
        assert_eq!(body_of(&request)["model"], "a/b:free");
    }

    #[test]
    fn a_model_that_always_thinks_is_asked_once_with_room_to_answer() {
        let mut request = post("https://openrouter.ai/api/v1/chat/completions", json!({ "model": "a/b:free", "reasoning_effort": "none", "max_tokens": 700 }));
        apply_rules(&mut request, key).unwrap();
        assert_eq!((&body_of(&request)["reasoning_effort"], &body_of(&request)["max_tokens"]), (&json!("minimal"), &json!(4000)));
        let mut planner = post("https://openrouter.ai/api/v1/chat/completions", json!({ "model": "a/b:free", "reasoning_effort": "medium", "max_tokens": 6000 }));
        apply_rules(&mut planner, key).unwrap();
        assert_eq!((&body_of(&planner)["reasoning_effort"], &body_of(&planner)["max_tokens"]), (&json!("medium"), &json!(6000)));
    }

    #[test]
    fn nothing_is_sent_without_a_key_or_to_a_paid_model_or_for_ghost_text() {
        let chat = "https://openrouter.ai/api/v1/chat/completions";
        assert!(apply_rules(&mut post(chat, json!({ "model": "a/b:free" })), || Ok(None)).unwrap_err().contains("off"));
        assert!(apply_rules(&mut post(chat, json!({ "model": "a/b" })), key).unwrap_err().contains("free"));
        assert!(apply_rules(&mut post("https://openrouter.ai/api/v1/completions", json!({ "model": "a/b:free" })), key).is_err());
    }

    #[test]
    fn only_the_real_address_counts_and_only_over_https() {
        let question = json!({ "model": "a/b:free" });
        for url in ["http://openrouter.ai/api/v1/chat/completions", "https://eu.openrouter.ai/api/v1/chat/completions", "https://openrouter.ai:8443/api/v1/chat/completions", "https://openrouter.ai./api/v1/chat/completions", "https://api.example.com/v1/chat/completions"] {
            assert!(apply_rules(&mut post(url, question.clone()), key).is_err(), "{url}");
        }
    }

    #[test]
    fn a_local_question_is_left_alone() {
        let mut request = post("http://localhost:11434/v1/chat/completions", json!({ "model": "qwen" }));
        assert_eq!(apply_rules(&mut request, || panic!("a local call must not read the cloud key")), Ok(false));
        assert_eq!(request.headers()[AUTHORIZATION], "Bearer from-the-settings-file");
        assert_eq!(body_of(&request), json!({ "model": "qwen" }));
    }

    #[test]
    fn only_free_text_models_are_listed() {
        let body = json!({ "data": [
            { "id": "z/coder:free", "context_length": 262144, "architecture": { "output_modalities": ["text"] } },
            { "id": "a/paid", "context_length": 1000 },
            { "id": "a/painter:free", "architecture": { "output_modalities": ["image", "text"] } },
            { "id": "a/chat:free", "context_length": 32768 },
        ]});
        let models = parse_free_models(&body).unwrap();
        assert_eq!(models.iter().map(|m| (m.id.as_str(), m.loaded_context)).collect::<Vec<_>>(), vec![("a/chat:free", Some(32768)), ("z/coder:free", Some(262144))]);
    }

    #[test]
    fn a_refusal_says_what_to_do_and_is_not_asked_again() {
        let limit = explain_refusal(StatusCode::TOO_MANY_REQUESTS, "free-models-per-day").unwrap();
        assert!(limit.contains("free-models-per-day") && !limit.starts_with("The server said 4"));
        assert!(explain_refusal(StatusCode::BAD_REQUEST, "bad").is_none());
    }
}
