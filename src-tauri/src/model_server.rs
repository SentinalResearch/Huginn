//! `model_server`, part of the model_settings module: sees which models are loaded into memory
//! on a server, and loads or unloads them.
//!
//! The OpenAI-compatible API has no load or unload, so each server type needs its own calls:
//!
//! | Server    | List (with loaded state)        | Load                          | Unload                              |
//! |-----------|---------------------------------|-------------------------------|-------------------------------------|
//! | LM Studio | `GET /api/v1/models`            | `POST /api/v1/models/load`    | `POST /api/v1/models/unload`        |
//! | Ollama    | `GET /api/tags` + `GET /api/ps` | `POST /api/generate`, keep_alive | same, with `keep_alive: 0`       |
//!
//! Any other server (Unsloth Studio, llama.cpp, vLLM) is "openai": it can be used but not managed.
//! Full module docs: src/modules/model_settings/README.md.

use crate::cloud;
use crate::model_client::{endpoint_url, send, server_root, LIST_TIMEOUT};
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;

/// Loading a big model onto a GPU can take a minute or more.
const LOAD_TIMEOUT: Duration = Duration::from_secs(600);

/// The plain model list gets longer than LIST_TIMEOUT: Unsloth Studio looks through its model
/// folders on disk to answer, and a slow answer must not read as "offline".
const PLAIN_LIST_TIMEOUT: Duration = Duration::from_secs(15);

/// How long Ollama keeps a model in memory after we load it: until the person unloads it.
/// (-1 means "forever" to Ollama; it still unloads when Ollama restarts.)
const OLLAMA_KEEP_LOADED: i64 = -1;

/// What we know about a server and its models.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ServerInfo {
    /// "lmstudio", "ollama" or "openai" (usable but can't load or unload).
    pub kind: &'static str,
    pub models: Vec<ServerModel>,
}

/// One model on a server.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ServerModel {
    pub id: String,
    /// True when the model is in memory and answers right away.
    pub loaded: bool,
    /// Size on disk, when the server says, so the person can judge the memory needed.
    pub size_bytes: Option<u64>,
    /// "llm" for chat and code models, "embedding" for search models that cannot chat.
    pub kind: String,
    /// The thinking levels the model accepts, when the server says (LM Studio does).
    pub thinking_options: Vec<String>,
    /// The longest context the model was trained for, in tokens, when the server says
    /// (LM Studio does). How much of it fits in memory is another matter: see model_context.rs.
    pub max_context: Option<u64>,
    /// The context the model is loaded with now, in tokens, when it is loaded and the server says
    /// (every server in `parse_openai_models` does too). The UI cuts long questions to this size.
    pub loaded_context: Option<u64>,
}

/// Finds out what kind of server `base_url` is and lists its models with their loaded state.
///
/// Errors: the server is unreachable or answers none of the known APIs.
#[tauri::command]
pub async fn model_server_info(base_url: String, api_key: Option<String>) -> Result<ServerInfo, String> {
    let root = server_root(&base_url);
    let client = reqwest::Client::new();

    // OpenRouter is known by its address; the questions below would only be refused.
    if cloud::is_cloud(&base_url) {
        let body = send(client.get(endpoint_url(&base_url, "models")), None, PLAIN_LIST_TIMEOUT).await?;
        return Ok(ServerInfo { kind: "openai", models: cloud::parse_free_models(&body)? });
    }

    // LM Studio first: its native API is the most specific and says the most.
    if let Ok(body) = send(client.get(format!("{root}/api/v1/models")), api_key.clone(), LIST_TIMEOUT).await {
        if body["models"].is_array() {
            return Ok(ServerInfo { kind: "lmstudio", models: parse_lm_studio_models(&body) });
        }
    }
    if let Ok(tags) = send(client.get(format!("{root}/api/tags")), api_key.clone(), LIST_TIMEOUT).await {
        // The list itself is checked, not just the "200 OK": some servers (older Unsloth Studio)
        // answer unknown addresses with 200 and an error, and were taken for an empty Ollama.
        if tags["models"].is_array() {
            let running = send(client.get(format!("{root}/api/ps")), api_key.clone(), LIST_TIMEOUT).await.unwrap_or(json!({}));
            return Ok(ServerInfo { kind: "ollama", models: parse_ollama_models(&tags, &running) });
        }
    }
    // Neither: fall back to the plain model list every OpenAI-compatible server has.
    let body = send(client.get(endpoint_url(&base_url, "models")), api_key, PLAIN_LIST_TIMEOUT).await?;
    Ok(ServerInfo { kind: "openai", models: parse_openai_models(&body)? })
}

