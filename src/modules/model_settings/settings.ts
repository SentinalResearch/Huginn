/**
 * `model_settings` module: the shape of the model settings, their defaults, and pure helpers.
 *
 * No Tauri or React here, so everything is tested directly in settings.test.ts.
 */

/** A model server the person has added, such as Ollama on this Mac or LM Studio on a PC. */
export interface Endpoint {
  /** Stable id, used by roles to point at this endpoint. */
  id: string;
  /** Name shown in the app, for example "LM Studio · PC". */
  name: string;
  /** Server address, for example http://localhost:11434/v1. "/v1" is optional. */
  baseUrl: string;
  /** Optional API key. Local servers usually need none. */
  apiKey: string;
}

/**
 * The three jobs a model can do (see the design doc):
 * - completions: ghost text while typing. Must be fast, so a small model.
 * - mentor: reviews, hints and explanations. A larger model, answering quickly.
 * - planner: Kickoff planning and project management. Can take time to think.
 */
export type Role = "completions" | "mentor" | "planner";

/** All roles, in the order they are shown. */
export const ROLES: Role[] = ["completions", "mentor", "planner"];

/**
 * How much a thinking model (Qwen 3, Gemma 4, ...) thinks before it answers.
 * Thinking gives better answers to hard questions but can take many times longer.
 * "auto" lets the model decide; models without thinking ignore this.
 */
export type Thinking = "off" | "low" | "medium" | "high" | "auto";

/** All thinking levels, in the order they are shown. */
export const THINKING_LEVELS: Thinking[] = ["off", "low", "medium", "high", "auto"];

/** Which model does a role, and how it answers. */
export interface RoleChoice {
  endpointId: string;
  /** Empty means "not chosen yet". */
  model: string;
  thinking: Thinking;
  /** Longest answer, in tokens (about ¾ of a word each). Thinking counts toward it. */
  maxTokens: number;
  /** 0 = same careful answer each time, 1 = more varied. */
  temperature: number;
}

/**
 * How much the ghost text gives away:
 * - line: the full next line of code, accepted with Tab.
 * - hint: a short comment describing the next step; the person writes the code.
 * - off: no suggestions while typing.
 */
export type HelpLevel = "line" | "hint" | "off";

/** Everything saved in model-settings.json. */
export interface ModelSettings {
  endpoints: Endpoint[];
  roles: Record<Role, RoleChoice>;
  helpLevel: HelpLevel;
  /**
   * The context length (tokens) to load each model with, by "endpointId|model". Found with
   * "Find what fits" (model_context.rs) or left out for the server's default. Per model, not
   * per role, because a model is loaded once and every role using it shares that length.
   */
  contextLengths: Record<string, number>;
}

/**
 * Starting options per role. The Mentor answers without thinking so it feels quick; the
 * Planner thinks, because a plan is worth waiting a little for.
 */
export const ROLE_DEFAULTS: Record<Role, RoleChoice> = {
  completions: { endpointId: "", model: "", thinking: "off", maxTokens: 64, temperature: 0.1 },
  mentor: { endpointId: "", model: "", thinking: "off", maxTokens: 1500, temperature: 0.3 },
  planner: { endpointId: "", model: "", thinking: "medium", maxTokens: 6000, temperature: 0.4 },
};

/** What the app starts with: Ollama on this Mac and LM Studio on the PC, no models chosen yet. */
export const DEFAULT_SETTINGS: ModelSettings = {
  endpoints: [
    { id: "ollama", name: "Ollama · this Mac", baseUrl: "http://localhost:11434/v1", apiKey: "" },
    { id: "lmstudio", name: "LM Studio · PC", baseUrl: "http://192.168.50.1:1234/v1", apiKey: "" },
  ],
  roles: ROLE_DEFAULTS,
  helpLevel: "hint",
  contextLengths: {},
};

/**
 * Reads saved settings text into a full ModelSettings, filling in anything missing from the
 * defaults (including options added in newer versions). Bad files fall back to defaults.
 */
