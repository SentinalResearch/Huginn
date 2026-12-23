/**
 * `setup_check` module: the lines of the generated setup.py, from what was really found.
 *
 * Pure: the same facts and choices always give the same lines, so journeyLines.test.ts checks
 * every path (no Python, no uv, no project, LM Studio only, ...) without Tauri or a model. Stops
 * 1 and 2 are here, stops 3 and 4 in journeyModelLines.ts. useTypewriter.ts types them in.
 */
import type { Item } from "./api";
import type { CodeLine, JourneyFacts, JourneyState, Note, TabAction } from "./journeyTypes";
import { mentorLines, modelLines } from "./journeyModelLines";

/** Every line up to the stop the person is at, in order. */
export function journeyLines(facts: JourneyFacts, state: JourneyState): CodeLine[] {
  const lines = pythonLines(facts, state);
  if (state.stop >= 2) lines.push(...checkLines(facts, state));
  if (state.stop >= 3) lines.push(...modelLines(facts, state));
  if (state.stop >= 4) lines.push(...mentorLines(facts, state));
  return lines;
}

/** Stop 1: Python, the helper tools, and the project's environment and pytest. */
function pythonLines(facts: JourneyFacts, state: JourneyState): CodeLine[] {
  return [
    { id: "about1", stop: 1, code: "# setup.py: what Huginn needs, one line at a time." },
    { id: "about2", stop: 1, code: "# Each line checks itself. Tab accepts a fix, the way it accepts code." },
    { id: "space1", stop: 1, code: "" },
    pythonLine(facts, state),
    toolsLine(facts),
    ...projectLines(facts, state),
    { id: "space2", stop: 1, code: "" },
  ];
}

/** `python = find("python3")`: the newest Python, or the list of ways to install one. */
function pythonLine({ tools, fix }: JourneyFacts, state: JourneyState): CodeLine {
  const yours = state.taken.includes("python");
  const line: CodeLine = { id: "python", stop: 1, code: `python = find("python3")${yours ? " or install()" : ""}`, yours };
  if (!tools) return { ...line, note: checking() };
  if (tools.pythonFound) return { ...line, note: { state: "ok", text: `Python ${tools.pythonFound.version}`, code: tools.pythonFound.path } };
  const installing = fix.state === "running" && tools.pythonFixes.some((each) => each.action === fix.action);
  if (installing) return { ...line, note: checking("Installing…") };
  if (state.pythonListOpen) return { ...line, note: { state: "bad", text: "No Python 3 on this Mac" }, list: "python" };
  const tab: TabAction = { kind: "choosePython" };
  const keys: Note["keys"] = [{ key: "Tab", label: "choose how to install it", button: "Install" }];
  if (state.waitingPython) return { ...line, tab, note: { state: "chk", text: "Waiting for the installer…", keys } };
  return { ...line, tab, ghost: yours ? undefined : " or install()", note: { state: "bad", text: "No Python 3 on this Mac", keys } };
}

/** `tools = detect(...)`: none of them is needed, so this is never red. */
function toolsLine({ tools }: JourneyFacts): CodeLine {
  const chip = (label: "uv" | "conda" | "brew") => ({ label, found: tools ? tools.managers[label] !== null : null });
  return {
    id: "tools", stop: 1, code: 'tools = detect("uv", "conda", "brew")',
    checkingChips: [chip("uv"), chip("conda"), chip("brew")],
    note: tools ? { state: "ok", text: tools.managers.detail } : checking(),
  };
}

/** The project's environment and pytest, or one amber line that waits for a project. */
function projectLines(facts: JourneyFacts, state: JourneyState): CodeLine[] {
  if (!facts.projectOpen) {
    const note: Note = { state: "warn", text: "Waits for a project · New project makes the environment" };
    return [{ id: "project", stop: 1, code: "# .venv and pytest arrive with your first project.", note }];
  }
  return [
    itemLine({ id: "environment", stop: 1, code: "env = project.environment()" }, " or make()", facts.tools?.environment, facts, state),
    itemLine({ id: "pytest", stop: 1, code: 'pytest = env.find("pytest")' }, " or install()", facts.tools?.pytest, facts, state),
  ];
}

/** Stop 2: the two helpers that read the code. */
function checkLines(facts: JourneyFacts, state: JourneyState): CodeLine[] {
  const lines = [
    itemLine({ id: "ruff", stop: 2, code: 'ruff = find("ruff")' }, " or install()", facts.tools?.ruff, facts, state),
    itemLine({ id: "basedpyright", stop: 2, code: 'basedpyright = find("basedpyright")' }, " or install()", facts.tools?.basedpyright, facts, state),
  ];
  return [...lines, { id: "space3", stop: 2, code: "" }];
}

/** A line for one checked tool. When a Fix exists, its exact command shows and Tab runs it. */
function itemLine(base: CodeLine, ghost: string, item: Item | undefined, { fix }: JourneyFacts, state: JourneyState): CodeLine {
  const yours = state.taken.includes(base.id);
  const line: CodeLine = { ...base, code: base.code + (yours ? ghost : ""), yours };
  if (!item) return { ...line, note: checking() };
  if (!item.fix) return { ...line, note: { state: item.state === "fail" ? "bad" : item.state, text: item.detail } };
  const { action, command } = item.fix;
  if (fix.state === "running" && fix.action === action) return { ...line, note: checking("Installing…") };
  const failed = (fix.state === "failed" || (fix.state === "done" && !fix.result.ok)) && fix.action === action;
  const text = failed ? "It did not work; the terminal says why" : item.detail;
  const keys: Note["keys"] = [{ key: "Tab", label: failed ? "tries again" : "runs", command, button: "Fix" }];
  return { ...line, ghost: yours ? undefined : ghost, tab: { kind: "fix", action, command }, note: { state: "bad", text, keys } };
}

/** The spinner note. */
export function checking(text = "Checking…"): Note {
  return { state: "chk", text };
}

/** A stop's share of lines that are fine, 0 to 1, for its ring. Only `settled` lines count. */
export function stopProgress(lines: CodeLine[], stop: number, settled: (id: string) => boolean): number {
  const checked = lines.filter((line) => line.stop === stop && line.note);
  if (checked.length === 0) return 0;
  const fine = checked.filter((line) => settled(line.id) && (line.note?.state === "ok" || line.note?.state === "warn"));
  return fine.length / checked.length;
}
