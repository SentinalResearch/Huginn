/**
 * `setup_check` module: the React hook that runs the setup journey. It gathers the real facts
 * (the checks, the local servers, the model settings, downloads), keeps what the person did,
 * builds the lines from both (journeyLines.ts), and carries out what they accept.
 *
 * Side effects: the checks; polling while an installer is open; and, only when the person
 * accepts it, a Fix, a download page, a model download, or a Mentor question.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ModelSettingsHandle } from "../model_settings";
import { FixAction, openDownloadPage } from "./api";
import { journeyLines, stopProgress } from "./journeyLines";
import { missingRoles } from "./journeyModelLines";
import type { CodeLine, JourneyFacts, JourneyState, Stop, TabAction } from "./journeyTypes";
import { LOCAL_SERVERS, endpointFor } from "./localServers";
import { COMPLETION_MODEL, MENTOR_CHOICES, ModelChoice, fits, formatMemory, recommendedMentor } from "./modelChoices";
import { modelRows } from "./rows";
import { ListOption } from "./SuggestionList";
import { WantedModel, useGetModels } from "./useGetModels";
import { LocalFound, useLocalServers } from "./useLocalServers";
import { useMentorHello } from "./useMentorHello";
import { useSetupCheck } from "./useSetupCheck";
import { useTypewriter } from "./useTypewriter";
import { formatSize } from "../model_settings";

/** How often Huginn looks again while the person runs an installer, in ms. */
const POLL_MS = 4000;
/** The pause between accepting the last suggestion and the finish card, in ms. */
const FINISH_DELAY_MS = 1600;

/** The newest lines of a running command kept in the sheet. */
const MAX_LINES = 400;

/** One command in the terminal sheet. `lines` fill while it runs; `output` is null until it ends. */
export interface TerminalRun {
  command: string | null;
  lines: string[];
  output: string | null;
  ok: boolean;
}

const START: JourneyState = {
  stop: 1, taken: [], pythonListOpen: false, waitingPython: false, waitingOllama: false, mentorSize: null,
  ask: "idle", askError: "", printGhost: null, printTaken: false,
};

