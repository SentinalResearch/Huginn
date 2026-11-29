/**
 * Tests for localServers.ts: finding and adding the endpoints of Ollama and LM Studio on this Mac.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../model_settings";
import { LOCAL_SERVERS, endpointFor, withEndpoint } from "./localServers";

describe("local model servers", () => {
  it("match the default Ollama endpoint however its address is written", () => {
    const settings = { ...DEFAULT_SETTINGS, endpoints: [{ id: "x", name: "Mine", baseUrl: "http://127.0.0.1:11434", apiKey: "" }] };
    expect(endpointFor(settings, LOCAL_SERVERS.ollama)?.id).toBe("x");
  });

  it("add LM Studio on this Mac when only the PC one is set up", () => {
    const settings = withEndpoint(DEFAULT_SETTINGS, LOCAL_SERVERS.lmstudio);
    expect(settings.endpoints.map((e) => e.id)).toEqual(["ollama", "lmstudio", "lmstudio-mac"]);
    expect(withEndpoint(settings, LOCAL_SERVERS.lmstudio)).toBe(settings);
  });

  it("keep ids unique", () => {
    const settings = { ...DEFAULT_SETTINGS, endpoints: [{ id: "ollama", name: "Ollama · PC", baseUrl: "http://192.168.1.5:11434", apiKey: "" }] };
    expect(withEndpoint(settings, LOCAL_SERVERS.ollama).endpoints[1].id).toBe("ollama-local");
  });
});
