/**
 * App shell: lays out the window and connects the modules.
 *
 *   ┌───────────────────────────────────────────┐
 *   │ top bar: Open Folder, project name         │
 *   ├────────────┬──────────────────────────────┤
 *   │ file tree  │ tabs + code editor            │
 *   │ (files,    │ (editor)                      │
 *   │  git marks)├──────────────────────────────┤
 *   │            │ terminal                      │
 *   └────────────┴──────────────────────────────┘
 *
 * This file holds no feature logic of its own. It owns the top-level state (which folder is
 * open, the tabs, the latest git status) and passes it between modules, so the modules never
 * import each other.
 */
import { useCallback, useEffect, useReducer, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { FileTree, DirEntry, baseName, pickFolder, readFile, writeFile } from "./modules/files";
import { CodeEditor, EditorTabs, EMPTY_OPEN_FILES, activeFile, isDirty, openFilesReducer } from "./modules/editor";
import { FileStatus, gitStatus, markerFor } from "./modules/git";
import { TerminalPanel } from "./modules/terminal";
import { useSystemTheme } from "./useSystemTheme";
import "./App.css";

export default function App() {
  const theme = useSystemTheme();
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [tabs, dispatch] = useReducer(openFilesReducer, EMPTY_OPEN_FILES);
  const [statuses, setStatuses] = useState<FileStatus[]>([]);
  // The last error to show in the status bar, for example a file that could not be read.
  const [message, setMessage] = useState<string>("");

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

  /** Asks for a folder and makes it the open project, closing all tabs. */
  async function openFolder() {
    const folder = await pickFolder();
    if (!folder) return;
    dispatch({ type: "closedAll" });
    setStatuses([]);
    setRootPath(folder);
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
  const statusOf = (entry: DirEntry) => markerFor(entry.path, entry.isDir, statuses);

  return (
    <div className="app">
      <header className="top-bar">
        <button onClick={openFolder}>Open Folder</button>
        <span className="project-name">{rootPath ? baseName(rootPath) : "No folder open"}</span>
      </header>

      {rootPath ? (
        <div className="workspace">
          <aside className="sidebar">
            <FileTree rootPath={rootPath} activePath={tabs.activePath} onOpenFile={openFile} statusOf={statusOf} />
          </aside>
          <main className="main-area">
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
                />
              ) : (
                <div className="empty-hint">Pick a file on the left to start.</div>
              )}
            </div>
            <TerminalPanel cwd={rootPath} theme={theme} />
          </main>
        </div>
      ) : (
        <div className="welcome">
          <h1>Learn Editor</h1>
          <p>Open a project folder to start.</p>
          <button onClick={openFolder}>Open Folder</button>
        </div>
      )}

      <footer className="status-bar">{message}</footer>
    </div>
  );
}
