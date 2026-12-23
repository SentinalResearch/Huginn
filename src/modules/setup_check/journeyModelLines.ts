/**
 * `setup_check` module: setup.py's lines for stop 3 (the server and models) and stop 4 (the
 * Mentor). Part of journeyLines.ts, split so each file stays short. Pure.
 *
 * A model that is already chosen and answering is left alone; only a missing one is offered,
 * and nothing downloads before the person picks a size or presses Tab.
 */
import { formatMillis, formatSize, pullFraction, pullLabel } from "../model_settings";
import type { Role } from "../model_settings";
import { COMPLETION_MODEL } from "./modelChoices";
import type { CodeLine, JourneyFacts, JourneyState, Note } from "./journeyTypes";
import type { ModelStep } from "./useGetModels";

/** Over this, a smaller Mentor would feel better; the speed test says so. */
const SLOW_ANSWER_MS = 6000;

/** Stop 3: the server, the two models, and the speed test once both are there. */
export function modelLines(facts: JourneyFacts, state: JourneyState): CodeLine[] {
  const lines = [serverLine(facts, state)];
  const serverAnswers = facts.found?.ollama || facts.found?.lmstudio || facts.serverRow.state === "ok";
  // Wait until the server's model list is in, so a model that is there is not offered again.
  if (serverAnswers && facts.serverRow.state !== "warn") lines.push(completionsLine(facts, state), mentorLine(facts, state));
  const timed = facts.steps[facts.steps.length - 1];
  if (timed && facts.steps.every((step) => step.state === "have")) lines.push(speedLine(facts, timed));
  return [...lines, { id: "space4", stop: 3, code: "" }];
}

/** `server = connect(...)`: which model server answered, or where to get Ollama. */
function serverLine({ found, serverRow }: JourneyFacts, state: JourneyState): CodeLine {
  const yours = state.taken.includes("server");
  const line: CodeLine = {
    id: "server", stop: 3, yours,
    code: `server = connect("ollama", "lm-studio")${yours ? " or get_ollama()" : ""}`,
    checkingChips: [
      { label: "Ollama :11434", found: found ? found.ollama : null },
      { label: "LM Studio :1234", found: found ? found.lmstudio : null },
    ],
  };
  if (!found) return { ...line, note: { state: "chk", text: "", chips: line.checkingChips } };
  const names = [found.ollama && "Ollama", found.lmstudio && "LM Studio"].filter(Boolean).join(" and ");
  if (names) return { ...line, note: { state: "ok", text: `${names} answered on this Mac` } };
  if (serverRow.state === "ok") return { ...line, note: { state: "ok", text: serverRow.detail } };
  if (serverRow.state === "warn" && !state.waitingOllama) return { ...line, note: { state: "chk", text: serverRow.detail } };
  const keys: Note["keys"] = [{ key: "Tab", label: "opens", command: "ollama.com/download", button: "Get Ollama" }];
  if (state.waitingOllama) return { ...line, tab: { kind: "getOllama" }, note: { state: "chk", text: "Install Ollama and open it; Huginn keeps looking", keys } };
  return { ...line, tab: { kind: "getOllama" }, ghost: yours ? undefined : " or get_ollama()", note: { state: "bad", text: "No model server answered", keys } };
}

/** True when the role has a working model and "Get models" was not asked to change it. */
function alreadyReady(facts: JourneyFacts, role: "completions" | "mentor"): boolean {
  const row = role === "mentor" ? facts.mentorRow : facts.completionsRow;
  return row.state === "ok" && !facts.steps.some((step) => step.role === role);
}

/** The roles that still need a model, in download order. */
export function missingRoles(facts: JourneyFacts): ("completions" | "mentor")[] {
  return (["completions", "mentor"] as const).filter((role) => !alreadyReady(facts, role));
}

/** A chosen model, left alone; or, without Ollama to download with, what to do instead. */
function chosenLine(facts: JourneyFacts, role: "completions" | "mentor"): CodeLine {
  const row = role === "mentor" ? facts.mentorRow : facts.completionsRow;
  const model = role === "mentor" ? facts.mentorModel : facts.completionsModel;
  const note: Note = row.state === "ok" ? { state: "ok", text: row.detail } : { state: row.state === "fail" ? "bad" : "warn", text: `${row.detail} Pick one in Settings ▸ Models.` };
  return { id: role, stop: 3, code: model ? `${role} = server.model("${model}")` : `${role} = server.model()`, note };
}

/** The Completions model: small, always the same one. It downloads together with the Mentor. */
function completionsLine(facts: JourneyFacts, state: JourneyState): CodeLine {
  if (alreadyReady(facts, "completions") || !facts.found?.ollama) return chosenLine(facts, "completions");
  const line: CodeLine = { id: "completions", stop: 3, code: `completions = server.pull("${COMPLETION_MODEL.model}")` };
  const size = formatSize(COMPLETION_MODEL.sizeBytes);
  const step = facts.steps.find((each) => each.role === "completions");
  if (step) return withStep(line, step, "Ready for grey suggestions", facts);
  // With the Mentor's model already there, no list opens, so this line needs its own Tab.
  const keys: Note["keys"] = alreadyReady(facts, "mentor") ? [{ key: "Tab", label: "downloads it through Ollama", button: "Download" }] : undefined;
  const yours = state.taken.includes("completions");
  return { ...line, yours, tab: keys && { kind: "getModels" }, note: { state: "plain", text: `Small and quick, for grey suggestions · ${size}`, keys } };
}

