/**
 * `editor` module: the Monaco code editor for the file in front.
 *
 * Each file gets its own Monaco "model" (keyed by `path`), so switching tabs keeps each file's
 * undo history and cursor position. ⌘S calls `onSave`.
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
  /** "light" or "dark", following the system setting. */
  theme: "light" | "dark";
}

/** Shows one file in Monaco. */
export function CodeEditor({ path, text, onChange, onSave, theme }: CodeEditorProps) {
  // Monaco registers the ⌘S shortcut once, when it mounts. A ref lets that one shortcut always
  // call the newest `onSave`, instead of the version from the first render.
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  const handleMount: OnMount = (editor) => {
    // Read the text from Monaco itself, not from React state: if ⌘S comes right after a
    // keystroke, React may not have re-rendered yet and its copy would miss that keystroke.
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => onSaveRef.current(editor.getValue()));
    editor.focus();
  };

  return (
    <Editor
      path={path}
      value={text}
      language={languageFor(path)}
      theme={theme === "dark" ? "vs-dark" : "vs"}
      onChange={(value) => onChange(value ?? "")}
      onMount={handleMount}
      options={{
        fontSize: 14,
        minimap: { enabled: false }, // Less clutter for learners.
        scrollBeyondLastLine: false,
        automaticLayout: true, // Resize with the window.
        tabSize: 4, // The Python standard (PEP 8).
        insertSpaces: true,
      }}
    />
  );
}
