//! `model_pull`, part of the model_settings module: downloads a model into Ollama, with progress.
//!
//! Used by the Setup check's "Get models" button (src/modules/setup_check). It runs only when
//! the person clicks; nothing here starts by itself.
//!
//! Why this is not the OpenAI-compatible API: that API can use models but cannot download them.
//! Ollama's own management endpoint does, so this file calls `POST /api/pull` (the same kind of
//! exception as `model_server.rs`, which loads and unloads through Ollama's `/api/generate`).
//! The download comes from Ollama's model library, through the person's own Ollama: Huginn
//! itself still talks only to the local server.
//!
//! How it works:
//! 1. `model_pull` sends `{ "model": "<name>", "stream": true }` to `<server>/api/pull`.
//! 2. Ollama answers with one JSON object per line: `{"status":"pulling manifest"}`, then
//!    `{"status":"pulling <digest>","digest":"…","total":986061056,"completed":12345}` many
//!    times per layer, and finally `{"status":"success"}`. A failure is `{"error":"…"}`.
//! 3. Each line becomes a `model-pull` event to the UI, tagged with the request id.
//! 4. `model_cancel` (model_stream.rs) stops it: the shared `StreamCancels` holds its flag.
//!    Ollama keeps the layers already downloaded, so pulling again resumes.
//!
//! Full module docs: src/modules/model_settings/README.md.

use crate::model_client::{send_with_key, server_root};
use crate::model_stream::{until_stopped, StreamCancels};
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

/// Name of the event that carries download progress to the UI. The UI listens for this name.
pub const PULL_EVENT: &str = "model-pull";

/// Longest Ollama may send nothing during a download. Between layers it can be quiet for a
/// while (checking a big file), but two minutes of silence means the download is stuck.
const PULL_SILENCE_LIMIT: Duration = Duration::from_secs(120);

/// How long connecting to the server may take. Ollama runs on this Mac.
const CONNECT_LIMIT: Duration = Duration::from_secs(10);

/// One progress line, as the UI receives it (matches `PullEvent` in src/modules/model_settings/api.ts).
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PullEvent {
    /// The id the UI gave this download.
    pub request_id: String,
    /// Ollama's words, e.g. "pulling manifest", "pulling 6a0746a1ec1a", "verifying sha256 digest".
    pub status: String,
    /// The layer being downloaded, so the UI can add up several layers. "" when none.
    pub digest: String,
    /// Bytes of this layer so far, and its size, when Ollama says.
    pub completed: Option<u64>,
    pub total: Option<u64>,
}

/// How a download ended.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PullResult {
    /// "success", or "cancelled" when the person pressed Stop.
    pub finish: String,
}

/// Downloads `model` into the Ollama server at `base_url`, emitting `PULL_EVENT`s as it goes.
///
/// Side effects: Ollama downloads the model from its library onto this Mac's disk (one to
/// several GB). Errors: the server is unreachable, is not Ollama, does not know the model, or
/// the download stops (Ollama's own message is passed on).
#[tauri::command]
pub async fn model_pull(app: AppHandle, cancels: State<'_, StreamCancels>, request_id: String, base_url: String, model: String) -> Result<PullResult, String> {
    let stop = cancels.register(&request_id)?;
    let result = pull(&base_url, &model, &stop, |line| {
        let _ = app.emit(PULL_EVENT, event_from(&request_id, line));
    })
    .await;
    cancels.forget(&request_id);
    result
}

/// The download itself, without Tauri, so a test can run it against a fake server.
async fn pull(base_url: &str, model: &str, stop: &std::sync::atomic::AtomicBool, mut on_line: impl FnMut(&Value)) -> Result<PullResult, String> {
    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_LIMIT)
        .read_timeout(PULL_SILENCE_LIMIT)
        .build()
        .map_err(|e| format!("Cannot prepare the download: {e}"))?;
    let request = client.post(format!("{}/api/pull", server_root(base_url))).json(&json!({ "model": model, "stream": true }));
    let cancelled = || Ok(PullResult { finish: "cancelled".to_string() });
    let Some(sent) = until_stopped(stop, send_with_key(request, None)).await else { return cancelled() };
    let mut response = sent?;
    // Bytes received but not yet split into whole lines.
    let mut pending = String::new();
    loop {
        // Leaving the loop drops `response`, which closes the connection and stops Ollama too.
        let Some(next) = until_stopped(stop, response.chunk()).await else { return cancelled() };
        let chunk = match next {
            Ok(Some(chunk)) => chunk,
            Ok(None) => return Err("Ollama stopped the download without saying it finished. Try again; it resumes.".to_string()),
            Err(error) => return Err(format!("The download stopped: {error}")),
        };
        pending.push_str(&String::from_utf8_lossy(&chunk));
        for line in take_lines(&mut pending) {
            if let Some(error) = line["error"].as_str() {
                return Err(format!("Ollama could not get {model}: {error}"));
            }
            on_line(&line);
            if line["status"] == "success" {
                return Ok(PullResult { finish: "success".to_string() });
            }
        }
    }
}