/** The Mentor model: a list of sizes until one is chosen, then its download. */
function mentorLine(facts: JourneyFacts, state: JourneyState): CodeLine {
  if (alreadyReady(facts, "mentor") || !facts.found?.ollama) return chosenLine(facts, "mentor");
  const line: CodeLine = { id: "mentor", stop: 3, code: "mentor = server.pull(" };
  if (!state.mentorSize) return { ...line, list: "mentor" };
  const { model, label, sizeBytes } = state.mentorSize;
  const full = { ...line, code: `mentor = server.pull("${model}")`, yours: true };
  const step = facts.steps.find((each) => each.role === "mentor");
  if (!step) return { ...full, note: { state: "plain", text: `${label} · ${formatSize(sizeBytes)}` } };
  return withStep(full, step, `Ready · ${label}`, facts);
}

/** A model line while it downloads, with its outcome; Tab resumes a failed or stopped one. */
function withStep(line: CodeLine, step: ModelStep, ready: string, { getting }: JourneyFacts): CodeLine {
  if (step.state === "have") return { ...line, note: { state: "ok", text: ready } };
  if (step.state === "pulling") return { ...line, note: { state: "dl", text: pullLabel(step.pull), progress: pullFraction(step.pull) } };
  if (step.state === "waiting" && getting) return { ...line, note: { state: "plain", text: "Waiting for its turn" } };
  const text = step.state === "failed" ? (step.error ?? "The download failed") : step.state === "stopped" ? "Stopped; Ollama keeps what it has" : "Not downloaded yet";
  return { ...line, tab: { kind: "getModels" }, note: { state: "bad", text, keys: [{ key: "Tab", label: "goes on", button: "Resume" }] } };
}

/** `mentor.speed_test()`: how long the real test took. */
function speedLine({ getting }: JourneyFacts, step: ModelStep): CodeLine {
  const line: CodeLine = { id: "speed", stop: 3, code: `${step.role as Role}.speed_test()` };
  if (step.millis !== undefined) {
    const feel = step.millis > SLOW_ANSWER_MS ? "a smaller size would answer sooner" : "quick enough for live hints";
    return { ...line, note: { state: "ok", text: `Answered in ${formatMillis(step.millis)} · ${feel}` } };
  }
  if (getting) return { ...line, note: { state: "chk", text: "Timing one answer…" } };
  return { ...line, note: { state: "warn", text: "It could not be timed · Settings ▸ Models ▸ Test tries again" } };
}

/** Stop 4: say hello, then take (or first explain) a grey suggestion. */
export function mentorLines(facts: JourneyFacts, state: JourneyState): CodeLine[] {
  if (facts.mentorRow.state !== "ok") {
    const text = facts.getting ? "Still downloading · the Mentor wakes when it is there" : "No Mentor model yet · Settings ▸ Setup check brings you back";
    return [{ id: "asleep", stop: 4, code: "# The Mentor wakes once it has a model.", note: { state: "plain", text } }];
  }
  const ask: CodeLine = { id: "ask", stop: 4, code: 'mentor.ask("hello")', yours: state.ask === "done", note: askNote(state) };
  if (state.ask !== "done") return [ask];
  return [ask, { id: "space5", stop: 4, code: "" }, printLine(state)];
}

/** The ask line's note: the key to press, or how the answer went. */
function askNote(state: JourneyState): Note {
  const keys: Note["keys"] = [{ key: "Run", label: "run this line", button: "Run" }];
  if (state.ask === "asking") return { state: "chk", text: "Asking the Mentor…" };
  if (state.ask === "done") return { state: "ok", text: "Answered in the Mentor panel" };
  if (state.ask === "failed") return { state: "bad", text: state.askError, keys };
  return { state: "plain", text: "", keys };
}

/** `print(` with the grey rest of the line. */
function printLine(state: JourneyState): CodeLine {
  const line: CodeLine = { id: "print", stop: 4, code: "print(" };
  if (!state.printGhost) return { ...line, note: { state: "chk", text: "Completions is thinking…" } };
  if (state.printTaken) return { ...line, code: line.code + state.printGhost.text, yours: true, note: { state: "ok", text: "You accepted this" } };
  const text = state.printGhost.fromModel ? "" : "Completions had no answer, so this one is an example";
  const keys: Note["keys"] = [
    { key: "Tab", label: "accept", button: "Accept" },
    { key: "Explain", label: "explain first", button: "Explain" },
  ];
  return { ...line, ghost: state.printGhost.text, tab: { kind: "print" }, note: { state: "plain", text, keys } };
}
