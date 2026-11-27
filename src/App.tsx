/**
 * App shell: lays out the window and connects the modules, following the Mentor editor mockup
 * (Xcode's window anatomy in a minimal Swiss style).
 *
 *   ┌──────────────────────────────────────────────────────────────────┐
 *   │ toolbar: ▶ ■  project ⎇ branch  [ activity view ⌘K ]  ● models    │
 *   ├──┬───────────┬──────────────────────────────────┬────────────────┤
 *   │  │ files     │ tabs                              │ ✦ Mentor       │
 *   │r │ (tree,    │ breadcrumb                        │ (inspector:    │
 *   │a │  git      │ code editor (+ ghost text)        │  chat, ⌘K)     │
 *   │i │  marks)   ├──────────────────────────────────┤                │
 *   │l │           │ dock: terminal, Run file, Hide    │                │
 *   │  │           ├──────────────────────────────────┤                │
 *   │  │           │ status: ⎇ Help Line/Hint/Off … Mentor Focus        │
 *   └──┴───────────┴──────────────────────────────────┴────────────────┘
 *
 * With no folder open, the Welcome screen shows; Settings (appearance and models) replaces either.
 * This file holds no feature logic of its own. It owns the top-level state (open folder, tabs,
 * git status, model settings) and passes it between modules, so modules never import each other.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { FileTree, DirEntry, baseName, listDir, pickFolder, readFile, writeFile } from "./modules/files";
import { CodeEditor, EditorTabs, EMPTY_OPEN_FILES, activeFile, isDirty, languageFor, monaco, openFilesReducer } from "./modules/editor";
import { FileStatus, gitBranch, gitStatus, markerFor } from "./modules/git";
import { STOP_KEY, TerminalCommand, TerminalPanel, runCommandFor } from "./modules/terminal";
import { ModelsView, Role, chat, completeCode, useModelSettings } from "./modules/model_settings";
import { registerGhostText } from "./modules/ghost_text";
import { MentorPanel } from "./modules/mentor_chat";
import type { CodeContext } from "./modules/prompts";
import { ModelBadge, Toolbar } from "./shell/Toolbar";
import { Rail, RailPage } from "./shell/Rail";
import { StatusBar } from "./shell/StatusBar";
import { Welcome } from "./shell/Welcome";
import { AppearanceSection } from "./shell/AppearanceSection";
import { RecentProject, addRecent, loadRecent, saveRecent } from "./shell/recentProjects";
import { useAppearance } from "./shell/useAppearance";
import "./App.css";

/** Token limit for a line of code from ghost text. */
const COMPLETION_TOKENS = 64;
/** Options for ghost-text hints: one short line, and never any thinking (it must be quick). */
const HINT_OPTIONS = { maxTokens: 60, temperature: 0.2, reasoningEffort: "none" };

/** Names shown for Monaco language ids in the toolbar and status bar. */
const LANGUAGE_NAMES: Record<string, string> = { python: "Python", markdown: "Markdown", json: "JSON", plaintext: "Plain text" };

