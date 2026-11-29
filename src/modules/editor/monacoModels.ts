/**
 * `editor` module: reads and changes the text of open files through Monaco's "models" (one per
 * file), for work that happens outside the visible editor: saving with ⌘S from anywhere, and
 * applying a mentor suggestion as one undoable edit.
 *
 * Monaco-specific, like CodeEditor.tsx and monacoSetup.ts. A model is found by the same id
 * `@monaco-editor/react` gives it: `monaco.Uri.parse(path)`. If this changed, the editor and
 * these helpers would each make their own copy of a file and drift apart.
 */
import { monaco } from "./monacoSetup";
import { languageFor } from "./languages";
import { minimalEdit } from "./minimalEdit";

/** The Monaco model id for a file path, matching `@monaco-editor/react`. */
function uriFor(path: string): monaco.Uri {
  return monaco.Uri.parse(path);
}

/**
 * The text in the editor for `path` right now, or null when Monaco has no model for it.
 * Fresher than React state: it already holds the keystroke typed a moment ago.
 */
export function modelText(path: string): string | null {
  return monaco.editor.getModel(uriFor(path))?.getValue() ?? null;
}

/**
 * Replaces lines `fromLine`..`toLine` (1-based, inclusive) of the file at `path` with
 * `newText`, as one step the person can undo with ⌘Z. `currentText` is used to create the
 * model when the file has never been shown. Line numbers outside the file are clamped.
 *
 * Returns the file's whole new text. Side effect: changes the Monaco model.
 */
export function applyLineEdit(path: string, currentText: string, fromLine: number, toLine: number, newText: string): string {
  const uri = uriFor(path);
  const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(currentText, languageFor(path), uri);
  const lastLine = model.getLineCount();
  const first = Math.min(Math.max(fromLine, 1), lastLine);
  const last = Math.min(Math.max(toLine, first), lastLine);
  const range = new monaco.Range(first, 1, last, model.getLineMaxColumn(last));
  // pushStackElement on both sides makes this edit its own undo step.
  model.pushStackElement();
  model.pushEditOperations([], [{ range, text: newText.replace(/\n$/, "") }], () => null);
  model.pushStackElement();
  return model.getValue();
}

/**
 * Puts `text` into the Monaco model of `path` (when Monaco has one), as one step ⌘Z can undo.
 * Used when a file changed on disk or was formatted: the tab's model must show the new text,
 * and undo should be able to bring the old text back. Only the part that differs is replaced
 * (minimalEdit.ts), so the cursor stays put. Does nothing when the model already holds `text`.
 * Side effect: changes the Monaco model; the visible editor's onChange fires for it.
 */
export function replaceModelText(path: string, text: string): void {
  const model = monaco.editor.getModel(uriFor(path));
  if (!model || model.getValue() === text) return;
  // Only the changed middle is replaced, so the cursor and scroll stay where they were.
  const splice = minimalEdit(model.getValue(), text);
  const start = model.getPositionAt(splice.start);
  const end = model.getPositionAt(splice.end);
  const range = new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column);
  model.pushStackElement();
  model.pushEditOperations([], [{ range, text: splice.text }], () => null);
  model.pushStackElement();
}

/**
 * Forgets Monaco's copy of a closed file, so reopening it later starts from the disk text
 * with a fresh undo history. Side effect: disposes the model, if there is one.
 */
export function disposeModel(path: string): void {
  monaco.editor.getModel(uriFor(path))?.dispose();
}
