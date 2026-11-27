/** Tests for settings.ts. */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, newEndpointId, parseSettings, suggestModel } from "./settings";

describe("parseSettings", () => {
  it("uses the defaults when nothing is saved", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("uses the defaults when the file is broken", () => {
    expect(parseSettings("{oops")).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps saved values and fills in missing ones", () => {
    const saved = parseSettings(JSON.stringify({ helpLevel: "off", roles: { mentor: { endpointId: "x", model: "m" } } }));
    expect(saved.helpLevel).toBe("off");
    expect(saved.roles.mentor.model).toBe("m");
    expect(saved.roles.completions).toEqual(DEFAULT_SETTINGS.roles.completions);
    expect(saved.endpoints).toEqual(DEFAULT_SETTINGS.endpoints);
  });
});

describe("suggestModel", () => {
  const models = ["gemma4:12b-mlx", "nomic-embed-text", "qwen2.5-coder:1.5b"];

  it("picks a coder model for completions", () => {
    expect(suggestModel("completions", models)).toBe("qwen2.5-coder:1.5b");
  });

  it("picks a general chat model for the mentor and planner, never an embedding model", () => {
    expect(suggestModel("mentor", models)).toBe("gemma4:12b-mlx");
    expect(suggestModel("planner", ["nomic-embed-text", "qwen2.5-coder:7b"])).toBe("qwen2.5-coder:7b");
  });

  it("returns nothing when there are no models", () => {
    expect(suggestModel("completions", [])).toBe("");
  });
});

describe("newEndpointId", () => {
  it("makes a readable id that is not taken", () => {
    expect(newEndpointId("LM Studio · PC", [])).toBe("lm-studio-pc");
    expect(newEndpointId("Ollama", [{ id: "ollama", name: "", baseUrl: "", apiKey: "" }])).toBe("ollama-2");
  });
});
