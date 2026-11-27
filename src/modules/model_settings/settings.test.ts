/** Tests for settings.ts. */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, ROLE_DEFAULTS, chatOptionsFor, formatSize, newEndpointId, parseSettings, suggestModel } from "./settings";

describe("parseSettings", () => {
  it("uses the defaults when nothing is saved", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("uses the defaults when the file is broken", () => {
    expect(parseSettings("{oops")).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps saved values and fills in missing ones, including newer options", () => {
    // A file saved before thinking options existed.
    const saved = parseSettings(JSON.stringify({ helpLevel: "off", roles: { mentor: { endpointId: "x", model: "m" } } }));
    expect(saved.helpLevel).toBe("off");
    expect(saved.roles.mentor).toEqual({ ...ROLE_DEFAULTS.mentor, endpointId: "x", model: "m" });
    expect(saved.roles.completions).toEqual(ROLE_DEFAULTS.completions);
    expect(saved.endpoints).toEqual(DEFAULT_SETTINGS.endpoints);
  });
});

describe("chatOptionsFor", () => {
  it("turns thinking off with reasoning effort none", () => {
    expect(chatOptionsFor(ROLE_DEFAULTS.mentor).reasoningEffort).toBe("none");
  });

  it("passes a thinking level through, and leaves auto to the model", () => {
    expect(chatOptionsFor(ROLE_DEFAULTS.planner).reasoningEffort).toBe("medium");
    expect(chatOptionsFor({ ...ROLE_DEFAULTS.planner, thinking: "auto" }).reasoningEffort).toBeNull();
  });

  it("the Mentor does not think by default and the Planner does", () => {
    expect(ROLE_DEFAULTS.mentor.thinking).toBe("off");
    expect(ROLE_DEFAULTS.planner.thinking).not.toBe("off");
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

describe("helpers", () => {
  it("makes a readable endpoint id that is not taken", () => {
    expect(newEndpointId("LM Studio · PC", [])).toBe("lm-studio-pc");
    expect(newEndpointId("Ollama", [{ id: "ollama", name: "", baseUrl: "", apiKey: "" }])).toBe("ollama-2");
  });

  it("formats model sizes", () => {
    expect(formatSize(17_742_040_464)).toBe("17.7 GB");
    expect(formatSize(986_000_000)).toBe("986 MB");
    expect(formatSize(null)).toBe("");
  });
});
