//! `model_context`, part of the model_settings module: finds the longest context a model can
//! be loaded with on this machine ("Find what fits" on the Models screen).
//!
//! Why: the context length is how much text a model reads at once: the prompt, the open file,
//! the chat so far, and the answer. Too short and the server silently drops the start of the
//! prompt (the Mentor's rules, the file). Too long and the model does not fit in GPU memory.
//! The server's model list only gives the length a model was trained for (often 262,144
//! tokens); what fits depends on the GPUs and on what else is loaded. No API reports that, so
//! we measure it: try loading, and halve the gap between the longest length that loaded and
//! the shortest that failed, in steps of CONTEXT_STEP.
//!
//! Measured on 2026-11-29 on 2 × RTX 5060 Ti 16 GB (LM Studio): qwen3.8-27b Q4_K_M loaded with
//! 151,552 tokens and failed at 155,648 (7 loads, 82 s, with nothing else loaded);
//! gemma-4-12b-qat loaded with its full 262,144. Speed
//! stayed the same at every length that loaded (about 64 and 50 tokens/s), because LM Studio
//! either fits the whole cache in GPU memory or refuses the load.
//!
//! LM Studio only: it takes the length at load time and says when a load fails. Ollama sets it
//! per request on the server (see `model_load` in model_server.rs).
//! Full module docs: src/modules/model_settings/README.md.

use crate::model_client::{send, server_root, LIST_TIMEOUT};
use crate::model_server::{lm_studio_instances, lm_studio_load_body};
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;

/// Lengths are tried in multiples of this many tokens. Finer steps cost a load each and gain
/// little: 4,096 tokens is about 16,000 characters of code.
pub const CONTEXT_STEP: u32 = 4096;

/// Loading a 27B model takes 10 to 20 s; a failing load can take longer before it gives up.
const TRY_TIMEOUT: Duration = Duration::from_secs(600);

/// One length that was tried.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ContextTry {
    /// The context length tried, in tokens.
    pub tokens: u32,
    /// True when the model loaded with it.
    pub fits: bool,
}

/// What "Find what fits" found.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ContextFit {
    /// The longest length that loaded, in tokens. The model is left loaded with it.
    pub tokens: u32,
    /// The longest length the model was trained for.
    pub max_tokens: u32,
    /// Every length tried, in order, so the screen can say how it was found.
    pub tries: Vec<ContextTry>,
}

/// The next length to try between `fits` (loaded) and `fails` (did not), on a CONTEXT_STEP
/// boundary; None once they are one step apart, so `fits` is the answer.
pub fn next_try(fits: u32, fails: u32) -> Option<u32> {
    if fails <= fits + CONTEXT_STEP {
        return None;
    }
    let middle = fits + (fails - fits) / 2;
    Some((middle / CONTEXT_STEP).max(1) * CONTEXT_STEP).filter(|&tokens| tokens > fits && tokens < fails)
}

/// Finds the longest context `model` loads with on an LM Studio server, and leaves it loaded
/// with that length.
///
/// Side effects: unloads and loads the model several times (each a few seconds to a minute);
/// other models stay as they are, so the answer is "what fits next to what is loaded now".
/// Errors: not an LM Studio server, unknown model, or it does not load even with CONTEXT_STEP.
#[tauri::command]
pub async fn model_fit_context(base_url: String, api_key: Option<String>, model: String) -> Result<ContextFit, String> {
    let root = server_root(&base_url);
    let list = send(reqwest::Client::new().get(format!("{root}/api/v1/models")), api_key.clone(), LIST_TIMEOUT)
        .await
        .map_err(|_| "Finding what fits works with LM Studio only.".to_string())?;
    let max_tokens = trained_context(&list, &model).ok_or("The server does not say how long this model's context can be.")?;

    let mut tries = Vec::new();
    let attempt = |tokens: u32| {
        let (root, api_key, model) = (root.clone(), api_key.clone(), model.clone());
        async move { try_load(&root, api_key, &model, tokens).await }
    };
    // Most often the whole length fits or the smallest does not: two tries settle those cases.
    let full = attempt(max_tokens).await?;
    tries.push(ContextTry { tokens: max_tokens, fits: full });
    if full {
        return Ok(ContextFit { tokens: max_tokens, max_tokens, tries });
    }
    let (mut fits, mut fails) = (0, max_tokens);
    while let Some(tokens) = next_try(fits, fails) {
        let loaded = attempt(tokens).await?;
        tries.push(ContextTry { tokens, fits: loaded });
        if loaded { fits = tokens } else { fails = tokens }
    }
    if fits == 0 {
        return Err(format!("The model does not load even with {CONTEXT_STEP} tokens of context. Free some memory by unloading other models."));
    }
    // The last try may have failed: load the answer again so the model is ready to use.
    if tries.last().is_some_and(|last| !last.fits) && !attempt(fits).await? {
        return Err("The model loaded during the search but not afterwards. Try again.".into());
    }
    Ok(ContextFit { tokens: fits, max_tokens, tries })
}

