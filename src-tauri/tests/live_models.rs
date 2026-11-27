//! Live checks against a real model server. Skipped by `cargo test`; run them on purpose with:
//!
//! ```text
//! MODEL_URL=http://localhost:11434 CODER_MODEL=qwen2.5-coder:1.5b PLANNER_MODEL=gemma4:12b-mlx \
//!   cargo test --test live_models -- --ignored --nocapture
//! ```
//!
//! They print what the models answered and how long it took, so you can judge whether a model
//! is fast and good enough for its role. Each value has a default matching a typical Ollama setup.

use learn_editor_lib::model_client::{model_chat, model_complete_code, model_list, ChatMessage};

/// Reads a setting from the environment, or uses `default`.
fn setting(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_string())
}

/// Runs an async model call to completion. Tests have no async runtime of their own, so we use
/// the one Tauri already ships with.
fn block_on<F: std::future::Future>(future: F) -> F::Output {
    tauri::async_runtime::block_on(future)
}

#[test]
#[ignore = "needs a running model server"]
fn lists_models() {
    let models = block_on(model_list(setting("MODEL_URL", "http://localhost:11434"), None)).unwrap();
    println!("models: {models:?}");
    assert!(!models.is_empty());
}

#[test]
#[ignore = "needs a running model server"]
fn coder_fills_in_the_middle() {
    let reply = block_on(model_complete_code(
        setting("MODEL_URL", "http://localhost:11434"),
        None,
        setting("CODER_MODEL", "qwen2.5-coder:1.5b"),
        "def add(a, b):\n    ".to_string(),
        "\n\nprint(add(1, 2))\n".to_string(),
        32,
    ))
    .unwrap();
    println!("coder ({} ms): {:?}", reply.millis, reply.text);
    assert!(reply.text.contains("return"));
}

#[test]
#[ignore = "needs a running model server"]
fn planner_answers() {
    let messages = vec![ChatMessage {
        role: "user".to_string(),
        content: "List 3 goals for a small Python command line habit tracker, one line each.".to_string(),
    }];
    let reply = block_on(model_chat(
        setting("MODEL_URL", "http://localhost:11434"),
        None,
        setting("PLANNER_MODEL", "gemma4:12b-mlx"),
        messages,
        1500,
    ))
    .unwrap();
    println!("planner ({} ms):\n{}", reply.millis, reply.text);
    assert!(!reply.text.trim().is_empty());
}
