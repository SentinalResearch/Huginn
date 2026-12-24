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
//! 4. `model_cancel` sets a flag. The loop checks it every STOP_CHECK_EVERY, even while the
//!    server is still silent (loading the model or reading a long prompt), then drops the
//!    connection, which tells the server to stop generating.
//!
//! Time limits: an answer may stream for as long as words keep coming. Only silence ends it: no
//! bytes for SILENCE_LIMIT. (A limit on the whole answer used to cut long thinking answers off
//! mid-stream with the unhelpful "error decoding response body".)
//!
//! Full module docs: src/modules/model_settings/README.md.

use crate::model_client::{
    chat_request_body, elapsed_millis, endpoint_url, error_message, reasoning_of, refuses_thinking, rejected_json_mode, send_with_key, without_json, ChatMessage, ChatOptions, ModelReply, CHAT_TIMEOUT,
};
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, State};

/// Name of the event that carries streamed pieces to the UI. The UI listens for this exact name.
pub const STREAM_EVENT: &str = "model-stream";

/// The longest the server may send nothing before the answer counts as lost. Loading a big model
/// and reading a long prompt can take minutes before the first word, so this matches the
/// non-streamed limit, but it restarts with every piece that arrives.
const SILENCE_LIMIT: Duration = CHAT_TIMEOUT;

/// How long connecting to the server may take. Servers are on this Mac or the local network.
const CONNECT_LIMIT: Duration = Duration::from_secs(10);

/// How often the Stop flag is checked while waiting for the server. Short enough to feel instant.
const STOP_CHECK_EVERY: Duration = Duration::from_millis(200);

/// A "stop" flag for each answer that is streaming now, by request id.
/// Also holds the flags of model downloads (`model_pull.rs`), so `model_cancel` stops those too.
#[derive(Default)]
pub struct StreamCancels {
    flags: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl StreamCancels {
    /// Registers a new stop flag for `request_id` and returns it. Used by `model_pull.rs`.
    /// Errors: the shared state is broken (a thread panicked while holding it).
    pub(crate) fn register(&self, request_id: &str) -> Result<Arc<AtomicBool>, String> {
        let stop = Arc::new(AtomicBool::new(false));
        lock(self)?.insert(request_id.to_string(), stop.clone());
        Ok(stop)
    }

    /// Forgets the stop flag of a finished request. Never fails: a broken state is left alone.
    pub(crate) fn forget(&self, request_id: &str) {
        if let Ok(mut flags) = lock(self) {
            flags.remove(request_id);
        }
    }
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
    let mut result = stream_answer(&app, &request_id, &stop, &base_url, api_key.clone(), &model, &messages, &options).await;
    // A server without JSON mode turns the request down before any word streams, so asking
    // again without it is safe (see `rejected_json_mode` in model_client.rs).
    if rejected_json_mode(&options, &result) {
        result = stream_answer(&app, &request_id, &stop, &base_url, api_key, &model, &messages, &without_json(&options)).await;
    }
    lock(&cancels)?.remove(&request_id);
    result
}

/// Asks the stream (or model download, see model_pull.rs) with `request_id` to stop. Stopping
/// one that already finished is fine.
#[tauri::command]
pub fn model_cancel(cancels: State<'_, StreamCancels>, request_id: String) -> Result<(), String> {
    if let Some(flag) = lock(&cancels)?.get(&request_id) {
        flag.store(true, Ordering::SeqCst);
    }
    Ok(())
}

/// Sends the request and streams the answer to the UI as `STREAM_EVENT`s.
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
    let url = endpoint_url(base_url, "chat/completions");
    ask_and_stream(&url, api_key, stop, model, messages, options, |kind, text| {
        let _ = app.emit(STREAM_EVENT, StreamEvent { request_id: request_id.to_string(), kind, text: text.to_string() });
    })
    .await
}

/// Asks the server and streams the answer to `on_piece`; asks once more without a thinking level
/// when the model cannot think (see `refuses_thinking`). Kept apart from the Tauri app for tests.
async fn ask_and_stream(
    url: &str,
    api_key: Option<String>,
    stop: &AtomicBool,
    model: &str,
    messages: &[ChatMessage],
    options: &ChatOptions,
    mut on_piece: impl FnMut(&'static str, &str),
) -> Result<ModelReply, String> {
    let client = stream_client(SILENCE_LIMIT)?;
    let request = |options: &ChatOptions| client.post(url).json(&chat_request_body(model, messages, options, true));
    match read_stream(request(options), api_key.clone(), stop, &mut on_piece).await {
        // Refused before any word was sent, so nothing shows twice.
        Err(error) if refuses_thinking(&error) => read_stream(request(&options.without_thinking()), api_key, stop, &mut on_piece).await,
        result => result,
    }
}

/// An HTTP client for streamed answers: a limit on connecting and on silence between pieces,
/// but none on the whole answer (see the file header).
fn stream_client(silence: Duration) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(CONNECT_LIMIT)
        .read_timeout(silence)
        .build()
        .map_err(|e| format!("Cannot prepare the model request: {e}"))
}