/// Takes every complete line out of `pending` and reads each as JSON; the unfinished last line
/// stays for the next chunk. Lines that are not JSON are skipped.
fn take_lines(pending: &mut String) -> Vec<Value> {
    let Some(last_newline) = pending.rfind('\n') else { return Vec::new() };
    let complete: String = pending.drain(..=last_newline).collect();
    complete.lines().filter_map(|line| serde_json::from_str(line.trim()).ok()).collect()
}

/// One Ollama progress line as the event the UI receives.
fn event_from(request_id: &str, line: &Value) -> PullEvent {
    PullEvent {
        request_id: request_id.to_string(),
        status: line["status"].as_str().unwrap_or("").to_string(),
        digest: line["digest"].as_str().unwrap_or("").to_string(),
        completed: line["completed"].as_u64(),
        total: line["total"].as_u64(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::atomic::AtomicBool;

    /// A one-request HTTP server that answers with `lines`, one JSON object per line.
    fn fake_ollama(lines: &'static [&'static str]) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        std::thread::spawn(move || {
            let Ok((mut socket, _)) = listener.accept() else { return };
            let _ = socket.read(&mut [0u8; 8192]);
            let body: String = lines.iter().map(|line| format!("{line}\n")).collect();
            let head = format!("HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson\r\nContent-Length: {}\r\n\r\n", body.len());
            let _ = socket.write_all(head.as_bytes());
            let _ = socket.write_all(body.as_bytes());
        });
        format!("http://{address}/v1")
    }

    fn run(url: &str) -> (Result<PullResult, String>, Vec<PullEvent>) {
        let stop = AtomicBool::new(false);
        let mut events = Vec::new();
        let result = tauri::async_runtime::block_on(pull(url, "qwen2.5-coder:1.5b", &stop, |line| events.push(event_from("r1", line))));
        (result, events)
    }

    #[test]
    fn a_download_reports_each_line_and_ends_with_success() {
        let url = fake_ollama(&[
            r#"{"status":"pulling manifest"}"#,
            r#"{"status":"pulling 6a07","digest":"sha256:6a07","total":1000,"completed":250}"#,
            r#"{"status":"pulling 6a07","digest":"sha256:6a07","total":1000,"completed":1000}"#,
            r#"{"status":"success"}"#,
        ]);
        let (result, events) = run(&url);
        assert_eq!(result, Ok(PullResult { finish: "success".into() }));
        assert_eq!(events.len(), 4);
        assert_eq!(events[1].completed, Some(250));
        assert_eq!(events[1].total, Some(1000));
        assert_eq!(events[1].digest, "sha256:6a07");
    }

    #[test]
    fn an_unknown_model_gives_ollamas_reason() {
        let url = fake_ollama(&[r#"{"status":"pulling manifest"}"#, r#"{"error":"pull model manifest: file does not exist"}"#]);
        let (result, _) = run(&url);
        assert!(result.unwrap_err().contains("file does not exist"));
    }

    #[test]
    fn a_stream_that_ends_early_is_an_error() {
        let url = fake_ollama(&[r#"{"status":"pulling manifest"}"#]);
        assert!(run(&url).0.is_err());
    }

    #[test]
    fn a_stopped_download_is_cancelled_not_failed() {
        let stop = AtomicBool::new(true);
        let result = tauri::async_runtime::block_on(pull("http://127.0.0.1:9", "m", &stop, |_| {}));
        assert_eq!(result, Ok(PullResult { finish: "cancelled".into() }));
    }

    #[test]
    fn partial_lines_wait_for_the_rest() {
        let mut pending = String::from("{\"status\":\"a\"}\n{\"stat");
        assert_eq!(take_lines(&mut pending).len(), 1);
        assert_eq!(pending, "{\"stat");
    }
}
