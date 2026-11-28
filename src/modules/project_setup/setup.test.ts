/**
 * Tests for the `project_setup` pure helpers (setup.ts). They read as examples of the text the
 * New project panel shows for what was found on a Mac.
 */
import { describe, expect, it } from "vitest";
import type { CondaInfo, PythonFound } from "./api";
import { condaNameFrom, condaNameProblem, envChoiceFor, envHint, envOptions, expandTilde, joinPath, madeLineTail, nameProblem, shortVersion, tildePath } from "./setup";

const HOME = "/Users/me";
const brew: PythonFound = { path: "/opt/homebrew/bin/python3.13", version: "3.13.1", label: "/opt/homebrew/bin/python3.13 (3.13.1)" };
const pyenv: PythonFound = { path: "/Users/me/.pyenv/versions/3.12.4/bin/python", version: "3.12.4", label: "~/.pyenv/versions/3.12.4/bin/python (3.12.4)" };
const apple: PythonFound = { path: "/usr/bin/python3", version: "3.12.1", label: "/usr/bin/python3 (3.12.1)" };
const conda: CondaInfo = {
  conda: "/Users/me/miniconda3/bin/conda",
  envs: [
    { name: "base", path: "/Users/me/miniconda3", version: "3.11.5" },
    { name: "data", path: "/Users/me/miniconda3/envs/data", version: null },
  ],
};
const noConda: CondaInfo = { conda: null, envs: [] };

describe("paths", () => {
  it("shortens and expands the home folder", () => {
    expect(tildePath("/Users/me/Projects", HOME)).toBe("~/Projects");
    expect(tildePath("/Users/meg/Projects", HOME)).toBe("/Users/meg/Projects");
    expect(expandTilde("~/Projects", HOME)).toBe("/Users/me/Projects");
    expect(joinPath("~/Projects/", "habit-tracker")).toBe("~/Projects/habit-tracker");
  });

  it("names a version the way people say it", () => {
    expect(shortVersion("3.12.4")).toBe("3.12");
  });
});

describe("nameProblem", () => {
  it("accepts a plain name and explains a bad one", () => {
    expect(nameProblem("habit-tracker")).toBeNull();
    expect(nameProblem("  ")).toBe("Give the project a name.");
    expect(nameProblem("a/b")).toContain("cannot be a folder name");
  });
});

describe("envOptions", () => {
  it("shows bare versions for venv, and labels when two share a version", () => {
    expect(envOptions("venv", [brew, pyenv], noConda, "x").map((o) => o.text)).toEqual(["3.13", "3.12"]);
    expect(envOptions("venv", [pyenv, apple], noConda, "x").map((o) => o.text)).toEqual([pyenv.label, apple.label]);
  });

  it("offers a new Conda env named after the project, then the existing ones", () => {
    const options = envOptions("conda", [], conda, "habit-tracker");
    expect(options.map((o) => o.text)).toEqual(["new env: habit-tracker", "base (3.11)", "data"]);
    expect(envOptions("conda", [], noConda, "x")).toEqual([]);
  });
});

describe("envHint and madeLineTail", () => {
  it("says what will happen or how many were found", () => {
    expect(envHint("venv", [brew], noConda, false)).toBe("new .venv inside the project");
    expect(envHint("conda", [], conda, false)).toBe("2 found");
    expect(envHint("conda", [], noConda, false)).toBe("Conda not found");
    expect(envHint("existing", [brew, pyenv, apple], noConda, false)).toBe("3 found");
    expect(envHint("venv", [], noConda, true)).toBe("looking…");
  });

  it("ends the Creates line like the mockup", () => {
    expect(madeLineTail("venv", "3.12")).toBe(" on Python 3.12, and a git repository.");
    expect(madeLineTail("conda", "base (3.11)")).toBe(" (base (3.11)), and a git repository.");
  });
});

describe("envChoiceFor", () => {
  it("builds what createProject expects", () => {
    expect(envChoiceFor("venv", brew.path, noConda)).toEqual({ kind: "venv", python: brew.path });
    expect(envChoiceFor("conda", "new", conda)).toEqual({ kind: "conda", envName: "new" });
    expect(envChoiceFor("conda", "new", conda, " habits ")).toEqual({ kind: "conda", envName: "new", newName: "habits" });
    expect(envChoiceFor("conda", "/Users/me/miniconda3/envs/data", conda)).toEqual({ kind: "conda", envName: "data", envPath: "/Users/me/miniconda3/envs/data" });
    expect(envChoiceFor("existing", "", noConda)).toBeNull();
  });
});

describe("Conda env names", () => {
  it("suggests the project name, made safe for Conda", () => {
    expect(condaNameFrom("habit-tracker")).toBe("habit-tracker");
    expect(condaNameFrom(" My Habit/Tracker ")).toBe("My-Habit-Tracker");
    expect(condaNameFrom(".hidden")).toBe("hidden");
    expect(condaNameFrom("")).toBe("");
  });

  it("explains a name Conda would refuse", () => {
    expect(condaNameProblem("ml_3.12")).toBeNull();
    expect(condaNameProblem("")).toMatch(/name/);
    expect(condaNameProblem("my env")).toMatch(/cannot/);
    expect(condaNameProblem(".x")).toMatch(/cannot/);
  });
});
