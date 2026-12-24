//! `model_client` module, Rust half: talks to model servers over the OpenAI-compatible API.
//!
//! Works with any server that speaks that API: Ollama, LM Studio, llama.cpp server, vLLM.
//! Three calls, each a Tauri command:
//! - `model_list`: which models an endpoint offers (`GET /v1/models`).
//! - `model_chat`: a whole chat answer at once, for short jobs like hints and role tests
//!   (`POST /v1/chat/completions`). Long answers stream instead: see `model_stream.rs`.
//! - `model_complete_code`: fill in code between a prefix and a suffix, for ghost text
//!   (`POST /v1/completions` with a `suffix`, known as fill-in-the-middle).
//!
//! It also holds the small HTTP helpers the other model files share (`send`, `endpoint_url`,
//! `server_root`). The UI says which endpoint and model to use on every call, so nothing here
//! keeps state. Full module docs: src/modules/model_settings/README.md.

use crate::{cloud, cloud_key};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::{Duration, Instant};

/// How long a chat answer may take. Large models on a GPU box can need a while to load.
pub(crate) const CHAT_TIMEOUT: Duration = Duration::from_secs(300);
/// How long a code completion may take. Ghost text that arrives later than this is useless.
const COMPLETION_TIMEOUT: Duration = Duration::from_secs(20);
/// How long listing models may take before we call the endpoint offline.
pub(crate) const LIST_TIMEOUT: Duration = Duration::from_secs(4);

/// One message in a chat, as the OpenAI-compatible API expects it.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    /// "system", "user" or "assistant".
    pub role: String,
    pub content: String,
}

/// How a chat answer should be produced. Set per role on the Models screen.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatOptions {
    /// Longest answer allowed, in tokens (roughly ¾ of a word each). Thinking counts too.
    pub max_tokens: u32,
    /// 0 gives the same, safest answer each time; higher values vary more. None: server default.
    pub temperature: Option<f32>,
    /// How hard a thinking model thinks: "none" turns thinking off, then "low", "medium",
    /// "high". None leaves it to the model. Ollama and LM Studio both accept this field.
    pub reasoning_effort: Option<String>,
    /// JSON mode: when set, the server must answer with JSON that fits this schema. Sent as
    /// `response_format` (see `chat_request_body`). None: a free text answer.
    #[serde(default)]
    pub json_schema: Option<JsonSchema>,
}

/// The shape a JSON answer must have, as the OpenAI-compatible `response_format` names it.
///
/// Why a schema and not plain `{"type": "json_object"}`: Ollama accepts both, but LM Studio
/// only accepts `json_schema`, so the schema form is the one that works on every server we use.
/// The server turns the schema into a grammar, so a small model cannot write prose, code
/// fences or a broken bracket (tested on Ollama 0.40 on 2026-11-29).
#[derive(Debug, Clone, Deserialize)]
pub struct JsonSchema {
    /// A short name for the shape, for example "hint_ladder". Letters, digits, `_` and `-`.
    pub name: String,
    /// A JSON Schema object, written in src/modules/prompts/schemas.ts.
    pub schema: Value,
}

impl ChatOptions {
    /// The same options without a thinking level, for a model that cannot think.
    pub(crate) fn without_thinking(&self) -> ChatOptions {
        ChatOptions { reasoning_effort: None, ..self.clone() }
    }
}

