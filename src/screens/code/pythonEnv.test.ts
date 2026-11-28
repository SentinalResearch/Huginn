/**
 * Tests for pythonEnv.ts: which Python runs files, and the footer label.
 */
import { describe, expect, it } from "vitest";
import type { ProjectConfig } from "../../modules/project_setup";
import { describePythonEnv, envFolderOf, pythonLabel, pyvenvPathFor, pyvenvVersion } from "./pythonEnv";

const ROOT = "/Users/me/habit-tracker";

/** A `.learneditor.json` as the Start screen writes it. */
function config(python: string, env: ProjectConfig["env"], pythonVersion?: string): ProjectConfig {
  return { version: 1, python, pythonVersion, env };
}

describe("pyvenvVersion", () => {
  it("reads venv's and uv's version lines", () => {
    expect(pyvenvVersion("home = /usr/bin\nversion = 3.12.4\n")).toBe("3.12");
    expect(pyvenvVersion("version_info = 3.13.0\n")).toBe("3.13");
    expect(pyvenvVersion("home = /x")).toBeNull();
  });
});

describe("envFolderOf and pythonLabel", () => {
  it("finds the environment around an interpreter", () => {
    expect(envFolderOf("/p/.venv/bin/python3")).toBe("/p/.venv");
    expect(envFolderOf("python3")).toBeNull();
  });

  it("writes the label like the mockup", () => {
    expect(pythonLabel("3.12", ".venv")).toBe("Python 3.12 (.venv)");
    expect(pythonLabel(null, null)).toBe("Python 3");
  });
});

describe("describePythonEnv", () => {
  it("uses the project's configured venv and its version", () => {
    const venv = config(`${ROOT}/.venv/bin/python`, { kind: "venv", path: `${ROOT}/.venv` }, "3.13.1");
    expect(describePythonEnv({ root: ROOT, config: venv, pyvenvText: null })).toEqual({
      interpreter: `${ROOT}/.venv/bin/python`,
      label: "Python 3.13 (.venv)",
    });
  });

  it("names a Conda env by its env name", () => {
    const conda = config("/opt/conda/envs/data/bin/python", { kind: "conda", name: "data" }, "3.12.2");
    expect(describePythonEnv({ root: ROOT, config: conda, pyvenvText: null }).label).toBe("Python 3.12 (data)");
  });

  it("reads the version from pyvenv.cfg when the config has none", () => {
    const venv = config(`${ROOT}/.venv/bin/python`, { kind: "venv" });
    expect(describePythonEnv({ root: ROOT, config: venv, pyvenvText: "version = 3.11.9" }).label).toBe("Python 3.11 (.venv)");
  });

  it("falls back to the project's .venv, then to python3", () => {
    expect(describePythonEnv({ root: ROOT, config: null, pyvenvText: "version = 3.11.9" })).toEqual({
      interpreter: `${ROOT}/.venv/bin/python`,
      label: "Python 3.11 (.venv)",
    });
    expect(describePythonEnv({ root: ROOT, config: null, pyvenvText: null })).toEqual({ interpreter: "python3", label: "Python 3" });
  });
});

describe("pyvenvPathFor", () => {
  it("looks in the configured environment, else in .venv", () => {
    expect(pyvenvPathFor(ROOT, config("/e/bin/python", { kind: "existing" }))).toBe("/e/pyvenv.cfg");
    expect(pyvenvPathFor(ROOT, config("/x/python", { kind: "venv", path: "/v" }))).toBe("/v/pyvenv.cfg");
    expect(pyvenvPathFor(ROOT, null)).toBe(`${ROOT}/.venv/pyvenv.cfg`);
    expect(pyvenvPathFor(ROOT, config("python3", { kind: "existing" }))).toBeNull();
  });
});