/** Runs the journey. `active` is false during the arrival view: nothing types then. */
export function useJourney(projectRoot: string | null, models: ModelSettingsHandle, active: boolean) {
  const check = useSetupCheck(projectRoot, true);
  const { found: answered, lookAgain } = useLocalServers(models, true);
  const getModels = useGetModels(models);
  const mentor = useMentorHello(models);
  const [state, setState] = useState<JourneyState>(START);
  const [runs, setRuns] = useState<TerminalRun[]>([]);
  const [sheet, setSheet] = useState<"setup" | "downloads" | null>(null);
  const [finished, setFinished] = useState(false);
  const [listAt, setListAt] = useState<number | null>(null);
  const change = useCallback((changes: Partial<JourneyState>) => setState((now) => ({ ...now, ...changes })), []);

  // Looking again clears `found` for a moment; keep the last answer so the line does not flicker.
  const lastFound = useRef<LocalFound>(null);
  if (answered) lastFound.current = answered;
  const [serverRow, completionsRow, mentorRow] = modelRows(models);
  const facts: JourneyFacts = {
    projectOpen: projectRoot !== null, tools: check.tools, found: answered ?? lastFound.current,
    serverRow, completionsRow, mentorRow,
    completionsModel: models.settings.roles.completions.model, mentorModel: models.settings.roles.mentor.model,
    steps: getModels.steps, getting: getModels.running, fix: check.fix,
  };
  const lines = journeyLines(facts, state);
  const typing = useTypewriter(lines, active);

  usePolling(state.waitingPython && !check.tools?.pythonFound, check.refresh);
  usePolling(state.waitingOllama && !facts.found?.ollama, lookAgain);

  // The last suggestion was taken: let it be seen, then show the finish card.
  useEffect(() => {
    if (!state.printTaken) return;
    const timer = setTimeout(() => setFinished(true), FINISH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state.printTaken]);

  const settledLines = typing.shown.filter((each) => each.settled).map((each) => each.line);
  const openList = typing.shown.find((each) => each.typed && each.line.list && each.line.stop === state.stop)?.line.list ?? null;
  const memory = check.tools?.memoryBytes ?? null;
  const options = openList === "python" ? pythonOptions(check.tools?.pythonFixes ?? []) : openList === "mentor" ? mentorOptions(memory) : [];
  const preselected = openList === "mentor" ? MENTOR_CHOICES.indexOf(recommendedMentor(memory)) : 0;
  const selected = listAt ?? preselected;

  /** Adds a run to the terminal sheet and returns a function that fills in how it ended. */
  const logRun = (command: string | null, output: string | null = null) => {
    setSheet("setup");
    setRuns((list) => [...list, { command, lines: [], output, ok: true }]);
    return (text: string, ok: boolean) => setRuns((list) => list.map((run, i) => (i === list.length - 1 ? { ...run, output: text, ok } : run)));
  };

  /** Runs one Fix, with its command and real output in the sheet. Resolves true when it worked. */
  const runFix = async (action: Parameters<typeof check.runFix>[0], command: string) => {
    const end = logRun(command);
    const addLine = (line: string) =>
      setRuns((list) => list.map((run, i) => (i === list.length - 1 ? { ...run, lines: [...run.lines, line].slice(-MAX_LINES) } : run)));
    let printed = false;
    const result = await check.runFix(action, command, (line) => {
      printed = true;
      addLine(line);
    });
    // What was printed is already there; only say how it ended. Failing to start prints nothing.
    end(result ? (printed ? (result.ok ? "Done." : "It did not work. The lines above say why.") : result.output || "Done.") : "Another fix is still running, or it could not start.", result?.ok ?? false);
    return result?.ok ?? false;
  };

  const openPage = async (page: "ollama" | "python", sentence: string) => {
    const end = logRun(null, sentence);
    await openDownloadPage(page).catch((error) => end(String(error), false));
  };

  /** Downloads the missing models; `size` is the Mentor's, when one was chosen. */
  const startModels = (size: ModelChoice | null) => {
    const ollama = endpointFor(models.settings, LOCAL_SERVERS.ollama);
    if (!ollama) return;
    const wanted: WantedModel[] = [];
    for (const role of missingRoles(facts)) {
      if (role === "completions") wanted.push({ role, model: COMPLETION_MODEL.model });
      else if (size) wanted.push({ role, model: size.model });
    }
    setSheet("downloads");
    getModels.start(ollama, wanted);
  };

  /** Does what Tab does on `line`. */
  const accept = (line: CodeLine) => {
    const tab: TabAction | undefined = line.tab;
    if (!tab || (tab.kind === "fix" && check.fix.state === "running")) return;
    if (!state.taken.includes(line.id)) setState((now) => ({ ...now, taken: [...now.taken, line.id] }));
    if (tab.kind === "fix") void runFix(tab.action, tab.command);
    if (tab.kind === "choosePython") change({ pythonListOpen: true, waitingPython: false });
    if (tab.kind === "getModels") startModels(state.mentorSize);
    if (tab.kind === "print") change({ printTaken: true });
    if (tab.kind === "getOllama") {
      change({ waitingOllama: true });
      void openPage("ollama", "Opened https://ollama.com/download in your browser.\nInstall Ollama and open it. Huginn keeps looking on :11434…");
    }
  };

  /** Chooses option `index` of the open list. */
  const choose = async (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    setListAt(null);
    if (openList === "mentor") {
      change({ mentorSize: MENTOR_CHOICES[index] });
      return startModels(MENTOR_CHOICES[index]);
    }
    const fix = check.tools?.pythonFixes.find((each) => each.action === option.id);
    if (fix) {
      change({ pythonListOpen: false });
      const ok = await runFix(fix.action, fix.command);
      // Only Apple's installer goes on after its command ends; the others are done by then.
      return change({ waitingPython: ok && fix.action === "installCommandLineTools" });
    }
    change({ pythonListOpen: false, waitingPython: true });
    await openPage("python", "Opened https://www.python.org/downloads/macos/ in your browser.\nRun the installer, then come back. Huginn keeps looking…");
  };

  /** Moves the list's selection, skipping sizes that don't fit. */
  const moveList = (by: 1 | -1) => {
    let at = selected;
    do at = (at + by + options.length) % options.length;
    while (options[at].disabled && at !== selected);
    setListAt(at);
  };

  /** Runs `mentor.ask("hello")`, then asks Completions for the next line's suggestion. */
  const ask = async () => {
    if (state.ask === "asking" || state.ask === "done") return;
    change({ ask: "asking" });
    const problem = await mentor.hello();
    if (problem) return change({ ask: "failed", askError: problem });
    change({ ask: "done" });
    change({ printGhost: await mentor.suggestPrint() });
    mentor.note("The last line has a grey suggestion. Tab takes it; ⌥/ asks the Mentor to explain it first.");
  };

  const explain = () => {
    if (state.printGhost && !state.printTaken) void mentor.explain(`print(${state.printGhost.text}`);
  };

  /** The Continue pill: the next stop, or the finish card. */
  const advance = () => {
    setSheet(null);
    setListAt(null);
    if (state.stop === 4) return setFinished(true);
    change({ stop: (state.stop + 1) as Stop });
  };

  const has = (id: string) => settledLines.some((line) => line.id === id);
  return {
    facts, state, check, typing, lines, mentor, getModels, runs, sheet, setSheet, finished, options, openList, selected, memory,
    /** The line Tab and the keys act on now: the last one of this stop that offers something. */
    tabLine: [...settledLines].reverse().find((line) => line.stop === state.stop && line.tab) ?? null,
    askReady: has("ask"), progress: ([1, 2, 3, 4] as const).map((stop) => stopProgress(lines, stop, has)),
    isFound: has, accept, choose, moveList, ask, explain, advance,
    awake: state.stop === 4 && mentorRow.state === "ok",
  };
}

/** What useJourney returns. */
export type Journey = ReturnType<typeof useJourney>;

/** Calls `look` every few seconds while `on`. Why: installers finish without telling Huginn. */
function usePolling(on: boolean, look: () => void) {
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(look, POLL_MS);
    return () => clearInterval(timer);
  }, [on, look]);
}

