/**
 * `setup_check` module: the two model servers a learner is likely to run on this Mac, and how
 * they become endpoints in the model settings.
 *
 * Ollama listens on port 11434 and LM Studio on port 1234 by default. The Setup check asks both
 * addresses directly (so it finds a server even when the settings point elsewhere) and, when one
 * answers that the settings don't have yet, adds it as an endpoint. Pure, tested in
 * localServers.test.ts.
 */
import type { Endpoint, ModelSettings } from "../model_settings";

/** A model server app that can run on this Mac. */
export interface LocalServer {
  kind: "ollama" | "lmstudio";
  /** The endpoint added for it. */
  endpoint: Endpoint;
}

/** Ollama and LM Studio at their default addresses on this Mac. */
export const LOCAL_SERVERS: Record<LocalServer["kind"], LocalServer> = {
  ollama: { kind: "ollama", endpoint: { id: "ollama", name: "Ollama · this Mac", baseUrl: "http://localhost:11434/v1", apiKey: "" } },
  lmstudio: { kind: "lmstudio", endpoint: { id: "lmstudio-mac", name: "LM Studio · this Mac", baseUrl: "http://localhost:1234/v1", apiKey: "" } },
};

/** "localhost:11434" from any way of writing the address, so two spellings match. */
function hostAndPort(baseUrl: string): string {
  try {
    const url = new URL(baseUrl.trim());
    const host = url.hostname === "127.0.0.1" ? "localhost" : url.hostname;
    return `${host}:${url.port}`;
  } catch {
    return baseUrl;
  }
}

/** The settings' endpoint for `server` (same address, with or without /v1), or undefined. */
export function endpointFor(settings: ModelSettings, server: LocalServer): Endpoint | undefined {
  const wanted = hostAndPort(server.endpoint.baseUrl);
  return settings.endpoints.find((endpoint) => hostAndPort(endpoint.baseUrl) === wanted);
}

/** Settings that include an endpoint for `server`: unchanged when they already have one. */
export function withEndpoint(settings: ModelSettings, server: LocalServer): ModelSettings {
  if (endpointFor(settings, server)) return settings;
  // Keep ids unique if the person once named another endpoint "ollama".
  const taken = settings.endpoints.some((endpoint) => endpoint.id === server.endpoint.id);
  const endpoint = taken ? { ...server.endpoint, id: `${server.endpoint.id}-local` } : server.endpoint;
  return { ...settings, endpoints: [...settings.endpoints, endpoint] };
}
