/**
 * Start screen: the New project panel (mockup `#ns1`, "Step 1 of 2 · Where should it live?").
 *
 * Name, Location (with "Choose…"), Environment (venv + pip / Conda / Existing), the matching
 * Python / Conda env / Interpreter menu filled from what is really on this Mac (a new Conda env
 * also gets an "Env name" field, which follows the project name until edited), a line saying
 * what will be created, a ticked "Install pytest" box for a new .venv, and "Continue to
 * planning →". Continue creates the project for real through the project_setup module, installs
 * pytest into the new .venv when the box is ticked (the setup_check module's Fix, so it is the
 * same command the Setup check shows), then hands the folder to StartScreen. Used only by
 * StartScreen.tsx, inside the corner's `.more` panel.
 */
import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_LOCATION,
  ENV_NOUN,
  ENV_ROW_LABEL,
  EnvKind,
  NEW_CONDA_ENV,
  PLACEHOLDER_NAME,
  chooseLocation,
  condaNameFrom,
  condaNameProblem,
  createProject,
  envChoiceFor,
  envHint,
  envOptions,
  expandTilde,
  homeFolder,
  joinPath,
  madeLineTail,
  nameProblem,
  tildePath,
} from "../../modules/project_setup";
import { setupInstall } from "../../modules/setup_check";
import { useEnvironments } from "./useEnvironments";

/** Props of NewProjectPanel. */
export interface NewProjectPanelProps {
  /** True while the panel is open: starts detection and focuses the name. */
  open: boolean;
  /** Called with the new project's absolute path once it exists. */
  onProjectCreated: (root: string) => void;
}

/** The segmented control's buttons, in the mockup's order. */
const KINDS: { kind: EnvKind; text: string }[] = [
  { kind: "venv", text: "venv + pip" },
  { kind: "conda", text: "Conda" },
  { kind: "existing", text: "Existing" },
];

/**
 * The New project panel. Side effects: detects interpreters when first opened; "Choose…"
 * shows the folder dialog; Continue creates folders, git and an environment on disk.
 */
export function NewProjectPanel({ open, onProjectCreated }: NewProjectPanelProps) {
  const [name, setName] = useState("");
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  const [kind, setKind] = useState<EnvKind>("venv");
  const [picked, setPicked] = useState("");
  // The new Conda env's name: null means "follow the project name", a string means typed.
  const [typedEnvName, setTypedEnvName] = useState<string | null>(null);
  // Ticked by default: tests are part of how Huginn checks the work, and pytest runs them.
  const [installPytest, setInstallPytest] = useState(true);
  const [creating, setCreating] = useState<"project" | "pytest" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const home = useHomeFolder();
  const { pythons, conda, detecting } = useEnvironments(open);
  const nameField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) nameField.current?.focus({ preventScroll: true });
  }, [open]);

  const envName = typedEnvName ?? condaNameFrom(name);
  const options = envOptions(kind, pythons, conda, envName);
  // Keep the person's pick while it is still offered; otherwise the first (newest) option.
  const selected = options.find((option) => option.value === picked) ?? options[0];
  const namingNewEnv = kind === "conda" && selected?.value === NEW_CONDA_ENV;
  const choice = selected ? envChoiceFor(kind, selected.value, conda, envName || PLACEHOLDER_NAME) : null;

  async function chooseFolder() {
    const folder = await chooseLocation(home ? expandTilde(location, home) : undefined).catch(() => null);
    if (folder) setLocation(tildePath(folder, home));
  }

  async function create() {
    const problem = nameProblem(name) ?? (namingNewEnv ? condaNameProblem(envName) : null);
    if (problem) return setError(problem);
    if (!choice || creating) return;
    setError(null);
    setCreating("project");
    try {
      // Rust expands a leading "~" itself, so this works even before the home folder is known.
      const root = await createProject(location, name.trim(), choice);
      if (kind === "venv" && installPytest) await installPytestInto(root);
      onProjectCreated(root);
    } catch (failure) {
      setError(String(failure));
    } finally {
      setCreating(null);
    }
  }

  /**
   * Installs pytest into the new project's .venv. A failure (no network, say) does not stop the
   * project from opening: the Tests tab and the Setup check both offer the install again.
   */
  async function installPytestInto(root: string) {
    setCreating("pytest");
    const result = await setupInstall(root, "installPytest").catch((failure) => ({ ok: false, output: String(failure) }));
    if (!result.ok) console.warn("pytest was not installed:", result.output);
  }

  return (
    <div className="nstep on" id="ns1">
      <p className="over">Step 1 of 2 · Where should it live?</p>
      <label className="fld">
        <span>Name</span>
        <input
          ref={nameField}
          value={name}
          placeholder="project-name"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => event.key === "Enter" && create()}
        />
      </label>
      <div className="fld">
        <span>Location</span>
        <b className="path" title={home ? expandTilde(location, home) : location}>{location}</b>
        <button className="btn ghost sm" onClick={chooseFolder}>Choose…</button>
      </div>
      <div className="fld">
        <span>Environment</span>
        <span className="envs" role="group" aria-label="Environment">
          {KINDS.map((item) => (
            <button key={item.kind} className={item.kind === kind ? "on" : ""} aria-pressed={item.kind === kind} onClick={() => setKind(item.kind)}>
              {item.text}
            </button>
          ))}
        </span>
        <span />
      </div>
      <div className="fld">
        <span>{ENV_ROW_LABEL[kind]}</span>
        <span className="envd">
          <select aria-label={ENV_ROW_LABEL[kind]} value={selected?.value ?? ""} disabled={!selected} onChange={(event) => setPicked(event.target.value)}>
            {options.length === 0 && <option value="">none</option>}
            {options.map((option) => (
              <option key={option.value} value={option.value}>{option.text}</option>
            ))}
          </select>
          <small>{envHint(kind, pythons, conda, detecting)}</small>
        </span>
        <span />
      </div>
      {namingNewEnv && (
        <label className="fld">
          <span>Env name</span>
          <input
            value={envName}
            placeholder={PLACEHOLDER_NAME}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(event) => {
              setTypedEnvName(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => event.key === "Enter" && create()}
          />
        </label>
      )}
      <p className="made">
        Creates <code>{joinPath(location, name.trim() || PLACEHOLDER_NAME)}</code> with {kind === "existing" ? "an" : "a"} <b>{ENV_NOUN[kind]}</b>
        {madeLineTail(kind, selected?.text ?? "")}
      </p>
      {kind === "venv" && (
        <label className="made">
          <input type="checkbox" checked={installPytest} onChange={(event) => setInstallPytest(event.target.checked)} /> Install pytest into the new .venv
          (<code>.venv/bin/python -m pip install pytest</code>), so the tests run from the start.
        </label>
      )}
      {/* Git is part of how Huginn works (checkpoints, changes, commits), so it is always set up. */}
      <p className="made">Git is set up automatically on branch <code>main</code>, so every step can be saved as a commit.</p>
      {error && <p className="made start-error" role="alert">{error}</p>}
      <button className="btn pri cont" disabled={!choice || creating !== null} onClick={create}>
        {creating === "project" ? "Creating…" : creating === "pytest" ? "Installing pytest…" : "Continue to planning"}
        {!creating && <span>→</span>}
      </button>
    </div>
  );
}

// The home folder, for showing "~" paths and expanding them. Empty until Tauri answers.
function useHomeFolder(): string {
  const [home, setHome] = useState("");
  useEffect(() => {
    homeFolder().then(setHome, () => setHome(""));
  }, []);
  return home;
}
