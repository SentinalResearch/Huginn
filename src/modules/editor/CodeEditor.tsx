/**
 * `editor` module: the Monaco code editor for the file in front.
 *
 * Each file gets its own Monaco "model" (keyed by `path`), so switching tabs keeps each file's
 * undo history and cursor position. ⌘S calls `onSave`. Ghost text is registered separately
 * (ghost_text module) and appears here because `inlineSuggest` is on.
 *
 * All Monaco-specific code in the module is in this file and monacoSetup.ts.
 */
import { useEffect, useRef } from "react";
import Editor, { OnMount } from "@monaco-editor/react";
import { monaco } from "./monacoSetup";
import { languageFor } from "./languages";

/** What the editor needs from its parent. */
export interface CodeEditorProps {
  /** Absolute path of the file shown. Used as the Monaco model id. */
  path: string;
  /** The file's current text. */
  text: string;
  /** Called on every edit with the full new text. */
  onChange: (text: string) => void;
  /** Called when the person presses ⌘S, with the exact text in the editor at that moment. */
  onSave: (text: string) => void;
  /** Called when the cursor moves, with 1-based line and column, for the status bar. */
  onCursorChange?: (line: number, column: number) => void;
  /** "light" or "dark", following the system setting. */
  theme: "light" | "dark";
}

/** Shows one file in Monaco. */
export function CodeEditor({ path, text, onChange, onSave, onCursorChange, theme }: CodeEditorProps) {
  // Monaco registers the ⌘S shortcut and cursor listener once, when it mounts. Refs let them
  // always call the newest callbacks, instead of the versions from the first render.
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursorChange);
  useEffect(() => {
    onSaveRef.current = onSave;
    onCursorRef.current = onCursorChange;
  }, [onSave, onCursorChange]);

  const handleMount: OnMount = (editor) => {
    // Read the text from Monaco itself, not from React state: if ⌘S comes right after a
    // keystroke, React may not have re-rendered yet and its copy would miss that keystroke.
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => onSaveRef.current(editor.getValue()));
    editor.onDidChangeCursorPosition((event) => onCursorRef.current?.(event.position.lineNumber, event.position.column));
    editor.focus();
  };

  return (
    <Editor
      path={path}
      value={text}
      language={languageFor(path)}
      theme={theme === "dark" ? "xcode-dark" : "xcode-light"}
      onChange={(value) => onChange(value ?? "")}
      onMount={handleMount}
      options={{
        fontFamily: "'SF Mono', ui-monospace, Menlo, 'JetBrains Mono', monospace",
        fontSize: 13,
        lineHeight: 23, // Airy lines, as in the mockup (1.8 × 13 px).
        minimap: { enabled: false }, // Less clutter for learners.
        scrollBeyondLastLine: false,
        automaticLayout: true, // Resize with the window.
        tabSize: 4, // The Python standard (PEP 8).
        insertSpaces: true,
        renderLineHighlight: "line",
        // No boxes around every copy of the word under the cursor: calmer, as in the mockup.
        occurrencesHighlight: "off",
        selectionHighlight: false,
        padding: { top: 14 },
        inlineSuggest: { enabled: true }, // Shows ghost text from the ghost_text module.
        quickSuggestions: false, // Monaco's own word popup would compete with ghost text.
        overviewRulerBorder: false,
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
      }}
    />
  );
}
