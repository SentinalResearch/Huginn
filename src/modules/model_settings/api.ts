/**
 * `model_settings` module: the calls into the Rust half
 * (src-tauri/src/model_client.rs, model_stream.rs, model_server.rs and model_settings.rs).
 * The only file in this module that talks to Tauri.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ChatOptions, Endpoint } from "./settings";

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
  /** "stop" (finished), "length" (hit the length limit), "cancelled", or "". */
  finish: string;
}

/** One model on a server, as Rust's `model_server::ServerModel` sends it. */
export interface ServerModel {
  id: string;
  loaded: boolean;
  sizeBytes: number | null;
  /** "llm" (chat and code) or "embedding" (search only; cannot chat). */
  kind: string;
  /** Thinking levels the model accepts, when the server says. */
  thinkingOptions: string[];
  /** The longest context the model was trained for, in tokens, when the server says (LM Studio). */
  maxContext: number | null;
  /** The context it is loaded with now, in tokens, when loaded and the server says. */
  loadedContext: number | null;
}

/** What "Find what fits" found, as Rust's `model_context::ContextFit` sends it. */
export interface ContextFit {
  /** The longest context that loaded, in tokens; the model is left loaded with it. */
  tokens: number;
  /** The longest the model was trained for. */
  maxTokens: number;
  /** Each length tried, in order. */
  tries: { tokens: number; fits: boolean }[];
}

/** A server and its models, as Rust's `model_server::ServerInfo` sends it. */
export interface ServerInfo {
  /** "lmstudio" and "ollama" can load and unload models; "openai" cannot. */
  kind: "lmstudio" | "ollama" | "openai";
  models: ServerModel[];
}

/** Rust expects "no key" as null, not an empty string. */
function keyOf(endpoint: Endpoint): string | null {
  return endpoint.apiKey.trim() ? endpoint.apiKey : null;
}

/** What kind of server `endpoint` is, and its models with their loaded state. */
export function serverInfo(endpoint: Endpoint): Promise<ServerInfo> {
  return invoke<ServerInfo>("model_server_info", { baseUrl: endpoint.baseUrl, apiKey: keyOf(endpoint) });
}

/**
 * Loads `model` into memory and resolves when it is ready. Can take a minute for big models.
 * `contextLength` (tokens) is used by LM Studio; leave it out for the server's default.
 */
export function loadModel(endpoint: Endpoint, kind: string, model: string, contextLength?: number): Promise<void> {
  return invoke<void>("model_load", { baseUrl: endpoint.baseUrl, apiKey: keyOf(endpoint), kind, model, contextLength: contextLength ?? null });
}

/**
 * Measures the longest context `model` loads with on an LM Studio server by loading it a few
 * times (about a minute for a 27B model), and leaves it loaded with that length.
 */
export function fitContext(endpoint: Endpoint, model: string): Promise<ContextFit> {
  return invoke<ContextFit>("model_fit_context", { baseUrl: endpoint.baseUrl, apiKey: keyOf(endpoint), model });
}

/** Frees the memory `model` uses. */
export function unloadModel(endpoint: Endpoint, kind: string, model: string): Promise<void> {
  return invoke<void>("model_unload", { baseUrl: endpoint.baseUrl, apiKey: keyOf(endpoint), kind, model });
}

/** Asks for a whole chat answer at once. For short jobs; long answers should stream. */
export function chat(endpoint: Endpoint, model: string, messages: ChatMessage[], options: ChatOptions): Promise<ModelReply> {
  return invoke<ModelReply>("model_chat", { baseUrl: endpoint.baseUrl, apiKey: keyOf(endpoint), model, messages, options });
}

/** Asks `model` for the code between `prefix` and `suffix` (fill-in-the-middle). */
export function completeCode(endpoint: Endpoint, model: string, prefix: string, suffix: string, maxTokens: number): Promise<ModelReply> {
  return invoke<ModelReply>("model_complete_code", { baseUrl: endpoint.baseUrl, apiKey: keyOf(endpoint), model, prefix, suffix, maxTokens });
}

/** A streaming answer in progress. */
export interface ChatStream {
  /** Resolves with the whole reply when the answer ends (or is stopped). */
  done: Promise<ModelReply>;
  /** Asks the model to stop. `done` then resolves with what arrived so far. */
  stop: () => void;
}

