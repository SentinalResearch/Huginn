//! `model_stream`, part of the model_settings module: streams a chat answer word by word.
//!
//! Why stream: a big model can take many seconds to answer. Showing words as they arrive, with
//! a progress bar, feels much faster than a blank wait, and lets the person press Stop.
//!
//! How it works:
//! 1. `model_chat_stream` sends the chat request with `"stream": true`.
//! 2. The server answers with Server-Sent Events: lines like `data: {...json...}`, one per few
//!    words, ending with `data: [DONE]`.
//! 3. For each piece we emit a `model-stream` event to the UI, tagged with the request id the
//!    UI chose, so several answers can stream at once without mixing.
//! 4. `model_cancel` sets a flag; the loop sees it, stops reading, and drops the connection,
//!    which tells the server to stop generating.
//!
//! Full module docs: src/modules/model_settings/README.md.

use crate::model_client::{chat_request_body, elapsed_millis, endpoint_url, reasoning_of, send_raw, ChatMessage, ChatOptions, ModelReply, CHAT_TIMEOUT};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tauri::{AppHandle, Emitter, State};

/// Name of the event that carries streamed pieces to the UI. The UI listens for this exact name.
pub const STREAM_EVENT: &str = "model-stream";

/// A "stop" flag for each answer that is streaming now, by request id.
#[derive(Default)]
pub struct StreamCancels {
    flags: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

/// One streamed piece, as the UI receives it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StreamEvent {
    /// The id the UI gave this request.
    pub request_id: String,
    /// "reasoning" (thinking text) or "text" (answer text).
    pub kind: &'static str,
    /// The new text since the last event.
    pub text: String,
}

/// Streams a chat answer, emitting `STREAM_EVENT`s as it goes, and returns the whole reply at
/// the end. If the person presses Stop, returns what arrived so far with `finish: "cancelled"`.
///
/// Errors: the server is unreachable, rejects the request, or the connection breaks.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // Each argument is one plain value from the UI; a struct would only hide them.
pub async fn model_chat_stream(
    app: AppHandle,
    cancels: State<'_, StreamCancels>,
    request_id: String,
    base_url: String,
    api_key: Option<String>,
    model: String,
    messages: Vec<ChatMessage>,
    options: ChatOptions,
) -> Result<ModelReply, String> {
    let stop = Arc::new(AtomicBool::new(false));
    lock(&cancels)?.insert(request_id.clone(), stop.clone());
    let result = stream_answer(&app, &request_id, &stop, &base_url, api_key, &model, &messages, &options).await;
    lock(&cancels)?.remove(&request_id);
    result
}

/// Asks the stream with `request_id` to stop. Stopping one that already finished is fine.
#[tauri::command]
pub fn model_cancel(cancels: State<'_, StreamCancels>, request_id: String) -> Result<(), String> {
    if let Some(flag) = lock(&cancels)?.get(&request_id) {
        flag.store(true, Ordering::SeqCst);
    }
    Ok(())
}

/// The streaming loop itself: read chunks, split them into events, forward each piece.
#[allow(clippy::too_many_arguments)]
async fn stream_answer(
    app: &AppHandle,
    request_id: &str,
    stop: &AtomicBool,
    base_url: &str,
    api_key: Option<String>,
    model: &str,
    messages: &[ChatMessage],
    options: &ChatOptions,
) -> Result<ModelReply, String> {
    let started = Instant::now();
    let body = chat_request_body(model, messages, options, true);
    let request = reqwest::Client::new().post(endpoint_url(base_url, "chat/completions")).json(&body);
    let mut response = send_raw(request, api_key, CHAT_TIMEOUT).await?;

    let mut reply = ModelReply { text: String::new(), reasoning: String::new(), millis: 0, finish: String::new() };
    // Bytes received but not yet split into complete lines.
    let mut pending = String::new();

    loop {
        if stop.load(Ordering::SeqCst) {
            reply.finish = "cancelled".to_string();
            break; // Dropping `response` closes the connection, so the server stops too.
        }
        let chunk = match response.chunk().await {
            Ok(Some(chunk)) => chunk,
            Ok(None) => break, // The server closed the stream: the answer is complete.
            Err(error) => return Err(format!("The answer stopped early: {error}")),
        };
        pending.push_str(&String::from_utf8_lossy(&chunk));
        for data in take_sse_data(&mut pending) {
            if data == "[DONE]" {
                continue;
            }
            let Ok(json) = serde_json::from_str::<Value>(&data) else { continue };
            let piece = parse_delta(&json);
            if !piece.finish.is_empty() {
                reply.finish = piece.finish;
            }
            forward(app, request_id, "reasoning", piece.reasoning, &mut reply.reasoning);
            forward(app, request_id, "text", piece.text, &mut reply.text);
        }
    }
    reply.millis = elapsed_millis(started);
    Ok(reply)
}

