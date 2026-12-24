/** Tests for cloud.ts: recognising OpenRouter, turning it on and off, and which roles may use it. */
import { describe, expect, it } from "vitest";
import { isCloudAddress, mayUse, withCloud, withoutCloud } from "./cloud";
import { DEFAULT_SETTINGS, parseSettings } from "./settings";

describe("cloud models", () => {
  it("are off by default", () => {
    expect(DEFAULT_SETTINGS.endpoints.some((e) => isCloudAddress(e.baseUrl))).toBe(false);
    expect(parseSettings(null).endpoints.some((e) => isCloudAddress(e.baseUrl))).toBe(false);
  });

  it("are recognised however the address is typed", () => {
    for (const address of ["https://openrouter.ai/api/v1", " HTTP://OpenRouter.ai", "openrouter.ai/api/v1", "https://eu.openrouter.ai/api/v1", "https://openrouter.ai:443"]) expect(isCloudAddress(address), address).toBe(true);
    for (const address of ["http://localhost:11434/v1", "http://192.168.1.5:1234", "http://notopenrouter.ai", "http://openrouter.ai.lan:1234"]) expect(isCloudAddress(address), address).toBe(false);
  });

  it("are added once, without a key in the settings and without changing a role", () => {
    const on = withCloud(DEFAULT_SETTINGS);
    expect(on.endpoints[2]).toEqual({ id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", apiKey: "" });
    expect(on.roles).toEqual(DEFAULT_SETTINGS.roles);
    expect(withCloud(on)).toBe(on);
  });

  it("leave no trace when turned off, and other roles keep their model", () => {
    const on = withCloud(DEFAULT_SETTINGS);
    const roles = { ...on.roles, mentor: { ...on.roles.mentor, endpointId: "openrouter", model: "a/b:free" }, planner: { ...on.roles.planner, endpointId: "ollama", model: "gemma" } };
    const off = withoutCloud({ ...on, roles });
    expect(off.endpoints).toEqual(DEFAULT_SETTINGS.endpoints);
    expect([off.roles.mentor.model, off.roles.planner.model]).toEqual(["", "gemma"]);
  });

  it("never write ghost text", () => {
    const [ollama, , openRouter] = withCloud(DEFAULT_SETTINGS).endpoints;
    expect([mayUse("completions", openRouter), mayUse("mentor", openRouter), mayUse("completions", ollama)]).toEqual([false, true, true]);
  });
});