export default function App() {
  const { mode, setMode, theme } = useAppearance();
  const models = useModelSettings();
  const [page, setPage] = useState<RailPage>("code");
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [branch, setBranch] = useState<string | null>(null);
  const [hasVenv, setHasVenv] = useState(false);
  const [tabs, dispatch] = useReducer(openFilesReducer, EMPTY_OPEN_FILES);
  const [statuses, setStatuses] = useState<FileStatus[]>([]);
  const [message, setMessage] = useState("");
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [focus, setFocus] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [command, setCommand] = useState<TerminalCommand | null>(null);
  const [recent, setRecent] = useState<RecentProject[]>(loadRecent);
  const [ghostBusy, setGhostBusy] = useState(false);
  const [mentorOpen, setMentorOpen] = useState(true);
  const [mentorActivity, setMentorActivity] = useState<string | null>(null);
  // Increases on each ⌘K, telling the Mentor panel to focus its question box.
  const [mentorFocus, setMentorFocus] = useState(0);

  // Ghost text is registered once, so it reads the newest model settings through this ref.
  const modelsRef = useRef(models);
  modelsRef.current = models;

  /** Opens the Mentor and puts the cursor in its question box. */
  const askMentor = useCallback(() => {
    setPage("code");
    setMentorOpen(true);
    setFocus(false);
    setMentorFocus((n) => n + 1);
  }, []);

  // Keyboard shortcuts: ⌘K asks the Mentor, ⌘. toggles Focus mode. Listening in the capture phase
  // lets these run before Monaco, which otherwise treats ⌘K as the start of a two-key shortcut.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key === "k") askMentor();
      else if (key === ".") setFocus((on) => !on);
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [askMentor]);

  useEffect(() => {
    /** The endpoint and model for Completions, or an error the provider quietly ignores. */
    const completions = () => {
      const choice = modelsRef.current.choiceFor("completions");
      if (!choice) throw new Error("No Completions model chosen");
      return choice;
    };
    const registration = registerGhostText(monaco, {
      getLevel: () => modelsRef.current.settings.helpLevel,
      complete: async (prefix, suffix) => {
        const { endpoint, model } = completions();
        return (await completeCode(endpoint, model, prefix, suffix, COMPLETION_TOKENS)).text;
      },
      ask: async (messages) => {
        const { endpoint, model } = completions();
        return (await chat(endpoint, model, messages, HINT_OPTIONS)).text;
      },
      onBusyChange: setGhostBusy,
    });
    return () => registration.dispose();
  }, []);

  /** Re-reads git status and branch for the open folder. Errors are shown, not thrown. */
  const refreshGit = useCallback(() => {
    if (!rootPath) return;
    gitStatus(rootPath).then(setStatuses).catch((error) => setMessage(String(error)));
    gitBranch(rootPath).then(setBranch).catch(() => setBranch(null));
  }, [rootPath]);

  // Refresh git when a folder opens and whenever the window comes back into focus,
  // because the person may have changed files or branches in another app or the terminal.
  useEffect(() => {
    refreshGit();
    window.addEventListener("focus", refreshGit);
    return () => window.removeEventListener("focus", refreshGit);
  }, [refreshGit]);

  /** Makes `folder` the open project: closes all tabs, remembers it, checks for a .venv. */
  function openProject(folder: string) {
    dispatch({ type: "closedAll" });
    setStatuses([]);
    setBranch(null);
    setRootPath(folder);
    setPage("code");
    const updated = addRecent(recent, folder, Date.now());
    setRecent(updated);
    saveRecent(updated);
    listDir(folder)
      .then((entries) => setHasVenv(entries.some((e) => e.isDir && e.name === ".venv")))
      .catch(() => setHasVenv(false));
  }

  async function openFolder() {
    const folder = await pickFolder();
    if (folder) openProject(folder);
  }

  /** Opens `path` in a tab, reading it from disk unless it already has a tab. */
  async function openFile(path: string) {
    if (tabs.files.some((f) => f.path === path)) {
      dispatch({ type: "selected", path });
      return;
    }
    try {
      dispatch({ type: "opened", path, text: await readFile(path) });
      setMessage("");
    } catch (error) {
      setMessage(String(error));
    }
  }

  /** Saves `text` to the file at `path`, then refreshes git markers. */
  async function saveFile(path: string, text: string) {
    try {
      await writeFile(path, text);
      // Also record the text as edited, in case ⌘S arrived before the last edit reached state.
      dispatch({ type: "edited", path, text });
      dispatch({ type: "saved", path, text });
      setMessage(`Saved ${baseName(path)}`);
      refreshGit();
    } catch (error) {
      setMessage(String(error));
    }
  }

  /** Closes a tab, asking first if it has unsaved changes. */
  async function closeTab(path: string) {
    const file = tabs.files.find((f) => f.path === path);
    if (file && isDirty(file)) {
      const discard = await ask(`${baseName(path)} has unsaved changes. Close it anyway?`, {
        title: "Unsaved changes",
        kind: "warning",
        okLabel: "Close without saving",
        cancelLabel: "Keep open",
      });
      if (!discard) return;
    }
    dispatch({ type: "closed", path });
  }

  const current = activeFile(tabs);
  const runCommand = current ? runCommandFor(current.path, hasVenv) : null;

  /** Saves the file in front, then runs it in the terminal. */
  async function runFile() {
    if (!current || !runCommand) return;
    if (isDirty(current)) await saveFile(current.path, current.text);
    setTerminalOpen(true);
    setCommand({ id: Date.now(), text: runCommand });
  }

  /** Stops whatever runs in the terminal, as Ctrl+C would. */
  function stopRun() {
    setCommand({ id: Date.now(), text: STOP_KEY, raw: true });
  }

  /** The model badge for a role, for the toolbar. Ready means loaded and answering. */
  function badge(role: Role, label: string): ModelBadge {
    const choice = models.choiceFor(role);
    if (!choice) return { label: `${label} not set`, state: "missing" };
    const busy = (role === "completions" && ghostBusy) || (role === "mentor" && !!mentorActivity);
    return { label: `${label} · ${choice.model}`, state: busy ? "busy" : models.isLoaded(role) ? "ready" : "missing" };
  }
  const badges = [badge("completions", "coder"), badge("mentor", "mentor")];

  // The Mentor reads the open file through a ref, so it always gets the latest text.
  const contextRef = useRef<CodeContext | null>(null);
  const statusOf = (entry: DirEntry) => markerFor(entry.path, entry.isDir, statuses);
  const language = current ? (LANGUAGE_NAMES[languageFor(current.path)] ?? languageFor(current.path)) : "";
  contextRef.current = current ? { fileName: baseName(current.path), language, code: current.text } : null;

  const activity = mentorActivity ?? (ghostBusy ? "Coder suggesting…" : null);
  const projectName = rootPath ? baseName(rootPath) : "Learn Editor";

  return (
    <div className="win">
      <Toolbar
        title={page === "settings" ? "Settings" : projectName}
        branch={page === "code" ? branch : null}
        context={page === "code" ? language : ""}
        activity={activity}
        models={badges}
        canRun={!!runCommand}
        onRun={runFile}
        onStop={stopRun}
        onAsk={askMentor}
        onOpenModels={() => setPage("settings")}
      />

      <div className="body">
        <Rail page={page} onPage={setPage} mentorOpen={mentorOpen} onMentor={setMentorOpen} projectOpen={!!rootPath} />

        <div className="views">
          {page === "settings" && (
            <div className="view scroll">
              <AppearanceSection mode={mode} onMode={setMode} />
              <ModelsView handle={models} onDone={() => setPage("code")} />
            </div>
          )}

          {page === "code" && !rootPath && (
            <div className="view scroll">
              <Welcome
                recent={recent}
                onOpenFolder={openFolder}
                onOpenRecent={openProject}
                models={(["completions", "mentor", "planner"] as Role[]).map((role) => {
                  const choice = models.choiceFor(role);
                  return { label: role === "completions" ? "coder" : role, where: choice ? `${choice.model} · ${choice.endpoint.name}` : "not set", ready: models.isLoaded(role) };
                })}
                onOpenModels={() => setPage("settings")}
              />
            </div>
          )}

          {/* The editor stays mounted under Settings, so the shell, tabs and chat survive a visit. */}
          {rootPath && (
            <div className={`view build${focus ? " focus" : ""}`} hidden={page !== "code"}>
              <aside className="side">
                <div className="hd">
                  <span>{projectName.toUpperCase()}</span>
                  <button className="btn sm" onClick={openFolder} title="Open another folder">Open…</button>
                </div>
                <FileTree rootPath={rootPath} activePath={tabs.activePath} onOpenFile={openFile} statusOf={statusOf} />
              </aside>

              <div className="ed">
                <EditorTabs
                  files={tabs.files}
                  activePath={tabs.activePath}
                  onSelect={(path) => dispatch({ type: "selected", path })}
                  onClose={closeTab}
                />
                {current && (
                  <div className="bc">
                    {projectName} <span>›</span> <b>{baseName(current.path)}</b>
                  </div>
                )}
                <div className="editor-area">
                  {current ? (
                    <CodeEditor
                      path={current.path}
                      text={current.text}
                      theme={theme}
                      onChange={(text) => dispatch({ type: "edited", path: current.path, text })}
                      onSave={(text) => saveFile(current.path, text)}
                      onCursorChange={(line, column) => setCursor({ line, column })}
                    />
                  ) : (
                    <div className="empty-hint">
                      <b>No file open</b>
                      <span>Pick a file on the left, or press ⌘K to ask the mentor.</span>
                    </div>
                  )}
                </div>

                <div className={`dock${terminalOpen ? "" : " shut"}`}>
                  <div className="dtabs">
                    <span className="on">Terminal</span>
                    <span className="r">
                      <button className="btn sm" disabled={!runCommand} onClick={runFile} title={runCommand ?? "Open a Python file to run it"}>
                        ▶ Run file
                      </button>
                      <button className="btn sm" onClick={() => setTerminalOpen(!terminalOpen)}>{terminalOpen ? "Hide" : "Show"}</button>
                    </span>
                  </div>
                  <div className="term-body">
                    <TerminalPanel cwd={rootPath} theme={theme} command={command} />
                  </div>
                </div>

                <StatusBar
                  branch={branch}
                  helpLevel={models.settings.helpLevel}
                  onHelpLevel={(helpLevel) => models.update({ ...models.settings, helpLevel })}
                  language={language}
                  line={cursor.line}
                  column={cursor.column}
                  focus={focus}
                  onFocus={setFocus}
                  mentorOpen={mentorOpen}
                  onMentor={setMentorOpen}
                  message={message}
                />
              </div>

              {/* Hidden rather than removed when closed, so the conversation is kept. A new project starts a new chat. */}
              <div className="mentor-slot" hidden={!mentorOpen}>
                <MentorPanel key={rootPath} models={models} getContext={() => contextRef.current} focusSignal={mentorFocus} onActivity={setMentorActivity} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
