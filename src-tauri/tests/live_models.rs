//! Live checks against a real model server. Skipped by `cargo test`; run them on purpose with:
//!
//! ```text
//! MODEL_URL=http://localhost:11434 CODER_MODEL=qwen2.5-coder:1.5b PLANNER_MODEL=gemma4:12b-mlx \
//!   cargo test --test live_models -- --ignored --nocapture --test-threads=1
//! ```
//!
//! They print what the models answered and how long it took, so you can judge whether a model
//! is fast and good enough for its role. Each value has a default matching a typical Ollama setup.
//! `loads_and_unloads` really unloads and reloads PLANNER_MODEL, so run it when that is fine.
//! `finds_the_context_that_fits` needs LM Studio (MODEL_URL=http://<pc>:1234) and loads
//! PLANNER_MODEL several times to measure the longest context that fits.

use learn_editor_lib::model_client::{model_chat, model_complete_code, model_list, ChatMessage, ChatOptions};
use learn_editor_lib::model_context::model_fit_context;
use learn_editor_lib::model_server::{model_load, model_server_info, model_unload};

/// Reads a setting from the environment, or uses `default`.
fn setting(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_string())
}

fn url() -> String {
    setting("MODEL_URL", "http://localhost:11434")
}

/// Runs an async model call to completion. Tests have no async runtime of their own, so we use
/// the one Tauri already ships with.
fn block_on<F: std::future::Future>(future: F) -> F::Output {
    tauri::async_runtime::block_on(future)
}

/// A one-message chat.
fn ask(question: &str) -> Vec<ChatMessage> {
    vec![ChatMessage { role: "user".to_string(), content: question.to_string() }]
}

#[test]
#[ignore = "needs a running model server"]
fn lists_models() {
    let models = block_on(model_list(url(), None)).unwrap();
    println!("models: {models:?}");
    assert!(!models.is_empty());
}

#[test]
#[ignore = "needs a running model server"]
fn coder_fills_in_the_middle() {
    let reply = block_on(model_complete_code(
        url(),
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
fn thinking_off_is_faster_than_thinking_on() {
    let model = setting("PLANNER_MODEL", "gemma4:12b-mlx");
    let question = ask("What is 17 * 3? Answer with the number only.");
    let off = ChatOptions { max_tokens: 2000, temperature: Some(0.0), reasoning_effort: Some("none".into()), json_schema: None };
    let on = ChatOptions { max_tokens: 2000, temperature: Some(0.0), reasoning_effort: Some("medium".into()), json_schema: None };

    let quick = block_on(model_chat(url(), None, model.clone(), question.clone(), off)).unwrap();
    let slow = block_on(model_chat(url(), None, model, question, on)).unwrap();
    println!("thinking off: {} ms, {} chars of thinking, answer {:?}", quick.millis, quick.reasoning.len(), quick.text);
    println!("thinking on:  {} ms, {} chars of thinking, answer {:?}", slow.millis, slow.reasoning.len(), slow.text);
    assert!(quick.reasoning.is_empty());
    assert!(quick.text.contains("51"));
}

#[test]
#[ignore = "needs a running model server; unloads and reloads PLANNER_MODEL"]
fn loads_and_unloads() {
    let model = setting("PLANNER_MODEL", "gemma4:12b-mlx");
    let info = block_on(model_server_info(url(), None)).unwrap();
    println!("server kind: {}", info.kind);
    let kind = info.kind.to_string();
    let is_loaded = || {
        let info = block_on(model_server_info(url(), None)).unwrap();
        info.models.iter().any(|m| m.id == model && m.loaded)
    };

    block_on(model_unload(url(), None, kind.clone(), model.clone())).unwrap();
    assert!(!is_loaded(), "still loaded after unload");
    let started = std::time::Instant::now();
    block_on(model_load(url(), None, kind, model.clone(), None)).unwrap();
    println!("loaded {model} in {:.1} s", started.elapsed().as_secs_f32());
    assert!(is_loaded(), "not loaded after load");
}

#[test]
#[ignore = "needs LM Studio; loads PLANNER_MODEL several times"]
fn finds_the_context_that_fits() {
    let model = setting("PLANNER_MODEL", "qwen/qwen3.8-27b");
    let started = std::time::Instant::now();
    let fit = block_on(model_fit_context(url(), None, model.clone())).unwrap();
    println!("{model}: {} of {} tokens fit, {} loads, {:.0} s", fit.tokens, fit.max_tokens, fit.tries.len(), started.elapsed().as_secs_f32());
    println!("tries: {:?}", fit.tries);
    let info = block_on(model_server_info(url(), None)).unwrap();
    let loaded = info.models.iter().find(|m| m.id == model).and_then(|m| m.loaded_context);
    assert_eq!(loaded, Some(fit.tokens as u64), "left loaded with the length found");
}