/// Reads the plain `GET /v1/models` list, sorted by name. The OpenAI format only promises an id;
/// the extras below are what local servers add, each under its own name:
///
/// | Server        | Loaded or not | Context it runs with | Longest context        |
/// |---------------|---------------|----------------------|------------------------|
/// | Unsloth Studio| `loaded`      | `context_length`     | `max_context_length`   |
/// | vLLM          |               | `max_model_len`      |                        |
/// | llama.cpp     |               | `meta.n_ctx`         | `meta.n_ctx_train`     |
///
/// Without `loaded`, a listed model counts as loaded: vLLM and llama.cpp only list what they run.
/// Unsloth also lists speech and image models, marked with a `task`; those cannot chat and are left out.
fn parse_openai_models(body: &Value) -> Result<Vec<ServerModel>, String> {
    let items = body["data"].as_array().ok_or("The server's model list was not in the expected format.")?;
    let mut models: Vec<ServerModel> = items
        .iter()
        .filter(|m| m["task"].is_null())
        .filter_map(|m| {
            let id = m["id"].as_str()?.to_string();
            let loaded = m["loaded"].as_bool().unwrap_or(true);
            let running = [&m["context_length"], &m["max_model_len"], &m["meta"]["n_ctx"]];
            let longest = [&m["max_context_length"], &m["meta"]["n_ctx_train"]];
            Some(ServerModel {
                kind: if id.contains("embed") { "embedding" } else { "llm" }.into(),
                loaded,
                size_bytes: None,
                thinking_options: vec![],
                max_context: longest.iter().find_map(|v| v.as_u64()),
                loaded_context: if loaded { running.iter().find_map(|v| v.as_u64()) } else { None },
                id,
            })
        })
        .collect();
    models.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(models)
}

/// Loads `model` into memory on a server of `kind`, waiting until it is ready.
///
/// `context_length` (tokens) sets how much text the model can read at once; None keeps the
/// server's default. Only LM Studio takes it at load time. (LM Studio's own default when a
/// request loads a model by itself is 8,192 tokens, far less than the Mentor's prompt can be.)
/// Ollama sizes the context per request and its OpenAI-compatible API cannot change it, so for
/// Ollama the length is set on the server instead (`OLLAMA_CONTEXT_LENGTH`).
///
/// Side effect: uses the server's memory (GPU or RAM) until unloaded.
/// Errors: unknown server kind, not enough memory, or the server refuses.
#[tauri::command]
pub async fn model_load(base_url: String, api_key: Option<String>, kind: String, model: String, context_length: Option<u32>) -> Result<(), String> {
    let root = server_root(&base_url);
    let client = reqwest::Client::new();
    match kind.as_str() {
        "lmstudio" => {
            send(client.post(format!("{root}/api/v1/models/load")).json(&lm_studio_load_body(&model, context_length)), api_key, LOAD_TIMEOUT).await?;
        }
        "ollama" => {
            // Ollama loads a model when asked to generate; an empty request only loads it.
            let body = json!({ "model": model, "keep_alive": OLLAMA_KEEP_LOADED });
            send(client.post(format!("{root}/api/generate")).json(&body), api_key, LOAD_TIMEOUT).await?;
        }
        _ => return Err("This server can't load models from the editor. Load it in the server's own app.".into()),
    }
    Ok(())
}

