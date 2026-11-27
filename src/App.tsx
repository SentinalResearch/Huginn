/**
 * App shell: lays out the window and connects the modules, following the Calm editor mockup.
 *
 *   ┌─────────────────────────────────────────────────────────────┐
 *   │ title bar: project name · model status (TitleBar)            │
 *   ├────────────┬─────────────────────────────────────┬──────────┤
 *   │ files      │ tabs + code editor (+ ghost text)    │ Mentor   │
 *   │ (tree with ├─────────────────────────────────────┤ chat     │
 *   │  git marks)│ terminal: Run file, Hide             │ (⌘K)     │
 *   │            ├─────────────────────────────────────┤          │
 *   │            │ status bar: Help, Ln/Col, Mentor, Focus         │
 *   └────────────┴─────────────────────────────────────┴──────────┘
 *
 * With no folder open, the Welcome screen shows instead; the Models screen replaces either.
 * This file holds no feature logic of its own. It owns the top-level state (open folder, tabs,
 * git status, model settings) and passes it between modules, so modules never import each other.
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { FileTree, DirEntry, baseName, listDir, pickFolder, readFile, writeFile } from "./modules/files";
import { CodeEditor, EditorTabs, EMPTY_OPEN_FILES, activeFile, isDirty, languageFor, monaco, openFilesReducer } from "./modules/editor";
import { FileStatus, gitStatus, markerFor } from "./modules/git";
import { TerminalCommand, TerminalPanel, runCommandFor } from "./modules/terminal";
import { ModelsView, Role, chat, completeCode, useModelSettings } from "./modules/model_settings";
import { registerGhostText } from "./modules/ghost_text";
import { MentorPanel } from "./modules/mentor_chat";
import type { CodeContext } from "./modules/prompts";
import { TitleBar, ModelBadge } from "./shell/TitleBar";
import { StatusBar } from "./shell/StatusBar";
import { Welcome } from "./shell/Welcome";
import { RecentProject, addRecent, loadRecent, saveRecent } from "./shell/recentProjects";
import { useSystemTheme } from "./useSystemTheme";
import "./App.css";

/** Token limit for a line of code from ghost text. */
const COMPLETION_TOKENS = 64;
/** Options for ghost-text hints: one short line, and never any thinking (it must be quick). */
const HINT_OPTIONS = { maxTokens: 60, temperature: 0.2, reasoningEffort: "none" };

/** Names shown for Monaco language ids in the status bar. */
const LANGUAGE_NAMES: Record<string, string> = { python: "Python", markdown: "Markdown", json: "JSON", plaintext: "Plain text" };

export default function App() {
  const theme = useSystemTheme();
  const models = useModelSettings();
  const [showModels, setShowModels] = useState(false);
  const [rootPath, setRootPath] = useState<string | null>(null);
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
  // Increases on each ⌘K, telling the Mentor panel to focus its question box.
  const [mentorFocus, setMentorFocus] = useState(0);

  // Ghost text is registered once, so it reads the newest model settings through this ref.
  const modelsRef = useRef(models);
  modelsRef.current = models;

  // ⌘K opens the Mentor and puts the cursor in its question box. Listening in the capture phase
  // lets this run before Monaco, which otherwise treats ⌘K as the start of a two-key shortcut.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        event.stopPropagation();
        setMentorOpen(true);
        setFocus(false);
        setMentorFocus((n) => n + 1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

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

  /** Re-reads git status for the open folder. Errors are shown, not thrown. */
  const refreshGit = useCallback(() => {
    if (!rootPath) return;
    gitStatus(rootPath).then(setStatuses).catch((error) => setMessage(String(error)));
  }, [rootPath]);

  // Refresh markers when a folder opens and whenever the window comes back into focus,
  // because the person may have changed files in another app or in the terminal.
  useEffect(() => {
    refreshGit();
    window.addEventListener("focus", refreshGit);
    return () => window.removeEventListener("focus", refreshGit);
  }, [refreshGit]);

  /** Makes `folder` the open project: closes all tabs, remembers it, checks for a .venv. */
  function openProject(folder: string) {
    dispatch({ type: "closedAll" });
    setStatuses([]);
    setRootPath(folder);
    setShowModels(false);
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

  /** The model badge for a role, for the title bar. Ready means loaded and answering. */
  function badge(role: Role, label: string): ModelBadge {
    const choice = models.choiceFor(role);
    if (!choice) return { label: `${label} · not set`, state: "missing" };
    const busy = role === "completions" && ghostBusy;
    return { label: `${label} · ${choice.model}`, state: busy ? "busy" : models.isLoaded(role) ? "ready" : "missing" };
  }

  // The Mentor reads the open file through a ref, so it always gets the latest text.
  const contextRef = useRef<CodeContext | null>(null);
  const badges = [badge("completions", "Coder"), badge("mentor", "Mentor")];
  const modelsReady = badges.every((b) => b.state !== "missing");

  const statusOf = (entry: DirEntry) => markerFor(entry.path, entry.isDir, statuses);
  const language = current ? (LANGUAGE_NAMES[languageFor(current.path)] ?? languageFor(current.path)) : "";
  contextRef.current = current ? { fileName: baseName(current.path), language, code: current.text } : null;

  return (
    <div className="win">
      <TitleBar
        title={showModels ? "Settings" : rootPath ? baseName(rootPath) : "Welcome"}
        subtitle={showModels ? "Models" : undefined}
        models={badges}
        onOpenModels={() => setShowModels(true)}
      />

      <div className="views">
        {showModels ? (
          <div className="view scroll">
            <ModelsView handle={models} onDone={() => setShowModels(false)} />
          </div>
        ) : !rootPath ? (
          <div className="view scroll">
            <Welcome
              recent={recent}
              onOpenFolder={openFolder}
              onOpenRecent={openProject}
              modelsReady={modelsReady}
              modelLine={modelsReady ? "Models ready on your machines. Nothing leaves your network." : "Some models are not connected yet."}
              onOpenModels={() => setShowModels(true)}
            />
          </div>
        ) : null}

        {/* The build view stays mounted under the Models screen, so the shell and tabs survive a visit. */}
        {rootPath && (
          <div className={`view build${focus ? " focus" : ""}`} hidden={showModels}>
            <aside className="side">
              <div className="side-head">
                <p className="lab">Files</p>
                <button className="btn sm" onClick={openFolder}>Open…</button>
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
                  <div className="empty-hint">Pick a file on the left to start.</div>
                )}
              </div>

              <div className={`term${terminalOpen ? "" : " shut"}`}>
                <div className="ttabs">
                  <span className="on">Terminal</span>
                  <span className="r">
                    <button className="btn sm" disabled={!runCommand} onClick={runFile} title={runCommand ?? "Open a Python file to run it"}>
                      Run file
                    </button>
                    <button className="btn sm" onClick={() => setTerminalOpen(!terminalOpen)}>
                      {terminalOpen ? "Hide" : "Show"}
                    </button>
                  </span>
                </div>
                <div className="term-body">
                  <TerminalPanel cwd={rootPath} theme={theme} command={command} />
                </div>
              </div>

              <StatusBar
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
              <MentorPanel key={rootPath} models={models} getContext={() => contextRef.current} focusSignal={mentorFocus} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
