//! `model_client` module, Rust half: talks to local model servers over the OpenAI-compatible API.
//!
//! Works with any server that speaks that API: Ollama, LM Studio, llama.cpp server, vLLM.
//! Three calls, each a Tauri command:
//! - `model_list`: which models an endpoint offers (`GET /v1/models`).
//! - `model_chat`: a chat answer, for the mentor and planner (`POST /v1/chat/completions`).
//! - `model_complete_code`: fill in code between a prefix and a suffix, for ghost text
//!   (`POST /v1/completions` with a `suffix`, known as fill-in-the-middle).
//!
//! The UI says which endpoint and model to use on every call, so this file holds no state.
//! Full module docs: src/modules/model_settings/README.md. All reqwest calls are in this file.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

/// How long a chat answer may take. Large models on a GPU box can need a while to load.
const CHAT_TIMEOUT: Duration = Duration::from_secs(180);
/// How long a code completion may take. Ghost text that arrives later than this is useless.
const COMPLETION_TIMEOUT: Duration = Duration::from_secs(20);
/// How long listing models may take before we call the endpoint offline.
const LIST_TIMEOUT: Duration = Duration::from_secs(4);

/// One message in a chat, as the OpenAI-compatible API expects it.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    /// "system", "user" or "assistant".
    pub role: String,
    pub content: String,
}

/// What a model call returns to the UI.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelReply {
    /// The answer text. Can be empty if a thinking model ran out of tokens while thinking.
    pub text: String,
    /// The model's thinking, for models that send it separately (some Gemma and Qwen models).
    pub reasoning: String,
    /// How long the call took, in milliseconds. Shown as the speed of the model.
    pub millis: u64,
}

/// Lists the model ids an endpoint offers, for example `["qwen2.5-coder:1.5b"]`.
///
/// `base_url` is what the person typed, such as `http://localhost:11434` or `.../v1`.
/// Errors: the server is unreachable, slow, or answers with something unexpected.
#[tauri::command]
pub async fn model_list(base_url: String, api_key: Option<String>) -> Result<Vec<String>, String> {
    let url = endpoint_url(&base_url, "models");
    let body = send(reqwest::Client::new().get(&url), api_key, LIST_TIMEOUT).await?;
    parse_model_list(&body)
}

/// Asks `model` for a chat answer to `messages`, using at most `max_tokens` tokens.
///
/// Errors: the server is unreachable, times out, or reports an error (such as an unknown model).
#[tauri::command]
pub async fn model_chat(
    base_url: String,
    api_key: Option<String>,
    model: String,
    messages: Vec<ChatMessage>,
    max_tokens: u32,
) -> Result<ModelReply, String> {
    let url = endpoint_url(&base_url, "chat/completions");
    let request = json!({ "model": model, "messages": messages, "max_tokens": max_tokens, "temperature": 0.3 });
    let started = Instant::now();
    let body = send(reqwest::Client::new().post(&url).json(&request), api_key, CHAT_TIMEOUT).await?;
    let (text, reasoning) = parse_chat_reply(&body)?;
    Ok(ModelReply { text, reasoning, millis: elapsed_millis(started) })
}

/// Asks `model` for the code that belongs between `prefix` (code before the cursor) and
/// `suffix` (code after it). Used for ghost text.
///
/// Low temperature keeps suggestions predictable, which matters more than variety here.
/// Errors: as for `model_chat`; also when the model does not support fill-in-the-middle.
#[tauri::command]
pub async fn model_complete_code(
    base_url: String,
    api_key: Option<String>,
    model: String,
    prefix: String,
    suffix: String,
    max_tokens: u32,
) -> Result<ModelReply, String> {
    let url = endpoint_url(&base_url, "completions");
    let request = json!({
        "model": model, "prompt": prefix, "suffix": suffix,
        "max_tokens": max_tokens, "temperature": 0.1,
    });
    let started = Instant::now();
    let body = send(reqwest::Client::new().post(&url).json(&request), api_key, COMPLETION_TIMEOUT).await?;
    let text = parse_completion_reply(&body)?;
    Ok(ModelReply { text, reasoning: String::new(), millis: elapsed_millis(started) })
}

/// Sends a request and returns the response body as JSON, turning every failure into a
/// readable message. Adds the API key as a Bearer token when one is set.
async fn send(request: reqwest::RequestBuilder, api_key: Option<String>, timeout: Duration) -> Result<Value, String> {
    let request = match api_key.filter(|key| !key.trim().is_empty()) {
        Some(key) => request.bearer_auth(key.trim()),
        None => request,
    };
    let response = request.timeout(timeout).send().await.map_err(describe_network_error)?;
    let status = response.status();
    let body: Value = response.json().await.map_err(|e| format!("The server sent something that is not JSON: {e}"))?;
    if !status.is_success() {
        return Err(format!("The server said {status}: {}", error_message(&body)));
    }
    Ok(body)
}