/// Unloads `model` from memory, freeing it for other models.
///
/// Errors: unknown server kind, or the server refuses.
#[tauri::command]
pub async fn model_unload(base_url: String, api_key: Option<String>, kind: String, model: String) -> Result<(), String> {
    let root = server_root(&base_url);
    let client = reqwest::Client::new();
    match kind.as_str() {
        "lmstudio" => {
            // LM Studio unloads by instance id; a model can have several, so unload each.
            let body = send(client.get(format!("{root}/api/v1/models")), api_key.clone(), LIST_TIMEOUT).await?;
            for instance in lm_studio_instances(&body, &model) {
                let request = client.post(format!("{root}/api/v1/models/unload")).json(&json!({ "instance_id": instance }));
                send(request, api_key.clone(), LIST_TIMEOUT).await?;
            }
        }
        "ollama" => {
            let body = json!({ "model": model, "keep_alive": 0 });
            send(client.post(format!("{root}/api/generate")).json(&body), api_key, LIST_TIMEOUT).await?;
        }
        _ => return Err("This server can't unload models from the editor.".into()),
    }
    Ok(())
}

/// The body of LM Studio's load request; the context length is only sent when chosen.
pub(crate) fn lm_studio_load_body(model: &str, context_length: Option<u32>) -> Value {
    match context_length.filter(|n| *n > 0) {
        Some(tokens) => json!({ "model": model, "context_length": tokens }),
        None => json!({ "model": model }),
    }
}

/// Reads LM Studio's `/api/v1/models` answer.
fn parse_lm_studio_models(body: &Value) -> Vec<ServerModel> {
    let empty = vec![];
    body["models"]
        .as_array()
        .unwrap_or(&empty)
        .iter()
        .filter_map(|m| {
            let id = m["key"].as_str()?.to_string();
            let loaded = m["loaded_instances"].as_array().is_some_and(|list| !list.is_empty());
            let kind = if m["type"] == "llm" { "llm" } else { "embedding" }.to_string();
            let thinking_options = m["capabilities"]["reasoning"]["allowed_options"]
                .as_array()
                .map(|list| list.iter().filter_map(|o| o.as_str().map(str::to_string)).collect())
                .unwrap_or_default();
            let max_context = m["max_context_length"].as_u64();
            // Several copies can be loaded with different contexts; the smallest is safe for all.
            let instances = m["loaded_instances"].as_array().unwrap_or(&empty);
            let loaded_context = instances.iter().filter_map(|i| i["config"]["context_length"].as_u64()).min();
            Some(ServerModel { id, loaded, size_bytes: m["size_bytes"].as_u64(), kind, thinking_options, max_context, loaded_context })
        })
        .collect()
}

/// The ids of the loaded instances of `model` in LM Studio's model list.
pub(crate) fn lm_studio_instances(body: &Value, model: &str) -> Vec<String> {
    let empty = vec![];
    body["models"]
        .as_array()
        .unwrap_or(&empty)
        .iter()
        .filter(|m| m["key"] == model)
        .flat_map(|m| m["loaded_instances"].as_array().cloned().unwrap_or_default())
        .filter_map(|instance| instance["id"].as_str().map(str::to_string))
        .collect()
}

