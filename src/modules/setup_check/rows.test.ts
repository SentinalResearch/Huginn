/**
 * Tests for rows.ts: each Setup check row's colour, sentence and Fix.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type EndpointStatus, type ModelSettings } from "../model_settings";
import type { Item, SetupTools } from "./api";
import { allReady, modelRows, toolRows } from "./rows";

const ok: Item = { state: "ok", detail: "Found.", fix: null };

/** Tools where everything is installed, with `changes` on top. */
function tools(changes: Partial<SetupTools> = {}): SetupTools {
  return { pythonFound: null, pythonFixes: [], managers: { uv: null, conda: null, brew: null, detail: "" }, python: ok, environment: ok, pytest: ok, ruff: ok, basedpyright: ok, memoryBytes: null, ...changes };
}

/** Ollama answering with `models`. */
function ollamaOnline(models: string[]): Record<string, EndpointStatus> {
  return { ollama: { state: "online", models, info: { kind: "ollama", models: [] } }, lmstudio: { state: "offline", error: "no" } };
}

/** Default settings with the Completions and Mentor models chosen on Ollama. */
function chosen(completions: string, mentor: string): ModelSettings {
  const roles = { ...DEFAULT_SETTINGS.roles };
  roles.completions = { ...roles.completions, endpointId: "ollama", model: completions };
  roles.mentor = { ...roles.mentor, endpointId: "ollama", model: mentor };
  return { ...DEFAULT_SETTINGS, roles };
}

describe("tool rows", () => {
  it("are amber while the check runs", () => {
    expect(toolRows(null).map((row) => row.state)).toEqual(["warn", "warn", "warn", "warn", "warn"]);
  });

  it("carry the exact command of an install Fix", () => {
    const pytest: Item = { state: "fail", detail: "pytest is not installed.", fix: { action: "installPytest", command: ".venv/bin/python -m pip install pytest" } };
    const row = toolRows(tools({ pytest })).find((r) => r.id === "pytest");
    expect(row?.fix).toEqual({ kind: "install", action: "installPytest", command: ".venv/bin/python -m pip install pytest" });
  });

  it("send a missing Python to its download page", () => {
    const row = toolRows(tools({ python: { state: "fail", detail: "No Python 3 was found.", fix: null } }))[0];
    expect(row.fix).toEqual({ kind: "page", page: "python", label: "Get Python" });
  });
});

describe("model rows", () => {
  it("say no server answered, with Ollama's download page", () => {
    const statuses: Record<string, EndpointStatus> = { ollama: { state: "offline", error: "x" }, lmstudio: { state: "offline", error: "y" } };
    const [server, completions] = modelRows({ settings: DEFAULT_SETTINGS, statuses });
    expect(server.state).toBe("fail");
    expect(server.fix).toEqual({ kind: "page", page: "ollama", label: "Get Ollama" });
    expect(completions.detail).toBe("No model chosen yet, so ghost text is off.");
  });

  it("are green when both models are chosen and on the server", () => {
    const rows = modelRows({ settings: chosen("qwen2.5-coder:1.5b", "qwen2.5-coder:7b"), statuses: ollamaOnline(["qwen2.5-coder:1.5b", "qwen2.5-coder:7b"]) });
    expect(rows.map((row) => row.state)).toEqual(["ok", "ok", "ok"]);
    expect(allReady(rows)).toBe(true);
  });

  it("offer Get models when the chosen model isn't on the server", () => {
    const rows = modelRows({ settings: chosen("qwen2.5-coder:1.5b", "gone:7b"), statuses: ollamaOnline(["qwen2.5-coder:1.5b"]) });
    expect(rows[2].state).toBe("fail");
    expect(rows[2].fix?.kind).toBe("models");
    expect(allReady(rows)).toBe(false);
  });
});