/// Turns a low-level network error into a sentence a learner can act on.
fn describe_network_error(error: reqwest::Error) -> String {
    if error.is_timeout() {
        "The model server took too long to answer.".to_string()
    } else if error.is_connect() {
        "Cannot reach the model server. Is it running, and is the address right?".to_string()
    } else {
        format!("Request to the model server failed: {error}")
    }
}

/// Builds the full URL for an API path. Accepts a base with or without `/v1` and a trailing `/`,
/// because people type it all three ways.
fn endpoint_url(base_url: &str, path: &str) -> String {
    let base = base_url.trim().trim_end_matches('/');
    let base = base.strip_suffix("/v1").unwrap_or(base);
    format!("{base}/v1/{path}")
}

/// Reads the model ids out of a `/v1/models` answer: `{"data": [{"id": "..."}, ...]}`.
fn parse_model_list(body: &Value) -> Result<Vec<String>, String> {
    let items = body["data"].as_array().ok_or("The server's model list was not in the expected format.")?;
    let mut ids: Vec<String> = items.iter().filter_map(|m| m["id"].as_str().map(str::to_string)).collect();
    ids.sort();
    Ok(ids)
}

/// Reads the answer and any separate thinking text out of a chat answer.
/// Ollama calls the thinking field `reasoning`; LM Studio and others call it `reasoning_content`.
fn parse_chat_reply(body: &Value) -> Result<(String, String), String> {
    let message = &body["choices"][0]["message"];
    if message.is_null() {
        return Err("The model's answer was not in the expected format.".to_string());
    }
    let text = message["content"].as_str().unwrap_or("").to_string();
    let reasoning = message["reasoning"]
        .as_str()
        .or_else(|| message["reasoning_content"].as_str())
        .unwrap_or("")
        .to_string();
    Ok((text, reasoning))
}

/// Reads the generated text out of a `/v1/completions` answer.
fn parse_completion_reply(body: &Value) -> Result<String, String> {
    body["choices"][0]["text"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| "The model's completion was not in the expected format.".to_string())
}

/// Finds the most useful error text in an error response. Servers put it in different places.
fn error_message(body: &Value) -> String {
    body["error"]["message"]
        .as_str()
        .or_else(|| body["error"].as_str())
        .map(str::to_string)
        .unwrap_or_else(|| body.to_string())
}

/// Milliseconds since `started`, for showing how fast a model is.
fn elapsed_millis(started: Instant) -> u64 {
    started.elapsed().as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn endpoint_url_accepts_every_way_of_typing_the_base() {
        let expected = "http://localhost:11434/v1/models";
        assert_eq!(endpoint_url("http://localhost:11434", "models"), expected);
        assert_eq!(endpoint_url("http://localhost:11434/", "models"), expected);
        assert_eq!(endpoint_url("http://localhost:11434/v1", "models"), expected);
        assert_eq!(endpoint_url(" http://localhost:11434/v1/ ", "models"), expected);
    }

    #[test]
    fn model_list_is_sorted_ids() {
        let body = json!({ "data": [{ "id": "b-model" }, { "id": "a-model" }] });
        assert_eq!(parse_model_list(&body).unwrap(), vec!["a-model", "b-model"]);
    }

    #[test]
    fn chat_reply_reads_thinking_from_either_field_name() {
        let ollama = json!({ "choices": [{ "message": { "content": "Hi", "reasoning": "think" } }] });
        let lm_studio = json!({ "choices": [{ "message": { "content": "Hi", "reasoning_content": "think" } }] });
        assert_eq!(parse_chat_reply(&ollama).unwrap(), ("Hi".to_string(), "think".to_string()));
        assert_eq!(parse_chat_reply(&lm_studio).unwrap(), ("Hi".to_string(), "think".to_string()));
    }

    #[test]
    fn completion_reply_reads_the_text() {
        let body = json!({ "choices": [{ "text": "return a + b" }] });
        assert_eq!(parse_completion_reply(&body).unwrap(), "return a + b");
    }

    #[test]
    fn error_message_finds_nested_or_flat_errors() {
        assert_eq!(error_message(&json!({ "error": { "message": "model not found" } })), "model not found");
        assert_eq!(error_message(&json!({ "error": "bad request" })), "bad request");
    }
}
