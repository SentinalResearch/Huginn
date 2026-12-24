/** Tests for settings.ts. */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, ROLE_DEFAULTS, chatOptionsFor, formatSize, formatTokens, isOtherDevice, newEndpointId, offlineHint, parseSettings, presetsToOffer, suggestModel } from "./settings";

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
    expect(saved.contextLengths).toEqual({});
  });

  it("keeps the context lengths found per model and drops broken ones", () => {
    const saved = parseSettings(JSON.stringify({ contextLengths: { "lmstudio|qwen/qwen3.8-27b": 147456, "x|y": -1, "x|z": "big" } }));
    expect(saved.contextLengths).toEqual({ "lmstudio|qwen/qwen3.8-27b": 147456 });
  });
});

describe("formatTokens", () => {
  it("writes context lengths short, for a model row", () => {
    expect(formatTokens(147456)).toBe("147k");
    expect(formatTokens(262144)).toBe("262k");
    expect(formatTokens(8192)).toBe("8k");
    expect(formatTokens(512)).toBe("512");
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

  it("tells this Mac from other devices, for the Local Network hint", () => {
    expect(isOtherDevice("http://localhost:11434/v1")).toBe(false);
    expect(isOtherDevice("http://192.168.50.1:1234/v1")).toBe(true);
    expect(offlineHint("http://192.168.50.1:1234")).toContain("Local Network");
    expect(offlineHint("http://localhost:11434")).not.toContain("Local Network");
  });

  it("offers the servers not added yet, however their address was typed", () => {
    const added = [{ id: "a", name: "", apiKey: "", baseUrl: "http://127.0.0.1:8888" }, { id: "b", name: "", apiKey: "", baseUrl: "http://localhost:11434/v1/" }];
    expect(presetsToOffer(added).map((p) => p.name)).toEqual(["LM Studio", "llama.cpp", "vLLM"]);
  });

  it("formats model sizes", () => {
    expect(formatSize(17_742_040_464)).toBe("17.7 GB");
    expect(formatSize(986_000_000)).toBe("986 MB");
    expect(formatSize(null)).toBe("");
  });
});