/// Sends one non-empty piece to the UI and adds it to the full reply.
fn forward(app: &AppHandle, request_id: &str, kind: &'static str, text: String, total: &mut String) {
    if text.is_empty() {
        return;
    }
    total.push_str(&text);
    let _ = app.emit(STREAM_EVENT, StreamEvent { request_id: request_id.to_string(), kind, text });
}

/// Locks the stop-flag map, turning a poisoned lock into a readable error.
fn lock(cancels: &StreamCancels) -> Result<std::sync::MutexGuard<'_, HashMap<String, Arc<AtomicBool>>>, String> {
    cancels.flags.lock().map_err(|_| "Model stream state is broken".to_string())
}

/// Removes every complete line from `pending` and returns the payloads of its `data:` lines.
/// An unfinished last line stays in `pending` until the rest of it arrives.
fn take_sse_data(pending: &mut String) -> Vec<String> {
    let Some(last_newline) = pending.rfind('\n') else { return Vec::new() };
    let complete: String = pending.drain(..=last_newline).collect();
    complete
        .lines()
        .filter_map(|line| line.trim().strip_prefix("data:"))
        .map(|data| data.trim().to_string())
        .filter(|data| !data.is_empty())
        .collect()
}

/// The parts of one streamed JSON event that we use.
#[derive(Debug, PartialEq)]
struct Delta {
    reasoning: String,
    text: String,
    finish: String,
}

/// Reads the new thinking text, answer text and finish reason out of one streamed event.
fn parse_delta(json: &Value) -> Delta {
    let choice = &json["choices"][0];
    let delta = &choice["delta"];
    Delta {
        reasoning: reasoning_of(delta).to_string(),
        text: delta["content"].as_str().unwrap_or("").to_string(),
        finish: choice["finish_reason"].as_str().unwrap_or("").to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn complete_lines_are_taken_and_a_partial_line_waits() {
        let mut pending = "data: {\"a\":1}\n\ndata: [DONE]\ndata: {\"b\"".to_string();
        assert_eq!(take_sse_data(&mut pending), vec!["{\"a\":1}", "[DONE]"]);
        assert_eq!(pending, "data: {\"b\"");
    }

    #[test]
    fn nothing_is_taken_before_a_line_ends() {
        let mut pending = "data: {\"a\"".to_string();
        assert!(take_sse_data(&mut pending).is_empty());
    }

    #[test]
    fn deltas_carry_thinking_answer_and_finish() {
        let lm_studio = json!({ "choices": [{ "delta": { "reasoning_content": "hmm" }, "finish_reason": null }] });
        assert_eq!(parse_delta(&lm_studio), Delta { reasoning: "hmm".into(), text: "".into(), finish: "".into() });

        let ollama_end = json!({ "choices": [{ "delta": { "content": "Hi" }, "finish_reason": "length" }] });
        assert_eq!(parse_delta(&ollama_end), Delta { reasoning: "".into(), text: "Hi".into(), finish: "length".into() });
    }
}