/// True when the server turned a request down only because of the thinking level: its model cannot
/// think, or (on OpenRouter) cannot stop thinking. Leaving the level out works for both.
///
/// Ollama answers 400 `"qwen2.5:3b" does not support thinking` when any thinking level is asked
/// of such a model. The Planner asks for "medium" by default, so without a second try no
/// planning worked with Qwen 2.5, Gemma 3 or Llama 3. Asking again without a level is simpler
/// than knowing beforehand: not every server says which of its models can think.
pub(crate) fn refuses_thinking(error: &str) -> bool {
    error.contains("does not support thinking") || error.contains("easoning is mandatory")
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
    /// Why the answer ended: "stop" (finished), "length" (hit max tokens), "cancelled", or "".
    pub finish: String,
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

/// Asks `model` for a whole chat answer to `messages`, shaped by `options`.
///
/// Errors: the server is unreachable, times out, or reports an error (such as an unknown model).
#[tauri::command]
pub async fn model_chat(
    base_url: String,
    api_key: Option<String>,
    model: String,
    messages: Vec<ChatMessage>,
    options: ChatOptions,
) -> Result<ModelReply, String> {
    let url = endpoint_url(&base_url, "chat/completions");
    let started = Instant::now();
    let ask = |options: &ChatOptions| {
        let request = chat_request_body(&model, &messages, options, false);
        send(reqwest::Client::new().post(&url).json(&request), api_key.clone(), CHAT_TIMEOUT)
    };
    let mut options = options;
    let mut result = ask(&options).await;
    if result.as_ref().is_err_and(|error| refuses_thinking(error)) {
        options = options.without_thinking();
        result = ask(&options).await;
    }
    // A server without JSON mode rejects the request; ask again without it (the app's JSON
    // readers still cope with a free text answer). See `rejected_json_mode`.
    if rejected_json_mode(&options, &result) {
        result = ask(&without_json(&options)).await;
    }
    let (text, reasoning, finish) = parse_chat_reply(&result?)?;
    Ok(ModelReply { text, reasoning, millis: elapsed_millis(started), finish })
}

/// Asks `model` for the code that belongs between `prefix` (code before the cursor) and
/// `suffix` (code after it). Used for ghost text.
///
/// Low temperature keeps suggestions predictable, which matters more than variety here.
/// Note: LM Studio ignores `suffix` and just continues the prefix; Ollama supports it.
/// Errors: as for `model_chat`.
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
    let finish = body["choices"][0]["finish_reason"].as_str().unwrap_or("").to_string();
    Ok(ModelReply { text, reasoning: String::new(), millis: elapsed_millis(started), finish })
}

/// Builds the JSON body for a chat request. Shared with streaming (`model_stream.rs`).
/// Optional settings are only sent when set, so servers use their own defaults otherwise.
pub(crate) fn chat_request_body(model: &str, messages: &[ChatMessage], options: &ChatOptions, stream: bool) -> Value {
    let mut body = json!({ "model": model, "messages": messages, "max_tokens": options.max_tokens, "stream": stream });
    if let Some(temperature) = options.temperature {
        body["temperature"] = json!(temperature);
    }
    if let Some(effort) = options.reasoning_effort.as_deref().filter(|e| !e.is_empty()) {
        body["reasoning_effort"] = json!(effort);
    }
    if let Some(shape) = &options.json_schema {
        body["response_format"] = json!({
            "type": "json_schema",
            "json_schema": { "name": shape.name, "strict": true, "schema": shape.schema },
        });
    }
    body
}

/// True when a request asked for JSON mode and the server turned the request down (a 4xx
/// answer). Older servers, and some OpenAI-compatible ones, do not know `response_format`.
/// Network errors and 5xx answers are not retried: without JSON mode they would fail too.
pub(crate) fn rejected_json_mode<T>(options: &ChatOptions, result: &Result<T, String>) -> bool {
    options.json_schema.is_some() && matches!(result, Err(message) if message.starts_with("The server said 4"))
}

/// The same options with JSON mode switched off, for the retry after `rejected_json_mode`.
pub(crate) fn without_json(options: &ChatOptions) -> ChatOptions {
    ChatOptions { json_schema: None, ..options.clone() }
}

/// Adds the API key (when set) and a timeout to a request, then sends it. The timeout covers
/// the whole exchange, body included. Every failure becomes a readable message.
pub(crate) async fn send_raw(
    request: reqwest::RequestBuilder,
    api_key: Option<String>,
    timeout: Duration,
) -> Result<reqwest::Response, String> {
    send_with_key(request.timeout(timeout), api_key).await
}

/// Adds the API key (when set) to a request and sends it (a request to OpenRouter must first pass
/// the rules in cloud.rs), with no limit on the whole exchange:
/// only the client's own limits apply. Streamed answers use this (see model_stream.rs), because
/// an answer that keeps coming may take longer than any fixed limit.
/// Every failure becomes a readable message.
pub(crate) async fn send_with_key(request: reqwest::RequestBuilder, api_key: Option<String>) -> Result<reqwest::Response, String> {
    let request = match api_key.filter(|key| !key.trim().is_empty()) {
        Some(key) => request.bearer_auth(key.trim()),
        None => request,
    };
    let (client, request) = request.build_split();
    let mut request = request.map_err(describe_network_error)?;
    // The gate to the internet: every model request passes here. See cloud.rs for the rules.
    let to_cloud = cloud::apply_rules(&mut request, cloud_key::load)?;
    let response = client.execute(request).await.map_err(describe_network_error)?;
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    // Read the error body for a useful message; it may or may not be JSON.
    let text = response.text().await.unwrap_or_default();
    let message = serde_json::from_str::<Value>(&text).map(|v| error_message(&v)).unwrap_or(text);
    if let Some(next_step) = to_cloud.then(|| cloud::explain_refusal(status, &message)).flatten() {
        return Err(next_step);
    }
    Err(format!("The server said {status}: {message}"))
}

