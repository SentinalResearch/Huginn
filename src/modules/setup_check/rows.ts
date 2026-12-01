/**
 * `setup_check` module: the Setup check's eight rows, as plain data.
 *
 * The first five come from the Rust half (`setupCheckStatus`): Python, the project's
 * environment, pytest, Ruff, basedpyright. The last three come from the model settings the app
 * already holds: a model server that answers, a Completions model, a Mentor model. Pure, so
 * rows.test.ts checks every sentence and state without Tauri or a model server.
 */
import type { EndpointStatus, ModelSettings, Role } from "../model_settings";
import type { FixAction, ItemState, SetupTools } from "./api";

/** What a row's one Fix button does. */
export type RowFix =
  /** Runs a fixed install command (shown on the button's line) through `setupInstall`. */
  | { kind: "install"; action: FixAction; command: string }
  /** Opens a download page for an app the person installs themselves. */
  | { kind: "page"; page: "ollama" | "python"; label: string }
  /** Goes to "Get models" (download and choose models) further down the screen. */
  | { kind: "models"; label: string };

/** One row of the Setup check. */
export interface SetupRow {
  /** Stable key, e.g. "pytest". */
  id: string;
  /** What is checked, e.g. "pytest in the environment". */
  title: string;
  /** "ok" green, "warn" amber, "fail" red. */
  state: ItemState;
  /** One plain sentence. */
  detail: string;
  fix: RowFix | null;
}

/** The tool rows' titles, in the order shown. */
const TOOL_TITLES: ["python" | "environment" | "pytest" | "ruff" | "basedpyright", string][] = [
  ["python", "Python found"],
  ["environment", "The project's environment"],
  ["pytest", "pytest in it"],
  ["ruff", "Ruff"],
  ["basedpyright", "basedpyright"],
];

/** The five tool rows. `null` (still checking) gives amber "Checking…" rows. */
export function toolRows(tools: SetupTools | null): SetupRow[] {
  return TOOL_TITLES.map(([id, title]) => {
    if (!tools) return { id, title, state: "warn", detail: "Checking…", fix: null };
    const item = tools[id];
    const install: RowFix | null = item.fix ? { kind: "install", action: item.fix.action, command: item.fix.command } : null;
    // Without an install Fix, a missing Python's row offers the download page instead.
    const fix = !install && id === "python" && item.state === "fail" ? { kind: "page" as const, page: "python" as const, label: "Get Python" } : install;
    return { id, title, state: item.state, detail: item.detail, fix };
  });
}

/** What the model rows read from the model settings (a part of ModelSettingsHandle). */
export interface ModelFacts {
  settings: ModelSettings;
  statuses: Record<string, EndpointStatus>;
}

/** The three model rows: a server that answers, then the Completions and Mentor models. */
export function modelRows(facts: ModelFacts): SetupRow[] {
  return [serverRow(facts), roleRow(facts, "completions", "A Completions model chosen", "ghost text is off"), roleRow(facts, "mentor", "A Mentor model chosen", "the Mentor can't answer")];
}

/** Green when any model server answers; amber while checking; red when none does. */
function serverRow({ settings, statuses }: ModelFacts): SetupRow {
  const base = { id: "server", title: "Model server reachable" };
  const online = settings.endpoints.filter((endpoint) => statuses[endpoint.id]?.state === "online");
  if (online.length > 0) return { ...base, state: "ok", detail: `${online.map((e) => e.name).join(", ")} answered.`, fix: null };
  const checking = settings.endpoints.some((endpoint) => !statuses[endpoint.id] || statuses[endpoint.id].state === "checking");
  if (checking) return { ...base, state: "warn", detail: "Looking for a model server…", fix: null };
  return { ...base, state: "fail", detail: "No model server answered. Install Ollama and open it, then check again.", fix: { kind: "page", page: "ollama", label: "Get Ollama" } };
}

/** Green when the role's model is chosen and its server lists it; otherwise what is wrong. */
function roleRow({ settings, statuses }: ModelFacts, role: Role, title: string, withoutIt: string): SetupRow {
  const base = { id: role, title };
  const getModels: RowFix = { kind: "models", label: "Get models" };
  const choice = settings.roles[role];
  const endpoint = settings.endpoints.find((e) => e.id === choice.endpointId);
  if (!choice.model || !endpoint) return { ...base, state: "fail", detail: `No model chosen yet, so ${withoutIt}.`, fix: getModels };
  const status = statuses[endpoint.id];
  if (status?.state !== "online") return { ...base, state: "warn", detail: `${choice.model} is chosen, but ${endpoint.name} isn't answering.`, fix: null };
  if (!status.models.includes(choice.model)) return { ...base, state: "fail", detail: `${choice.model} is chosen, but ${endpoint.name} doesn't have it.`, fix: getModels };
  return { ...base, state: "ok", detail: `${choice.model} on ${endpoint.name}.`, fix: null };
}

/** True when every row is green: the learner is ready to code with the Mentor. */
export function allReady(rows: SetupRow[]): boolean {
  return rows.every((row) => row.state === "ok");
}