/// The trained context length of `model` in LM Studio's model list.
fn trained_context(list: &Value, model: &str) -> Option<u32> {
    let entry = list["models"].as_array()?.iter().find(|m| m["key"] == model)?;
    entry["max_context_length"].as_u64().map(|n| n.min(u32::MAX as u64) as u32)
}

/// Unloads every instance of `model`, then loads it with `tokens` of context.
/// Ok(false) when the server refused the load (not enough memory); Err for anything else.
async fn try_load(root: &str, api_key: Option<String>, model: &str, tokens: u32) -> Result<bool, String> {
    let client = reqwest::Client::new();
    let list = send(client.get(format!("{root}/api/v1/models")), api_key.clone(), LIST_TIMEOUT).await?;
    for instance in lm_studio_instances(&list, model) {
        let request = client.post(format!("{root}/api/v1/models/unload")).json(&serde_json::json!({ "instance_id": instance }));
        send(request, api_key.clone(), LIST_TIMEOUT).await?;
    }
    let request = client.post(format!("{root}/api/v1/models/load")).json(&lm_studio_load_body(model, Some(tokens)));
    match send(request, api_key, TRY_TIMEOUT).await {
        Ok(body) => Ok(body["status"] == "loaded"),
        // LM Studio answers a load that does not fit with an error status ("model_load_failed").
        Err(message) if message.starts_with("The server said") => Ok(false),
        Err(message) => Err(message),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// Runs the search against a fake "it fits up to `limit`" rule, like the command does.
    fn search(max: u32, limit: u32) -> (u32, usize) {
        let mut tries = 1;
        if max <= limit {
            return (max, tries);
        }
        let (mut fits, mut fails) = (0, max);
        while let Some(tokens) = next_try(fits, fails) {
            tries += 1;
            if tokens <= limit { fits = tokens } else { fails = tokens }
        }
        (fits, tries)
    }

    #[test]
    fn finds_the_longest_length_that_fits_in_a_few_loads() {
        // The measured qwen3.8-27b case: fits 147,456, fails 163,840.
        let (found, tries) = search(262_144, 150_000);
        assert_eq!(found, 147_456);
        assert!(tries <= 8, "took {tries} loads");
        assert_eq!(search(262_144, 300_000), (262_144, 1));
        assert_eq!(search(32_768, 4_096).0, 4_096);
        assert_eq!(search(32_768, 100).0, 0);
    }

    #[test]
    fn next_try_stays_on_the_step_and_between_the_bounds() {
        assert_eq!(next_try(0, 262_144), Some(131_072));
        assert_eq!(next_try(131_072, 196_608), Some(163_840));
        assert_eq!(next_try(147_456, 151_552), None);
        assert_eq!(next_try(0, CONTEXT_STEP), None);
    }

    #[test]
    fn reads_the_trained_length_from_the_model_list() {
        let list = json!({ "models": [{ "key": "a", "max_context_length": 262144 }, { "key": "b" }] });
        assert_eq!(trained_context(&list, "a"), Some(262_144));
        assert_eq!(trained_context(&list, "b"), None);
        assert_eq!(trained_context(&list, "c"), None);
    }
}
