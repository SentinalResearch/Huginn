/**
 * `setup_check` module: the shapes the setup journey is made of. journeyLines.ts builds them
 * from what was really found; the components draw them.
 */
import type { FixAction, SetupTools } from "./api";
import type { LocalFound } from "./useLocalServers";
import type { ModelChoice } from "./modelChoices";
import type { ModelStep } from "./useGetModels";
import type { SetupRow } from "./rows";
import type { FixState } from "./useSetupCheck";

/** The four stops, 1 to 4: Python, Checks, Models, Your Mentor. */
export type Stop = 1 | 2 | 3 | 4;

/** What Tab (or the small button) does on a line. Each runs something real, only then. */
export type TabAction =
  | { kind: "fix"; action: FixAction; command: string }
  | { kind: "choosePython" }
  | { kind: "getOllama" }
  /** Download the models in `roles` through Ollama (the size was chosen, or there is none to choose). */
  | { kind: "getModels" }
  | { kind: "print" };

/** A key a margin note offers, with its small button. */
export interface NoteKey {
  key: "Tab" | "Run" | "Explain";
  /** What the key does, e.g. "runs"; a command follows in the code font. */
  label: string;
  command?: string;
  button: string;
}

/** The note in the margin of a line. */
export interface Note {
  /** "chk" checking, "dl" downloading, "plain" no colour. */
  state: "ok" | "warn" | "bad" | "chk" | "dl" | "plain";
  text: string;
  code?: string;
  /** Chips that light up while looking (uv, conda, brew). */
  chips?: { label: string; found: boolean | null }[];
  /** 0 to 1, or null while the size is unknown ("dl" only). */
  progress?: number | null;
  keys?: NoteKey[];
}

/** One line of setup.py. */
export interface CodeLine {
  id: string;
  stop: Stop;
  code: string;
  note?: Note;
  /** Chips shown while the line first checks itself. */
  checkingChips?: Note["chips"];
  /** Grey text after the line, which Tab accepts. */
  ghost?: string;
  tab?: TabAction;
  /** The completion-style list open under the line. */
  list?: "python" | "mentor";
  /** True when the person accepted something on it (blue gutter). */
  yours?: boolean;
}

/** Everything the lines are built from. All of it is real. */
export interface JourneyFacts {
  projectOpen: boolean;
  tools: SetupTools | null;
  found: LocalFound;
  /** True when the settings have an endpoint for the Ollama that answered. */
  serverRow: SetupRow;
  completionsRow: SetupRow;
  mentorRow: SetupRow;
  /** The chosen models' names ("" when none). */
  completionsModel: string;
  mentorModel: string;
  steps: ModelStep[];
  getting: boolean;
  fix: FixState;
}

/** What the person did so far. */
export interface JourneyState {
  stop: Stop;
  /** Lines whose grey suggestion was accepted. */
  taken: string[];
  pythonListOpen: boolean;
  /** An installer or its page was opened; Huginn keeps looking. */
  waitingPython: boolean;
  waitingOllama: boolean;
  mentorSize: ModelChoice | null;
  ask: "idle" | "asking" | "done" | "failed";
  askError: string;
  /** What Completions offered after `print(`, null until it answered. */
  printGhost: { text: string; fromModel: boolean } | null;
  printTaken: boolean;
}
