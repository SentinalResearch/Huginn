/**
 * `model_settings` module: the calls into the Rust half
 * (src-tauri/src/model_client.rs and src-tauri/src/model_settings.rs).
 * The only file in this module that talks to Tauri.
 */
import { invoke } from "@tauri-apps/api/core";
import type { Endpoint } from "./settings";

/** One chat message, as the OpenAI-compatible API expects it. */
export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** A model's answer, as Rust's `model_client::ModelReply` sends it. */
export interface ModelReply {
  /** The answer. Can be empty if a thinking model ran out of tokens while thinking. */
  text: string;
  /** Separate thinking text, for models that send it. */
  reasoning: string;
  /** How long the call took. */
  millis: number;
}

/** Turns an empty API key into "no key", which Rust expects as null. */
function keyOf(endpoint: Endpoint): string | null {
  return endpoint.apiKey.trim() ? endpoint.apiKey : null;
}

/** Lists the model ids `endpoint` offers. Rejects with a readable message if it is offline. */
export function listModels(endpoint: Endpoint): Promise<string[]> {
  return invoke<string[]>("model_list", { baseUrl: endpoint.baseUrl, apiKey: keyOf(endpoint) });
}

/** Asks `model` on `endpoint` for a chat answer, using at most `maxTokens` tokens. */
export function chat(endpoint: Endpoint, model: string, messages: ChatMessage[], maxTokens: number): Promise<ModelReply> {
  return invoke<ModelReply>("model_chat", { baseUrl: endpoint.baseUrl, apiKey: keyOf(endpoint), model, messages, maxTokens });
}

/** Asks `model` for the code between `prefix` and `suffix` (fill-in-the-middle). */
export function completeCode(
  endpoint: Endpoint,
  model: string,
  prefix: string,
  suffix: string,
  maxTokens: number,
): Promise<ModelReply> {
  return invoke<ModelReply>("model_complete_code", {
    baseUrl: endpoint.baseUrl,
    apiKey: keyOf(endpoint),
    model,
    prefix,
    suffix,
    maxTokens,
  });
}

/** Loads the saved settings text, or null on first launch. */
export function loadSettingsText(): Promise<string | null> {
  return invoke<string | null>("model_settings_load");
}

/** Saves the settings text. Side effect: writes model-settings.json. */
export function saveSettingsText(json: string): Promise<void> {
  return invoke<void>("model_settings_save", { json });
}