/** Must match `STREAM_EVENT` in model_stream.rs. */
const STREAM_EVENT = "model-stream";

/** One streamed piece, as Rust's `model_stream::StreamEvent` sends it. */
interface StreamEvent {
  requestId: string;
  kind: "reasoning" | "text";
  text: string;
}

/**
 * Streams a chat answer: `onPiece` is called with each bit of thinking or answer text as it
 * arrives. Each stream gets its own random id, so several can run at once without mixing.
 */
export function streamChat(
  endpoint: Endpoint,
  model: string,
  messages: ChatMessage[],
  options: ChatOptions,
  onPiece: (kind: "reasoning" | "text", text: string) => void,
): ChatStream {
  const requestId = crypto.randomUUID();
  const done = (async () => {
    // Start listening before the request, so no early piece is missed.
    const stopListening = await listen<StreamEvent>(STREAM_EVENT, (event) => {
      if (event.payload.requestId === requestId) onPiece(event.payload.kind, event.payload.text);
    });
    try {
      return await invoke<ModelReply>("model_chat_stream", {
        requestId,
        baseUrl: endpoint.baseUrl,
        apiKey: keyOf(endpoint),
        model,
        messages,
        options,
      });
    } finally {
      stopListening();
    }
  })();
  return { done, stop: () => void invoke("model_cancel", { requestId }) };
}

/** Loads the saved settings text, or null on first launch. */
export function loadSettingsText(): Promise<string | null> {
  return invoke<string | null>("model_settings_load");
}

/** Saves the settings text. Side effect: writes model-settings.json. */
export function saveSettingsText(json: string): Promise<void> {
  return invoke<void>("model_settings_save", { json });
}

/** Must match `PULL_EVENT` in model_pull.rs. */
const PULL_EVENT = "model-pull";

/** One progress line of a model download, as Rust's `model_pull::PullEvent` sends it. */
export interface PullEvent {
  requestId: string;
  /** Ollama's words, e.g. "pulling manifest", "pulling 6a0746a1ec1a", "success". */
  status: string;
  /** The layer being downloaded ("" when none), so several layers can be added up. */
  digest: string;
  /** Bytes of this layer so far, and its size, when Ollama says. */
  completed: number | null;
  total: number | null;
}

/** A model download in progress. */
export interface ModelPull {
  /** Resolves with "success", or "cancelled" after `stop`. Rejects with Ollama's reason. */
  done: Promise<"success" | "cancelled">;
  /** Stops the download. Ollama keeps what it has, so pulling again resumes. */
  stop: () => void;
}

/**
 * Downloads `model` into the Ollama server at `baseUrl` (Ollama's own `/api/pull`, not the
 * OpenAI-compatible API, which cannot download; see model_pull.rs). `onEvent` gets each
 * progress line. Side effects: Ollama downloads the model (one to several GB) onto this Mac.
 * Call it only from a click.
 */
export function pullModel(baseUrl: string, model: string, onEvent: (event: PullEvent) => void): ModelPull {
  const requestId = crypto.randomUUID();
  const done = (async () => {
    // Listen before asking, so no early line is missed.
    const stopListening = await listen<PullEvent>(PULL_EVENT, (event) => {
      if (event.payload.requestId === requestId) onEvent(event.payload);
    });
    try {
      const result = await invoke<{ finish: "success" | "cancelled" }>("model_pull", { requestId, baseUrl, model });
      return result.finish;
    } finally {
      stopListening();
    }
  })();
  // The download shares model_stream's stop flags, so the same cancel command stops it.
  return { done, stop: () => void invoke("model_cancel", { requestId }) };
}

/**
 * Checks an OpenRouter key and keeps it in the macOS Keychain (Rust: cloud.rs, `cloud_key_save`).
 * Sends the key, and nothing else, to openrouter.ai. Rejects with a readable reason.
 */
export function saveCloudKey(key: string): Promise<void> {
  return invoke<void>("cloud_key_save", { key });
}

/** Deletes the OpenRouter key from the Keychain (Rust: `cloud_key_delete`). Fine when there is none. */
export function deleteCloudKey(): Promise<void> {
  return invoke<void>("cloud_key_delete");
}
