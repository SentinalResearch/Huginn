/**
 * Code screen: formatting Python with Ruff (the checks module's `formatWithRuff`).
 *
 * - `prepareSave` is handed to useOpenFiles: with format on save on, a Python file goes through
 *   Ruff just before it is written (the editor shows the change as one ⌘Z step).
 * - `formatCurrent` is quick open's "Format document": formats the file in front without saving.
 * - Monaco's own Format Document (⇧⌥F) is registered here too (`useRuffFormatting`).
 * - `note` says why the last format did nothing (Ruff missing, a syntax error), for the note over the code.
 */
import { useCallback, useState } from "react";
import { formatWithRuff, isFormattable, useRuffFormatting } from "../../modules/checks";
import { modelText } from "../../modules/editor";
import type { OpenFile } from "../../modules/editor";

/** What the screen gets back. */
export interface Formatting {
  /** For useOpenFiles: the text to write for a save (formatted when format on save is on). */
  prepareSave: (path: string, text: string) => Promise<string>;
  /** Formats `file` in its tab (not saved); `replace` puts the new text in, as Replace all does. */
  formatCurrent: (file: OpenFile, replace: (paths: string[], change: (text: string) => string) => Promise<void>) => Promise<void>;
  /** Why the last format did nothing, or null. */
  note: string | null;
}

/** Formatting for project `root`; `formatOnSave` turns format on save on or off. */
export function useFormatting(root: string, formatOnSave: boolean): Formatting {
  const [note, setNote] = useState<string | null>(null);
  useRuffFormatting(root, setNote);

  const prepareSave = useCallback(
    async (path: string, text: string) => (formatOnSave && isFormattable(path) ? (await formatWithRuff(root, path, text)).text : text),
    [root, formatOnSave],
  );

  const formatCurrent = useCallback(
    async (file: OpenFile, replace: (paths: string[], change: (text: string) => string) => Promise<void>) => {
      const before = modelText(file.path) ?? file.text;
      const formatted = await formatWithRuff(root, file.path, before);
      setNote(formatted.note);
      // If the person typed while Ruff worked, keep their text rather than overwrite it.
      if (formatted.text !== before) await replace([file.path], (now) => (now === before ? formatted.text : now));
    },
    [root],
  );

  return { prepareSave, formatCurrent, note };
}
