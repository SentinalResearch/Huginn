/**
 * `checks` module: formatting Python with Ruff in the editor.
 *
 * - `formatWithRuff` formats a file's text (used for format on save, and quick open's
 *   "Format document").
 * - `useRuffFormatting` registers Ruff as Monaco's formatter for Python, so Monaco's own
 *   Format Document (⇧⌥F, and the editor's right-click menu) uses it too.
 *
 * Formatting never writes the file: it returns text, and the caller puts it in the editor
 * (one ⌘Z step) or saves it. When Ruff is missing or the code does not parse, the text stays as
 * it is and `note` says why. The Rust half is src-tauri/src/checks/format.rs.
 */
import { useEffect, useRef } from "react";
import { monaco } from "../editor";
import { formatCode } from "./api";

/** The formatted text (or the text unchanged), and why it was not formatted, if it wasn't. */
export interface Formatted {
  text: string;
  note: string | null;
}

/** True for files Ruff formats. */
export function isFormattable(path: string): boolean {
  return path.endsWith(".py") || path.endsWith(".pyi");
}

/**
 * Formats `text`, the contents of `path` in project `root`. Resolves to the same text with a
 * note when it can't (Ruff missing, a syntax error, Ruff failed to run). Side effect: runs Ruff.
 */
export async function formatWithRuff(root: string, path: string, text: string): Promise<Formatted> {
  if (!isFormattable(path)) return { text, note: null };
  try {
    const result = await formatCode(root, path, text);
    return result.text === null ? { text, note: result.note } : { text: result.text, note: null };
  } catch (error) {
    return { text, note: String(error) };
  }
}

/**
 * Makes Ruff Monaco's Python formatter for project `root` while mounted. `onNote` hears why a
 * format did nothing (or null after one worked). Side effect: a Monaco formatting provider.
 */
export function useRuffFormatting(root: string | null, onNote: (note: string | null) => void): void {
  const onNoteRef = useRef(onNote);
  onNoteRef.current = onNote;
  useEffect(() => {
    if (!root) return;
    const provider = monaco.languages.registerDocumentFormattingEditProvider("python", {
      displayName: "Ruff",
      provideDocumentFormattingEdits: async (model) => {
        const before = model.getValue();
        const formatted = await formatWithRuff(root, model.uri.path, before);
        onNoteRef.current(formatted.note);
        // Typed while Ruff worked, or nothing to change: leave the text alone.
        if (formatted.text === before || model.getValue() !== before) return [];
        return [{ range: model.getFullModelRange(), text: formatted.text }];
      },
    });
    return () => provider.dispose();
  }, [root]);
}