/** What the list calls each way to install Python, and its right-hand words. */
const PYTHON_WAYS: Partial<Record<FixAction, [string, string]>> = {
  installCommandLineTools: ["Apple Command Line Tools", "from Apple"],
  brewInstallPython: ["Homebrew", "you have Homebrew"],
  uvInstallPython: ["uv", "you have uv"],
};

/** The ways to get Python: each Fix with its exact command, and python.org's page. */
function pythonOptions(fixes: { action: FixAction; command: string }[]): ListOption[] {
  const options = fixes.map(({ action, command }, i) => {
    const [label, end] = PYTHON_WAYS[action] ?? [action, ""];
    return { id: action as string, label, small: command, end, good: i === 0, disabled: false };
  });
  return [...options, { id: "python.org", label: "python.org installer", small: "opens the download page", end: "newest", good: false, disabled: false }];
}

/** The Mentor's sizes: too big ones are off, the biggest that fits is marked. */
function mentorOptions(memory: number | null): ListOption[] {
  const best = recommendedMentor(memory);
  return MENTOR_CHOICES.map((choice) => {
    const disabled = !fits(choice, memory);
    const end = disabled ? `needs ${formatMemory(choice.minMemoryBytes)}` : choice === best ? "fits this Mac" : `for ${formatMemory(choice.minMemoryBytes)} Macs`;
    return { id: choice.model, label: `"${choice.model}"`, small: `${choice.label} · ${formatSize(choice.sizeBytes)}`, end, good: choice === best, disabled };
  });
}
