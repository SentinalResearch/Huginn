/**
 * `language_server` module: the one hook the Code screen calls to turn on Python smarts for the
 * open project: hover, completions, parameter hints, go to definition, rename, go to symbol and
 * type errors, all from basedpyright.
 *
 * It opens the session (session.ts), then connects it to Monaco (monacoSync.ts,
 * monacoProviders.ts), and undoes all of it when the project closes. When basedpyright is
 * missing or stops, the editor keeps working without smarts and `note` says why.
 */
import { useEffect, useRef, useState } from "react";
import type { LspDiagnostic } from "./lspTypes";
import { registerProviders } from "./monacoProviders";
import { DocumentSync, syncDocuments } from "./monacoSync";
import { openPythonSession } from "./session";

/** What the Code screen gives the hook. Read through a ref, so new functions never restart the server. */
export interface PythonSmartsDeps {
  /** Opens a file at a 1-based line and column (go to definition into another file). */
  openLocation: (path: string, line: number, column: number) => void;
  /** Changes another file's text (rename): an open tab gets an unsaved edit, other files are written. */
  editOtherFile: (path: string, change: (text: string) => string) => Promise<void>;
}

/** How Python smarts are doing. */
export interface PythonSmartsStatus {
  /** "starting" until the server answers, "ready" while it runs, "off" when it can't run. */
  state: "starting" | "ready" | "off";
  /** Why smarts are off (with how to install basedpyright), or null. */
  note: string | null;
}

/**
 * Runs basedpyright for `root` (null: no project) while the screen is mounted.
 * Side effects: a server process, Tauri listeners, Monaco providers, markers and an editor opener.
 */
export function usePythonSmarts(root: string | null, deps: PythonSmartsDeps): PythonSmartsStatus {
  const [status, setStatus] = useState<PythonSmartsStatus>({ state: "starting", note: null });
  const depsRef = useRef(deps);
  depsRef.current = deps;

  useEffect(() => {
    if (!root) return;
    setStatus({ state: "starting", note: null });
    let closed = false;
    let sync: DocumentSync | null = null;
    // Undoes the Monaco side (and stops the server when asked); null while not connected.
    let disconnect: ((stopServer: boolean) => void) | null = null;
    // Problems can arrive before Monaco is connected: keep them until it is.
    const early = new Map<string, LspDiagnostic[]>();
    const onDiagnostics = (path: string, diagnostics: LspDiagnostic[]) => (sync ? sync.showDiagnostics(path, diagnostics) : early.set(path, diagnostics));
    const onExit = () => {
      disconnect?.(false); // It already stopped.
      if (!closed) setStatus({ state: "off", note: "The Python language server stopped. Reopen the project to start it again." });
    };
    openPythonSession(root, { onDiagnostics, onExit }).then((result) => {
      if (!result.ok) return void (!closed && setStatus({ state: "off", note: result.note }));
      if (closed) return void result.session.stop();
      const { session } = result;
      const connected = syncDocuments(session, { root, openLocation: (...args) => depsRef.current.openLocation(...args) });
      const providers = registerProviders(session.rpc, { editOtherFile: (...args) => depsRef.current.editOtherFile(...args) });
      sync = connected;
      early.forEach((diagnostics, path) => connected.showDiagnostics(path, diagnostics));
      disconnect = (stopServer) => {
        disconnect = null;
        sync = null;
        providers.dispose();
        connected.dispose();
        if (stopServer) void session.stop();
      };
      setStatus({ state: "ready", note: null });
    });
    return () => {
      closed = true;
      disconnect?.(true);
    };
  }, [root]);

  return status;
}