export function parseSettings(json: string | null): ModelSettings {
  if (!json) return DEFAULT_SETTINGS;
  try {
    const saved = JSON.parse(json) as Partial<ModelSettings>;
    const savedRoles = (saved.roles ?? {}) as Partial<Record<Role, Partial<RoleChoice>>>;
    const roles = Object.fromEntries(ROLES.map((role) => [role, { ...ROLE_DEFAULTS[role], ...(savedRoles[role] ?? {}) }])) as Record<Role, RoleChoice>;
    return {
      endpoints: Array.isArray(saved.endpoints) ? saved.endpoints : DEFAULT_SETTINGS.endpoints,
      roles,
      helpLevel: saved.helpLevel ?? DEFAULT_SETTINGS.helpLevel,
      contextLengths: cleanContextLengths(saved.contextLengths),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/**
 * The context window assumed when the server doesn't say how large it is (the model is not loaded
 * yet, or the server can't tell): Ollama's smallest default. Too low only means less code is
 * sent; too high means the server refuses the question.
 */
export const DEFAULT_CONTEXT_TOKENS = 4096;

/** Keeps only whole, positive token counts from a saved contextLengths map; anything else reads as {}. */
function cleanContextLengths(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value).filter(([, tokens]) => Number.isInteger(tokens) && (tokens as number) > 0)) as Record<string, number>;
}

/**
 * "147k" for 147,456 tokens, "8k" for 8,192, "512" below a thousand: short enough for a model
 * row. Thousands, not 1,024s, so the number reads like the full count the server shows.
 */
export function formatTokens(tokens: number): string {
  return tokens >= 1000 ? `${Math.round(tokens / 1000)}k` : String(tokens);
}

/** The options sent with a chat request, as Rust's `ChatOptions` expects them. */
export interface ChatOptions {
  maxTokens: number;
  temperature: number | null;
  /** "none" turns thinking off; null lets the model decide. */
  reasoningEffort: string | null;
  /**
   * JSON mode: the answer must be JSON of this shape (sent as `response_format`; see
   * model_client.rs). Leave out for a free text answer. The shapes live in the prompts module
   * (schemas.ts), next to the prompts that ask for them. A server without JSON mode is asked
   * again without it, so callers still read the answer with their forgiving JSON readers.
   */
  jsonSchema?: JsonSchema | null;
}

/** The shape a JSON answer must have: a short name and a JSON Schema object. */
export interface JsonSchema {
  /** For example "hint_ladder". Letters, digits, "_" and "-". */
  name: string;
  /** A JSON Schema object (type, properties, required, ...). */
  schema: Record<string, unknown>;
}

/**
 * Turns a role's choices into request options. Both Ollama and LM Studio accept
 * `reasoning_effort`; "none" is the value that switches thinking off.
 */
export function chatOptionsFor(choice: RoleChoice): ChatOptions {
  const effort = choice.thinking === "auto" ? null : choice.thinking === "off" ? "none" : choice.thinking;
  return { maxTokens: choice.maxTokens, temperature: choice.temperature, reasoningEffort: effort };
}

/** Names that suggest a model is not for chat or code (embeddings, speech, images). */
const NOT_A_CHAT_MODEL = /embed|whisper|tts|rerank|vision-only/i;

/**
 * Suggests a model for a role from what an endpoint offers, so the app works on first launch.
 * Completions prefers a model with "coder" in its name; mentor and planner prefer any other
 * chat model (usually bigger), falling back to a coder model. Returns "" if nothing fits.
 * Pass loaded models first: they answer right away.
 */
export function suggestModel(role: Role, models: string[]): string {
  const usable = models.filter((m) => !NOT_A_CHAT_MODEL.test(m));
  const coders = usable.filter((m) => /coder|code/i.test(m));
  if (role === "completions") return coders[0] ?? usable[0] ?? "";
  const others = usable.filter((m) => !coders.includes(m));
  return others[0] ?? coders[0] ?? "";
}

/** A kind of local server the person can add with one click, at its usual address on this Mac. */
export interface ServerPreset {
  name: string;
  baseUrl: string;
  /** Where to find its API key, when it always needs one; "" when it doesn't. */
  keyHint: string;
}

/** The local servers offered under "Model servers". Ports are each server's default. */
export const SERVER_PRESETS: ServerPreset[] = [
  { name: "Unsloth", baseUrl: "http://localhost:8888/v1", keyHint: "Unsloth needs a key: in Unsloth Studio, open Settings › API, create one, and paste it here." },
  { name: "LM Studio", baseUrl: "http://localhost:1234/v1", keyHint: "" },
  { name: "Ollama", baseUrl: "http://localhost:11434/v1", keyHint: "" },
  { name: "llama.cpp", baseUrl: "http://localhost:8080/v1", keyHint: "" },
  { name: "vLLM", baseUrl: "http://localhost:8000/v1", keyHint: "" },
];

/** The presets whose address no endpoint has yet, so one server isn't offered twice. */
export function presetsToOffer(existing: Endpoint[]): ServerPreset[] {
  const taken = new Set(existing.map((e) => e.baseUrl.trim().replace("127.0.0.1", "localhost").replace(/\/(v1\/?)?$/, "")));
  return SERVER_PRESETS.filter((preset) => !taken.has(preset.baseUrl.replace(/\/v1$/, "")));
}

/** Makes a new endpoint id that is not used yet, from the endpoint's name. */
export function newEndpointId(name: string, existing: Endpoint[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "endpoint";
  let id = base;
  for (let n = 2; existing.some((e) => e.id === id); n++) id = `${base}-${n}`;
  return id;
}

/**
 * True when `baseUrl` points at another device on the network, not this Mac.
 * macOS asks permission ("Local Network") before an app may reach such addresses.
 */
export function isOtherDevice(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl.trim()).hostname;
    return !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
  } catch {
    return false;
  }
}

/**
 * A plain next step for an endpoint that can't be reached. Most often, for another computer,
 * macOS has not yet allowed the app on the local network.
 */
export function offlineHint(baseUrl: string): string {
  return isOtherDevice(baseUrl)
    ? "Check the server is running there. If it is, open System Settings › Privacy & Security › Local Network and turn on Huginn, then press Check."
    : "Check the server is running on this Mac, then press Check.";
}

/** A size in bytes as a short label: "17.7 GB", "986 MB". Empty for unknown sizes. */
export function formatSize(bytes: number | null | undefined): string {
  if (!bytes) return "";
  const gb = bytes / 1e9;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}
