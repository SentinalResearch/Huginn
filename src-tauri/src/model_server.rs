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
//! Any other server is "openai": it can be used but not managed.
//! Full module docs: src/modules/model_settings/README.md.

use crate::model_client::{send, server_root, LIST_TIMEOUT};
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;

/// Loading a big model onto a GPU can take a minute or more.
const LOAD_TIMEOUT: Duration = Duration::from_secs(600);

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
    /// The context window the model is loaded with, in tokens. None when it is not loaded or
    /// the server does not say. The UI cuts long questions to this size.
    pub context_length: Option<u64>,
}

/// Finds out what kind of server `base_url` is and lists its models with their loaded state.
///
/// Errors: the server is unreachable or answers none of the known APIs.
#[tauri::command]
pub async fn model_server_info(base_url: String, api_key: Option<String>) -> Result<ServerInfo, String> {
    let root = server_root(&base_url);
    let client = reqwest::Client::new();

    // LM Studio first: its native API is the most specific and says the most.
    if let Ok(body) = send(client.get(format!("{root}/api/v1/models")), api_key.clone(), LIST_TIMEOUT).await {
        if body["models"].is_array() {
            return Ok(ServerInfo { kind: "lmstudio", models: parse_lm_studio_models(&body) });
        }
    }
    if let Ok(tags) = send(client.get(format!("{root}/api/tags")), api_key.clone(), LIST_TIMEOUT).await {
        let running = send(client.get(format!("{root}/api/ps")), api_key.clone(), LIST_TIMEOUT).await.unwrap_or(json!({}));
        return Ok(ServerInfo { kind: "ollama", models: parse_ollama_models(&tags, &running) });
    }
    // Neither: fall back to the plain model list every OpenAI-compatible server has.
    let ids = crate::model_client::model_list(base_url, api_key).await?;
    let models = ids
        .into_iter()
        .map(|id| ServerModel { id, loaded: true, size_bytes: None, kind: "llm".into(), thinking_options: vec![], context_length: None })
        .collect();
    Ok(ServerInfo { kind: "openai", models })
}

/// Loads `model` into memory on a server of `kind`, waiting until it is ready.
///
/// Side effect: uses the server's memory (GPU or RAM) until unloaded.
/// Errors: unknown server kind, not enough memory, or the server refuses.
#[tauri::command]
pub async fn model_load(base_url: String, api_key: Option<String>, kind: String, model: String) -> Result<(), String> {
    let root = server_root(&base_url);
    let client = reqwest::Client::new();
    match kind.as_str() {
        "lmstudio" => {
            send(client.post(format!("{root}/api/v1/models/load")).json(&json!({ "model": model })), api_key, LOAD_TIMEOUT).await?;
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
            // Several copies can be loaded with different windows; the smallest is safe for all.
            let instances = m["loaded_instances"].as_array().unwrap_or(&empty);
            let context_length = instances.iter().filter_map(|i| i["config"]["context_length"].as_u64()).min();
            Some(ServerModel { id, loaded, size_bytes: m["size_bytes"].as_u64(), kind, thinking_options, context_length })
        })
        .collect()
}

/// The ids of the loaded instances of `model` in LM Studio's model list.
fn lm_studio_instances(body: &Value, model: &str) -> Vec<String> {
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
                context_length: running.and_then(|r| r["context_length"].as_u64()),
                size_bytes: m["size"].as_u64(),
                kind: if is_embedding { "embedding" } else { "llm" }.into(),
                thinking_options: vec![],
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
            { "key": "qwen/qwen3.8-27b", "type": "llm", "size_bytes": 17, "loaded_instances": [{ "id": "qwen/qwen3.8-27b", "config": { "context_length": 8192 } }],
              "capabilities": { "reasoning": { "allowed_options": ["off", "on"] } } },
            { "key": "nomic-embed", "type": "embedding", "loaded_instances": [] }
        ]});
        let models = parse_lm_studio_models(&body);
        assert!(models[0].loaded);
        assert_eq!(models[0].thinking_options, vec!["off", "on"]);
        assert_eq!(models[1].kind, "embedding");
        assert!(!models[1].loaded);
        assert_eq!((models[0].context_length, models[1].context_length), (Some(8192), None));
        assert_eq!(lm_studio_instances(&body, "qwen/qwen3.8-27b"), vec!["qwen/qwen3.8-27b"]);
    }

    #[test]
    fn ollama_models_are_loaded_when_running() {
        let tags = json!({ "models": [{ "name": "qwen2.5-coder:1.5b", "size": 9 }, { "name": "nomic-embed-text" }] });
        let running = json!({ "models": [{ "name": "qwen2.5-coder:1.5b", "context_length": 4096 }] });
        let models = parse_ollama_models(&tags, &running);
        assert!(models[0].loaded);
        assert_eq!(models[0].size_bytes, Some(9));
        assert_eq!(models[1].kind, "embedding");
        assert_eq!((models[0].context_length, models[1].context_length), (Some(4096), None));
    }
}