/// The streaming loop itself: send, read chunks, split them into events, hand each piece to
/// `on_piece` ("reasoning" or "text", and the new text). Kept apart from the Tauri app so it can
/// be tested against a fake server. Returns what arrived so far with `finish: "cancelled"` when
/// `stop` is set, even while the server has not answered yet.
async fn read_stream(
    request: reqwest::RequestBuilder,
    api_key: Option<String>,
    stop: &AtomicBool,
    mut on_piece: impl FnMut(&'static str, &str),
) -> Result<ModelReply, String> {
    let started = Instant::now();
    let mut reply = ModelReply { text: String::new(), reasoning: String::new(), millis: 0, finish: String::new() };
    let Some(sent) = until_stopped(stop, send_with_key(request, api_key)).await else {
        reply.finish = "cancelled".to_string();
        return Ok(reply);
    };
    let mut response = sent?;
    // Bytes received but not yet split into complete lines.
    let mut pending = String::new();
    // True once the server said it was done, with a finish reason or `[DONE]`.
    let mut finished = false;

    loop {
        // Dropping `response` (by leaving the loop) closes the connection, so the server stops too.
        let Some(next) = until_stopped(stop, response.chunk()).await else {
            reply.finish = "cancelled".to_string();
            break;
        };
        let chunk = match next {
            Ok(Some(chunk)) => chunk,
            Ok(None) => break, // The server closed the stream; `finished` says whether it was done.
            Err(error) => return Err(describe_stream_error(&error)),
        };
        pending.push_str(&String::from_utf8_lossy(&chunk));
        for data in take_sse_data(&mut pending) {
            if data == "[DONE]" {
                finished = true;
                continue;
            }
            let Ok(json) = serde_json::from_str::<Value>(&data) else { continue };
            // A server that fails halfway has already sent "200 OK", so it reports the problem
            // as one more event. Skipping it made half an answer look like a whole one.
            if !json["error"].is_null() {
                return Err(format!("The answer stopped early: {}", error_message(&json)));
            }
            let piece = parse_delta(&json);
            if !piece.finish.is_empty() {
                finished = true;
                reply.finish = piece.finish;
            }
            add_piece("reasoning", piece.reasoning, &mut reply.reasoning, &mut on_piece);
            add_piece("text", piece.text, &mut reply.text, &mut on_piece);
        }
    }
    if !finished && reply.finish.is_empty() {
        return Err("The answer stopped early: the model server closed the connection before it was done.".to_string());
    }
    reply.millis = elapsed_millis(started);
    Ok(reply)
}

/// Waits for `future`, checking `stop` every STOP_CHECK_EVERY. Returns None as soon as `stop`
/// is set, or the future's output. Why: a plain `.await` would not notice Stop until the server
/// sent something, which can be minutes while it reads a long prompt.
pub(crate) async fn until_stopped<F: Future>(stop: &AtomicBool, future: F) -> Option<F::Output> {
    let mut future = std::pin::pin!(future);
    loop {
        if stop.load(Ordering::SeqCst) {
            return None;
        }
        if let Ok(output) = tokio::time::timeout(STOP_CHECK_EVERY, &mut future).await {
            return Some(output);
        }
    }
}

/// A broken stream as a sentence the person can act on.
fn describe_stream_error(error: &reqwest::Error) -> String {
    if error.is_timeout() {
        format!("The model server sent nothing for {} minutes, so the answer was stopped.", SILENCE_LIMIT.as_secs() / 60)
    } else {
        format!("The answer stopped early: {error}")
    }
}

/// Hands one non-empty piece to `on_piece` and adds it to the full reply.
fn add_piece(kind: &'static str, text: String, total: &mut String, on_piece: &mut impl FnMut(&'static str, &str)) {
    if text.is_empty() {
        return;
    }
    total.push_str(&text);
    on_piece(kind, &text);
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
    use std::io::{Read, Write};
    use std::net::TcpListener;

    /// A fake model server on this machine. It waits `before_first` before answering, then sends
    /// each piece of `words` with `gap` between them, and returns its address.
    fn fake_server(before_first: Duration, words: &'static [&'static str], gap: Duration) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            let Ok((mut socket, _)) = listener.accept() else { return };
            let _ = socket.read(&mut [0u8; 8192]);
            std::thread::sleep(before_first);
            let _ = socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nTransfer-Encoding: chunked\r\n\r\n");
            for (index, word) in words.iter().enumerate() {
                if index > 0 {
                    std::thread::sleep(gap);
                }
                let event = format!("data: {}\n\n", json!({ "choices": [{ "delta": { "content": word } }] }));
                let _ = socket.write_all(format!("{:x}\r\n{event}\r\n", event.len()).as_bytes());
            }
            let _ = socket.write_all(b"e\r\ndata: [DONE]\n\n\r\n0\r\n\r\n");
        });
        format!("http://{address}")
    }

    /// Streams from `url` with a silence limit of `silence`, setting Stop after `stop_after`.
    fn stream_from(url: &str, silence: Duration, stop_after: Option<Duration>) -> (Result<ModelReply, String>, Duration) {
        let stop = Arc::new(AtomicBool::new(false));
        if let Some(delay) = stop_after {
            let stop = stop.clone();
            std::thread::spawn(move || {
                std::thread::sleep(delay);
                stop.store(true, Ordering::SeqCst);
            });
        }
        let started = Instant::now();
        let request = stream_client(silence).unwrap().post(format!("{url}/v1/chat/completions")).body("{}");
        let result = tauri::async_runtime::block_on(read_stream(request, None, &stop, |_, _| {}));
        (result, started.elapsed())
    }

    #[test]
    fn an_answer_may_stream_longer_than_the_silence_limit() {
        // 6 pieces 300 ms apart: 1.5 s in all, with a 1 s silence limit.
        let url = fake_server(Duration::ZERO, &["a ", "b ", "c ", "d ", "e ", "f"], Duration::from_millis(300));
        let (result, _) = stream_from(&url, Duration::from_secs(1), None);
        assert_eq!(result.unwrap().text, "a b c d e f");
    }

    #[test]
    fn a_silent_server_ends_the_answer_with_a_clear_message() {
        let url = fake_server(Duration::ZERO, &["a ", "b"], Duration::from_secs(3));
        let (result, _) = stream_from(&url, Duration::from_secs(1), None);
        assert!(result.unwrap_err().contains("sent nothing"));
    }

    #[test]
    fn stop_works_while_the_server_has_not_answered_yet() {
        let url = fake_server(Duration::from_secs(5), &["late"], Duration::ZERO);
        let (result, took) = stream_from(&url, Duration::from_secs(30), Some(Duration::from_millis(300)));
        assert_eq!(result.unwrap().finish, "cancelled");
        assert!(took < Duration::from_secs(2), "Stop took {took:?}");
    }

    /// Runs `read_stream` against a server that answers with `events` and closes the connection.
    /// Returns the outcome and the text shown until then.
    fn stream_of(events: &'static str) -> (Result<ModelReply, String>, String) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            let _ = socket.read(&mut [0u8; 8192]);
            let _ = socket.write_all(format!("HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n{events}").as_bytes());
        });
        let mut shown = String::new();
        let stop = AtomicBool::new(false);
        let request = reqwest::Client::new().get(url);
        let outcome = tauri::async_runtime::block_on(read_stream(request, None, &stop, |_, text| shown.push_str(text)));
        (outcome, shown)
    }

    #[test]
    fn an_error_in_the_middle_of_an_answer_is_reported() {
        let (outcome, shown) = stream_of(concat!(
            "data: {\"choices\":[{\"delta\":{\"content\":\"Half an ans\"}}]}\n\n",
            "data: {\"error\":{\"message\":\"out of memory\"}}\n\ndata: [DONE]\n\n",
        ));
        assert_eq!(shown, "Half an ans");
        assert_eq!(outcome.unwrap_err(), "The answer stopped early: out of memory");
    }

    #[test]
    fn an_answer_is_whole_only_when_the_server_says_so() {
        let cut = stream_of("data: {\"choices\":[{\"delta\":{\"content\":\"Half\"}}]}\n\n");
        assert!(cut.0.unwrap_err().contains("before it was done"));
        let whole = stream_of("data: {\"choices\":[{\"delta\":{\"content\":\"All\"},\"finish_reason\":\"stop\"}]}\n\n");
        assert_eq!(whole.0.unwrap().text, "All");
    }

    #[test]
    fn a_model_that_cannot_think_is_asked_again_without_thinking() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/v1/chat/completions", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            let refusal = "HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n{\"error\":{\"message\":\"\\\"m\\\" does not support thinking\"}}";
            let answer = "HTTP/1.1 200 OK\r\nConnection: close\r\n\r\ndata: {\"choices\":[{\"delta\":{\"content\":\"Hi\"}}]}\n\ndata: [DONE]\n\n";
            for reply in [refusal, answer] {
                let (mut socket, _) = listener.accept().unwrap();
                // Read to the end of the JSON body, so closing the socket doesn't reset it.
                let mut request = Vec::new();
                while request.last() != Some(&b'}') {
                    let mut chunk = [0u8; 8192];
                    let size = socket.read(&mut chunk).unwrap();
                    request.extend_from_slice(&chunk[..size]);
                }
                socket.write_all(reply.as_bytes()).unwrap();
            }
        });
        let options = ChatOptions { max_tokens: 10, temperature: None, reasoning_effort: Some("medium".into()), json_schema: None };
        let mut shown = String::new();
        let stop = AtomicBool::new(false);
        let answer = ask_and_stream(&url, None, &stop, "m", &[], &options, |_, text| shown.push_str(text));
        assert_eq!(tauri::async_runtime::block_on(answer).unwrap().text, "Hi");
        assert_eq!(shown, "Hi");
    }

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
