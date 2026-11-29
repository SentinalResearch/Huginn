/**
 * `language_server` module: keeps basedpyright's copy of each open Python file in step with
 * Monaco, shows its problems as squiggles, and opens other files for go to definition.
 *
 * One of the module's two Monaco files (the other, monacoProviders.ts, answers hover,
 * completion and the rest). Every Python model of the project is announced with `didOpen`,
 * each edit sends the whole new text (`didChange`; files are small, and a whole text can never
 * drift out of step the way a list of small changes can), and a disposed model gets `didClose`.
 */
import { monaco } from "../editor";
import { MarkerShape, toMarker, uriToPath } from "./convert";
import type { LspDiagnostic } from "./lspTypes";
import type { PythonSession } from "./session";

/** The marker owner name: other owners (Ruff) keep their own squiggles. */
export const MARKER_OWNER = "basedpyright";

/** What syncing needs from its caller. */
export interface SyncDeps {
  /** Project folder: only Python files inside it are sent to the server. */
  root: string;
  /** Opens another file at a 1-based line and column (go to definition into another file). */
  openLocation: (path: string, line: number, column: number) => void;
}

/** The running sync: show new diagnostics, and stop. */
export interface DocumentSync {
  /** Shows `diagnostics` for the file at `path` now, or as soon as it has a model. */
  showDiagnostics: (path: string, diagnostics: LspDiagnostic[]) => void;
  dispose: () => void;
}

/** True for a model this server should see: a Python file inside the project. */
function isProjectPython(model: monaco.editor.ITextModel, root: string): boolean {
  return model.getLanguageId() === "python" && model.uri.scheme === "file" && model.uri.path.startsWith(root.replace(/\/+$/, "") + "/");
}

/** Marker shape (severity as a name) → Monaco marker data. */
function toMarkerData(shape: MarkerShape): monaco.editor.IMarkerData {
  const { severity, tags, ...rest } = shape;
  return { ...rest, severity: monaco.MarkerSeverity[severity], tags: tags as monaco.MarkerTag[] | undefined };
}

/**
 * Starts syncing every project Python model with `session`, now and as models come and go.
 * Side effects: LSP notifications, Monaco markers, a Monaco editor opener.
 */
export function syncDocuments(session: PythonSession, deps: SyncDeps): DocumentSync {
  const { rpc } = session;
  const listeners = new Map<string, monaco.IDisposable>();
  // Latest problems per file path, kept for files that have no model yet.
  const latest = new Map<string, LspDiagnostic[]>();

  const applyMarkers = (model: monaco.editor.ITextModel) => {
    const diagnostics = latest.get(model.uri.path) ?? [];
    monaco.editor.setModelMarkers(model, MARKER_OWNER, diagnostics.map((d) => toMarkerData(toMarker(d))));
  };
  const open = (model: monaco.editor.ITextModel) => {
    const uri = model.uri.toString();
    if (!isProjectPython(model, deps.root) || listeners.has(uri)) return;
    rpc.notify("textDocument/didOpen", { textDocument: { uri, languageId: "python", version: model.getVersionId(), text: model.getValue() } });
    const changes = model.onDidChangeContent(() =>
      rpc.notify("textDocument/didChange", { textDocument: { uri, version: model.getVersionId() }, contentChanges: [{ text: model.getValue() }] }),
    );
    listeners.set(uri, changes);
    applyMarkers(model);
  };
  const close = (model: monaco.editor.ITextModel) => {
    const uri = model.uri.toString();
    const changes = listeners.get(uri);
    if (!changes) return;
    changes.dispose();
    listeners.delete(uri);
    rpc.notify("textDocument/didClose", { textDocument: { uri } });
  };

  monaco.editor.getModels().forEach(open);
  const created = monaco.editor.onDidCreateModel(open);
  const disposed = monaco.editor.onWillDisposeModel(close);
  const opener = monaco.editor.registerEditorOpener({
    openCodeEditor: (source, resource, selectionOrPosition) => {
      // The same file: Monaco moves the cursor itself.
      if (resource.path === source.getModel()?.uri.path) return false;
      const place = selectionOrPosition && "startLineNumber" in selectionOrPosition
        ? { line: selectionOrPosition.startLineNumber, column: selectionOrPosition.startColumn }
        : { line: selectionOrPosition?.lineNumber ?? 1, column: selectionOrPosition?.column ?? 1 };
      deps.openLocation(uriToPath(resource.toString()), place.line, place.column);
      return true;
    },
  });

  const showDiagnostics = (path: string, diagnostics: LspDiagnostic[]) => {
    latest.set(path, diagnostics);
    const model = monaco.editor.getModels().find((m) => m.uri.path === path);
    if (model) applyMarkers(model);
  };
  const dispose = () => {
    created.dispose();
    disposed.dispose();
    opener.dispose();
    for (const model of monaco.editor.getModels()) {
      if (listeners.has(model.uri.toString())) monaco.editor.setModelMarkers(model, MARKER_OWNER, []);
      close(model);
    }
  };
  return { showDiagnostics, dispose };
}
