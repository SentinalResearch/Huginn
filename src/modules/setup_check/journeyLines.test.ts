/**
 * Tests for journeyLines.ts and journeyModelLines.ts: what setup.py says on different Macs.
 */
import { describe, expect, it } from "vitest";
import { EMPTY_PULL } from "../model_settings";
import type { Item, SetupTools } from "./api";
import { highlight } from "./highlight";
import { journeyLines, stopProgress } from "./journeyLines";
import { missingRoles } from "./journeyModelLines";
import type { JourneyFacts, JourneyState } from "./journeyTypes";
import { MENTOR_CHOICES } from "./modelChoices";
import type { SetupRow } from "./rows";
import { printSuggestion } from "./useMentorHello";

const ok: Item = { state: "ok", detail: "Found.", fix: null };
const tools: SetupTools = {
  python: ok, pythonFound: { path: "/opt/homebrew/bin/python3.13", version: "3.13.1" }, pythonFixes: [],
  managers: { uv: null, conda: null, brew: null, detail: "None of them." },
  environment: ok, pytest: ok, ruff: ok, basedpyright: ok, memoryBytes: null,
};
const row = (state: SetupRow["state"]): SetupRow => ({ id: "x", title: "x", state, detail: "Detail.", fix: null });

function facts(changes: Partial<JourneyFacts> = {}): JourneyFacts {
  return {
    projectOpen: false, tools, found: { ollama: true, lmstudio: false }, serverRow: row("ok"), completionsRow: row("ok"), mentorRow: row("ok"),
    completionsModel: "c", mentorModel: "m", steps: [], getting: false, fix: { state: "idle" }, ...changes,
  };
}
function at(changes: Partial<JourneyState> = {}): JourneyState {
  return {
    stop: 4, taken: [], pythonListOpen: false, waitingPython: false, waitingOllama: false, mentorSize: null,
    ask: "idle", askError: "", printGhost: null, printTaken: false, ...changes,
  };
}
const line = (id: string, f: JourneyFacts, s: JourneyState) => journeyLines(f, s).find((each) => each.id === id);

describe("stop 1 and 2", () => {
  it("shows the real Python, and an amber line without a project", () => {
    expect(line("python", facts(), at())?.note).toEqual({ state: "ok", text: "Python 3.13.1", code: "/opt/homebrew/bin/python3.13" });
    expect(line("project", facts(), at())?.note?.state).toBe("warn");
    expect(line("pytest", facts({ projectOpen: true }), at())?.note?.state).toBe("ok");
  });

  it("offers the list when there is no Python", () => {
    const none = facts({ tools: { ...tools, pythonFound: null } });
    expect(line("python", none, at())?.tab).toEqual({ kind: "choosePython" });
    expect(line("python", none, at({ pythonListOpen: true }))?.list).toBe("python");
  });

  it("shows a fix's exact command, its run and its failure", () => {
    const fix = { action: "installBasedpyrightTools" as const, command: "python3 -m venv tools && pip" };
    const missing = { tools: { ...tools, basedpyright: { state: "warn" as const, detail: "Missing.", fix } } };
    const offered = line("basedpyright", facts(missing), at());
    expect(offered?.ghost).toBe(" or install()");
    expect(offered?.tab).toEqual({ kind: "fix", ...fix });
    expect(offered?.note?.keys?.[0].command).toBe(fix.command);
    const running = facts({ ...missing, fix: { state: "running", ...fix } });
    expect(line("basedpyright", running, at({ taken: ["basedpyright"] }))).toMatchObject({ code: 'basedpyright = find("basedpyright") or install()', note: { state: "chk" } });
    const failed = facts({ ...missing, fix: { state: "done", action: fix.action, result: { command: "", ok: false, output: "no" } } });
    expect(line("basedpyright", failed, at())?.note?.keys?.[0].label).toBe("tries again");
  });

  it("says which stop's lines come next", () => {
    expect(journeyLines(facts(), at({ stop: 1 })).every((each) => each.stop === 1)).toBe(true);
  });
});

describe("stop 3", () => {
  it("leaves working models alone", () => {
    expect(line("mentor", facts(), at())).toMatchObject({ code: 'mentor = server.model("m")', note: { state: "ok" } });
    expect(missingRoles(facts())).toEqual([]);
  });

  it("lists the sizes only when the Mentor's model is missing, then shows the chosen one", () => {
    const missing = facts({ mentorRow: row("fail") });
    expect(line("mentor", missing, at())?.list).toBe("mentor");
    expect(line("mentor", missing, at({ mentorSize: MENTOR_CHOICES[1] }))?.code).toBe('mentor = server.pull("qwen2.5-coder:7b")');
    expect(missingRoles(missing)).toEqual(["mentor"]);
  });

  it("asks for Tab when only Completions is missing", () => {
    expect(line("completions", facts({ completionsRow: row("fail") }), at())?.tab).toEqual({ kind: "getModels" });
    expect(line("completions", facts({ completionsRow: row("fail"), mentorRow: row("fail") }), at())?.tab).toBeUndefined();
  });

  it("offers Ollama when no server answers, and pulls nothing with LM Studio only", () => {
    const none = facts({ found: { ollama: false, lmstudio: false }, serverRow: row("fail"), mentorRow: row("fail") });
    expect(line("server", none, at())?.tab).toEqual({ kind: "getOllama" });
    expect(line("mentor", none, at())).toBeUndefined();
    const studio = facts({ found: { ollama: false, lmstudio: true }, mentorRow: row("fail") });
    expect(line("mentor", studio, at())?.list).toBeUndefined();
  });

  it("times the model only once everything is there", () => {
    const step = { role: "mentor" as const, model: "m", state: "pulling" as const, pull: EMPTY_PULL };
    expect(line("speed", facts({ steps: [step] }), at())).toBeUndefined();
    expect(line("speed", facts({ steps: [{ ...step, state: "have", millis: 1200 }] }), at())?.note?.text).toContain("1.2 s");
  });
});

describe("stop 4", () => {
  it("sleeps without a model; with one, print( follows the answer", () => {
    expect(line("ask", facts({ mentorRow: row("fail") }), at())).toBeUndefined();
    expect(line("print", facts(), at())).toBeUndefined();
    const answered = at({ ask: "done", printGhost: { text: '"Hi")', fromModel: true } });
    expect(line("print", facts(), answered)).toMatchObject({ ghost: '"Hi")', tab: { kind: "print" } });
    expect(line("print", facts(), { ...answered, printTaken: true })?.code).toBe('print("Hi")');
  });

  it("takes only a short, whole suggestion from Completions", () => {
    expect(printSuggestion('"Hello!")\nx = 1')).toBe('"Hello!")');
    expect(printSuggestion('"Hello')).toBe("");
  });
});

it("fills a ring only with settled lines that are not red", () => {
  const lines = journeyLines(facts(), at({ stop: 1 }));
  expect(stopProgress(lines, 1, () => true)).toBe(1);
  expect(stopProgress(lines, 1, () => false)).toBe(0);
});

it("colours keywords, strings and comments", () => {
  expect(highlight('x = "a" or 1 # c').filter((piece) => piece.kind).map((piece) => piece.kind)).toEqual(["s", "k", "n", "c"]);
});