/// Reads Ollama's installed models (`/api/tags`) and marks those running (`/api/ps`) as loaded.
fn parse_ollama_models(tags: &Value, running: &Value) -> Vec<ServerModel> {
    let empty = vec![];
    let in_memory = running["models"].as_array().unwrap_or(&empty);
    tags["models"]
        .as_array()
        .unwrap_or(&empty)
        .iter()
        .filter_map(|m| {
            let id = m["name"].as_str()?.to_string();
            // Ollama has no model type field; embedding models say so in their name or family.
            let is_embedding = id.contains("embed") || m["details"]["family"].as_str().is_some_and(|f| f.contains("bert"));
            let running = in_memory.iter().find(|r| r["name"] == id.as_str());
            Some(ServerModel {
                loaded: running.is_some(),
                loaded_context: running.and_then(|r| r["context_length"].as_u64()),
                size_bytes: m["size"].as_u64(),
                kind: if is_embedding { "embedding" } else { "llm" }.into(),
                thinking_options: vec![],
                // Ollama tells this only per model (`/api/show`), not in the list.
                max_context: None,
                id,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lm_studio_models_show_loaded_state_and_thinking_options() {
        let body = json!({ "models": [
            { "key": "qwen/qwen3.8-27b", "type": "llm", "size_bytes": 17, "max_context_length": 262144,
              "loaded_instances": [{ "id": "qwen/qwen3.8-27b", "config": { "context_length": 32768 } }],
              "capabilities": { "reasoning": { "allowed_options": ["off", "on"] } } },
            { "key": "nomic-embed", "type": "embedding", "loaded_instances": [] }
        ]});
        let models = parse_lm_studio_models(&body);
        assert!(models[0].loaded);
        assert_eq!(models[0].thinking_options, vec!["off", "on"]);
        assert_eq!((models[0].max_context, models[0].loaded_context), (Some(262144), Some(32768)));
        assert_eq!(models[1].loaded_context, None);
        assert_eq!(models[1].kind, "embedding");
        assert!(!models[1].loaded);
        assert_eq!(lm_studio_instances(&body, "qwen/qwen3.8-27b"), vec!["qwen/qwen3.8-27b"]);
    }

    #[test]
    fn lm_studio_load_sends_the_context_only_when_chosen() {
        assert_eq!(lm_studio_load_body("m", Some(32768)), json!({ "model": "m", "context_length": 32768 }));
        assert_eq!(lm_studio_load_body("m", None), json!({ "model": "m" }));
        assert_eq!(lm_studio_load_body("m", Some(0)), json!({ "model": "m" }));
    }

    #[test]
    fn other_servers_say_what_is_loaded_and_its_context() {
        let body = json!({ "data": [
            { "id": "unsloth/gemma-4-12b", "loaded": true, "context_length": 32768, "max_context_length": 131072 },
            { "id": "unsloth/another", "loaded": false, "max_context_length": 40960 },
            { "id": "a-voice", "task": "text-to-speech" },
            { "id": "vllm-model", "max_model_len": 16384 },
            { "id": "llama-cpp-model", "meta": { "n_ctx": 8192, "n_ctx_train": 262144 } },
            { "id": "plain" },
        ]});
        let read = parse_openai_models(&body).unwrap();
        let facts: Vec<_> = read.iter().map(|m| (m.id.as_str(), m.loaded, m.loaded_context, m.max_context)).collect();
        assert_eq!(facts, vec![
            ("llama-cpp-model", true, Some(8192), Some(262144)),
            ("plain", true, None, None),
            ("unsloth/another", false, None, Some(40960)),
            ("unsloth/gemma-4-12b", true, Some(32768), Some(131072)),
            ("vllm-model", true, Some(16384), None),
        ]);
        assert!(parse_openai_models(&json!({ "error": "no" })).is_err());
    }

    #[test]
    fn a_server_that_answers_everything_with_200_is_not_taken_for_ollama() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/v1", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut socket = stream.unwrap();
                let mut request = [0u8; 4096];
                let size = socket.read(&mut request).unwrap();
                let known = String::from_utf8_lossy(&request[..size]).starts_with("GET /v1/models ");
                let body = if known { r#"{"data":[{"id":"m","loaded":true}]}"# } else { r#"{"error":"Not found"}"# };
                let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                socket.write_all((head + body).as_bytes()).unwrap();
            }
        });
        let info = tauri::async_runtime::block_on(model_server_info(url, Some("sk-unsloth-x".into()))).unwrap();
        assert_eq!((info.kind, info.models[0].id.as_str()), ("openai", "m"));
    }

    #[test]
    fn ollama_models_are_loaded_when_running() {
        let tags = json!({ "models": [{ "name": "qwen2.5-coder:1.5b", "size": 9 }, { "name": "nomic-embed-text" }] });
        let running = json!({ "models": [{ "name": "qwen2.5-coder:1.5b", "context_length": 4096 }] });
        let models = parse_ollama_models(&tags, &running);
        assert!(models[0].loaded);
        assert_eq!(models[0].size_bytes, Some(9));
        assert_eq!(models[1].kind, "embedding");
        assert_eq!((models[0].loaded_context, models[1].loaded_context), (Some(4096), None));
    }
}