/// Sends a request and returns the response body as JSON.
pub(crate) async fn send(request: reqwest::RequestBuilder, api_key: Option<String>, timeout: Duration) -> Result<Value, String> {
    let response = send_raw(request, api_key, timeout).await?;
    response.json().await.map_err(|e| format!("The server sent something that is not JSON: {e}"))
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

/// The server's address without any trailing `/` or `/v1`, for example `http://localhost:11434`.
/// Native (non-OpenAI) APIs, like loading models, hang off this root.
pub(crate) fn server_root(base_url: &str) -> String {
    let base = base_url.trim().trim_end_matches('/');
    base.strip_suffix("/v1").unwrap_or(base).to_string()
}

/// Builds the full URL for an OpenAI-compatible API path. Accepts a base with or without `/v1`
/// and a trailing `/`, because people type it all three ways.
pub(crate) fn endpoint_url(base_url: &str, path: &str) -> String {
    format!("{}/v1/{path}", server_root(base_url))
}

/// Reads the model ids out of a `/v1/models` answer: `{"data": [{"id": "..."}, ...]}`.
fn parse_model_list(body: &Value) -> Result<Vec<String>, String> {
    let items = body["data"].as_array().ok_or("The server's model list was not in the expected format.")?;
    let mut ids: Vec<String> = items.iter().filter_map(|m| m["id"].as_str().map(str::to_string)).collect();
    ids.sort();
    Ok(ids)
}

/// Reads the thinking text from a message or a streamed delta.
/// Ollama calls the field `reasoning`; LM Studio and others call it `reasoning_content`.
pub(crate) fn reasoning_of(message: &Value) -> &str {
    message["reasoning"].as_str().or_else(|| message["reasoning_content"].as_str()).unwrap_or("")
}

/// Reads the answer, the thinking, and the finish reason out of a chat answer.
fn parse_chat_reply(body: &Value) -> Result<(String, String, String), String> {
    let choice = &body["choices"][0];
    let message = &choice["message"];
    if message.is_null() {
        return Err("The model's answer was not in the expected format.".to_string());
    }
    let text = message["content"].as_str().unwrap_or("").to_string();
    let finish = choice["finish_reason"].as_str().unwrap_or("").to_string();
    Ok((text, reasoning_of(message).to_string(), finish))
}

/// Reads the generated text out of a `/v1/completions` answer.
fn parse_completion_reply(body: &Value) -> Result<String, String> {
    body["choices"][0]["text"]
        .as_str()
        .map(str::to_string)
        .ok_or_else(|| "The model's completion was not in the expected format.".to_string())
}

/// Finds the most useful error text in an error response. Servers put it in different places.
pub(crate) fn error_message(body: &Value) -> String {
    body["error"]["message"]
        .as_str()
        .or_else(|| body["error"].as_str())
        .map(str::to_string)
        .unwrap_or_else(|| body.to_string())
}

/// Milliseconds since `started`, for showing how fast a model is.
pub(crate) fn elapsed_millis(started: Instant) -> u64 {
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
        let ollama = json!({ "choices": [{ "message": { "content": "Hi", "reasoning": "think" }, "finish_reason": "stop" }] });
        let lm_studio = json!({ "choices": [{ "message": { "content": "Hi", "reasoning_content": "think" } }] });
        assert_eq!(parse_chat_reply(&ollama).unwrap(), ("Hi".into(), "think".into(), "stop".into()));
        assert_eq!(parse_chat_reply(&lm_studio).unwrap(), ("Hi".into(), "think".into(), "".into()));
    }

    #[test]
    fn request_body_only_sends_options_that_are_set() {
        let messages = vec![ChatMessage { role: "user".into(), content: "hi".into() }];
        let plain = ChatOptions { max_tokens: 10, temperature: None, reasoning_effort: None, json_schema: None };
        let body = chat_request_body("m", &messages, &plain, false);
        assert!(body.get("temperature").is_none() && body.get("reasoning_effort").is_none() && body.get("response_format").is_none());

        let no_thinking = ChatOptions { max_tokens: 10, temperature: Some(0.2), reasoning_effort: Some("none".into()), json_schema: None };
        let body = chat_request_body("m", &messages, &no_thinking, true);
        assert_eq!(body["reasoning_effort"], "none");
        assert_eq!(body["stream"], true);
    }

    /// A fake server that refuses the first request like Ollama does for a model that cannot
    /// think, answers the second, and sends both request bodies to the returned channel.
    fn server_that_cannot_think() -> (String, std::sync::mpsc::Receiver<String>) {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let (bodies, received) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let refusal = json!({ "error": { "message": "\"m\" does not support thinking" } }).to_string();
            let answer = json!({ "choices": [{ "message": { "content": "Hi" }, "finish_reason": "stop" }] }).to_string();
            for (status, body) in [("400 Bad Request", refusal), ("200 OK", answer)] {
                let (mut socket, _) = listener.accept().unwrap();
                let mut request = String::new();
                // Headers and body may arrive apart; the JSON body ends with "}".
                while !request.ends_with('}') {
                    let mut chunk = [0u8; 8192];
                    let size = socket.read(&mut chunk).unwrap();
                    request.push_str(&String::from_utf8_lossy(&chunk[..size]));
                }
                bodies.send(request).unwrap();
                let head = format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                socket.write_all((head + &body).as_bytes()).unwrap();
            }
        });
        (url, received)
    }

    #[test]
    fn a_model_that_cannot_think_is_asked_again_without_thinking() {
        let (url, received) = server_that_cannot_think();
        let messages = vec![ChatMessage { role: "user".into(), content: "hi".into() }];
        let options = ChatOptions { max_tokens: 10, temperature: Some(0.4), reasoning_effort: Some("medium".into()), json_schema: None };
        let reply = tauri::async_runtime::block_on(model_chat(url, None, "m".into(), messages, options)).unwrap();
        assert_eq!(reply.text, "Hi");
        assert!(received.recv().unwrap().contains("reasoning_effort"));
        let second = received.recv().unwrap();
        assert!(!second.contains("reasoning_effort") && second.contains("temperature"));
    }

    #[test]
    fn a_model_that_must_think_is_also_asked_again_without_a_level() {
        assert!(refuses_thinking("The server said 400 Bad Request: Reasoning is mandatory for this endpoint and cannot be disabled."));
        assert!(!refuses_thinking("The server said 400 Bad Request: model not found"));
    }

    #[test]
    fn json_mode_sends_the_schema_as_response_format() {
        let messages = vec![ChatMessage { role: "user".into(), content: "hi".into() }];
        let schema = json!({ "type": "object", "properties": { "hints": { "type": "array" } }, "required": ["hints"] });
        let options = ChatOptions { max_tokens: 10, temperature: None, reasoning_effort: None, json_schema: Some(JsonSchema { name: "hint_ladder".into(), schema: schema.clone() }) };
        let body = chat_request_body("m", &messages, &options, false);
        assert_eq!(body["response_format"]["type"], "json_schema");
        assert_eq!(body["response_format"]["json_schema"]["name"], "hint_ladder");
        assert_eq!(body["response_format"]["json_schema"]["schema"], schema);
    }

    #[test]
    fn only_a_rejected_json_request_is_asked_again_without_json() {
        let schema = Some(JsonSchema { name: "x".into(), schema: json!({}) });
        let json_on = ChatOptions { max_tokens: 10, temperature: None, reasoning_effort: None, json_schema: schema };
        let json_off = without_json(&json_on);
        let rejected: Result<(), String> = Err("The server said 400 Bad Request: unknown field".into());
        let offline: Result<(), String> = Err("Cannot reach the model server.".into());
        assert!(rejected_json_mode(&json_on, &rejected));
        assert!(!rejected_json_mode(&json_on, &offline));
        assert!(!rejected_json_mode(&json_off, &rejected));
        assert!(json_off.json_schema.is_none());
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
