/**
 * `model_settings` module: what the UI needs to know about OpenRouter, the one cloud service
 * Huginn can use. Off until the person turns it on in Settings › Models (CloudSection.tsx).
 *
 * The rules that protect the person (key, free models only, no data collection) are enforced in
 * Rust, src-tauri/src/cloud.rs. This file only recognises a cloud endpoint, so the app can label
 * it and hold back questions nobody asked for. Pure; tested in cloud.test.ts.
 */
import type { Endpoint, ModelSettings, Role } from "./settings";
import { ROLES, newEndpointId } from "./settings";

/** Where a person makes an OpenRouter key. */
export const OPENROUTER_KEYS_PAGE = "openrouter.ai/keys";

/** The endpoint added when cloud models are turned on. Its key is in the macOS Keychain, never here. */
const OPENROUTER = { name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", apiKey: "" };

/** True when an address points at OpenRouter, even typed without "https://". */
export function isCloudAddress(baseUrl: string): boolean {
  return /^\s*([a-z]+:\/\/)?([^/\s]*[.@])?openrouter\.ai\.?([:/?#]|\s*$)/i.test(baseUrl);
}

/** True when what is sent to `endpoint` leaves this Mac for the internet. */
export function isCloud(endpoint: Endpoint): boolean {
  return isCloudAddress(endpoint.baseUrl);
}

/**
 * True when `role` may use `endpoint`. Completions stays local: ghost text asks at nearly every
 * pause in typing, which would send code all the time and use up a day's free questions.
 */
export function mayUse(role: Role, endpoint: Endpoint): boolean {
  return role !== "completions" || !isCloud(endpoint);
}

/** Settings with OpenRouter added; unchanged when it is there already. No role is switched to it. */
export function withCloud(settings: ModelSettings): ModelSettings {
  if (settings.endpoints.some(isCloud)) return settings;
  return { ...settings, endpoints: [...settings.endpoints, { id: newEndpointId(OPENROUTER.name, settings.endpoints), ...OPENROUTER }] };
}

/** Settings without OpenRouter; roles that used it have no model again, so a local one is suggested. */
export function withoutCloud(settings: ModelSettings): ModelSettings {
  const removed = new Set(settings.endpoints.filter(isCloud).map((endpoint) => endpoint.id));
  const roles = { ...settings.roles };
  for (const role of ROLES) {
    if (removed.has(roles[role].endpointId)) roles[role] = { ...roles[role], endpointId: "", model: "" };
  }
  return { ...settings, roles, endpoints: settings.endpoints.filter((endpoint) => !removed.has(endpoint.id)) };
}
