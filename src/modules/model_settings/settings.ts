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
 * - mentor: reviews, hints and explanations. A larger model.
 * - planner: Kickoff planning and project management. Can share the mentor's model.
 */
export type Role = "completions" | "mentor" | "planner";

/** All roles, in the order they are shown. */
export const ROLES: Role[] = ["completions", "mentor", "planner"];

/** Which model on which endpoint does a role. An empty `model` means "not chosen yet". */
export interface RoleChoice {
  endpointId: string;
  model: string;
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
}

/** What the app starts with: Ollama on this Mac and LM Studio on the PC, no models chosen yet. */
export const DEFAULT_SETTINGS: ModelSettings = {
  endpoints: [
    { id: "ollama", name: "Ollama · this Mac", baseUrl: "http://localhost:11434/v1", apiKey: "" },
    { id: "lmstudio", name: "LM Studio · PC", baseUrl: "http://192.168.50.1:1234/v1", apiKey: "" },
  ],
  roles: {
    completions: { endpointId: "", model: "" },
    mentor: { endpointId: "", model: "" },
    planner: { endpointId: "", model: "" },
  },
  helpLevel: "hint",
};

/**
 * Reads saved settings text into a full ModelSettings, filling in anything missing from the
 * defaults. Bad or old files fall back to defaults instead of breaking the app.
 */
export function parseSettings(json: string | null): ModelSettings {
  if (!json) return DEFAULT_SETTINGS;
  try {
    const saved = JSON.parse(json) as Partial<ModelSettings>;
    return {
      endpoints: Array.isArray(saved.endpoints) ? saved.endpoints : DEFAULT_SETTINGS.endpoints,
      roles: { ...DEFAULT_SETTINGS.roles, ...(saved.roles ?? {}) },
      helpLevel: saved.helpLevel ?? DEFAULT_SETTINGS.helpLevel,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Names that suggest a model is not for chat or code (embeddings, speech, images). */
const NOT_A_CHAT_MODEL = /embed|whisper|tts|rerank|vision-only/i;

/**
 * Suggests a model for a role from what an endpoint offers, so the app works on first launch.
 * Completions prefers a model with "coder" in its name; mentor and planner prefer any other
 * chat model (usually bigger), falling back to a coder model. Returns "" if nothing fits.
 */
export function suggestModel(role: Role, models: string[]): string {
  const usable = models.filter((m) => !NOT_A_CHAT_MODEL.test(m));
  const coders = usable.filter((m) => /coder|code/i.test(m));
  if (role === "completions") return coders[0] ?? usable[0] ?? "";
  const others = usable.filter((m) => !coders.includes(m));
  return others[0] ?? coders[0] ?? "";
}

/** Makes a new endpoint id that is not used yet, from the endpoint's name. */
export function newEndpointId(name: string, existing: Endpoint[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "endpoint";
  let id = base;
  for (let n = 2; existing.some((e) => e.id === id); n++) id = `${base}-${n}`;
  return id;
}
