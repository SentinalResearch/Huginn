/**
 * `editor` module: one-time Monaco setup. Import this file once, before any editor is shown.
 *
 * What it does:
 * 1. By default `@monaco-editor/react` downloads Monaco from a CDN. This app is local-only,
 *    so we hand it the copy installed in node_modules instead (`loader.config`).
 * 2. Monaco does heavy work (tokenizing, diffing) in a background web worker. Vite builds the
 *    worker file for us when it sees the `?worker` import suffix.
 * 3. Defines the "calm-light" and "calm-dark" color themes from the Calm editor mockup.
 *
 * Only the base editor worker is loaded. Python has no worker of its own in Monaco; real Python
 * smarts will come from basedpyright later. Languages that do have workers (JSON, TypeScript)
 * still get highlighting, just not Monaco's built-in validation.
 */
import * as monaco from "monaco-editor";
// Monaco's package maps "monaco-editor/<x>" to its file esm/vs/<x>.js.
import EditorWorker from "monaco-editor/editor/editor.worker?worker";
import { loader } from "@monaco-editor/react";

self.MonacoEnvironment = {
  getWorker: () => new EditorWorker(),
};

loader.config({ monaco });

/** Mockup colors, without the "#" Monaco's token rules expect. Keep in sync with App.css. */
const PALETTE = {
  light: { bg: "#fdfcf9", ink: "1f1e1d", keyword: "9b4d8a", fn: "2f6aa3", comment: "8f8b80", string: "5f7f5a", number: "c96442", faint: "#b0aca2", line: "#e4e1d7", select: "#f2e3da" },
  dark: { bg: "#1f1e1d", ink: "ecebe6", keyword: "d39bc6", fn: "8ab4e0", comment: "7d7a73", string: "8fb287", number: "d97757", faint: "#6b6962", line: "#3a3835", select: "#3a2a23" },
};

/** Builds one Monaco theme from a palette. */
function calmTheme(mode: "light" | "dark"): monaco.editor.IStandaloneThemeData {
  const c = PALETTE[mode];
  return {
    base: mode === "light" ? "vs" : "vs-dark",
    inherit: true,
    rules: [
      { token: "", foreground: c.ink },
      { token: "keyword", foreground: c.keyword },
      { token: "identifier.function", foreground: c.fn },
      { token: "type", foreground: c.fn },
      { token: "comment", foreground: c.comment, fontStyle: "italic" },
      { token: "string", foreground: c.string },
      { token: "number", foreground: c.number },
    ],
    colors: {
      "editor.background": c.bg,
      "editor.lineHighlightBackground": mode === "light" ? "#c964420d" : "#d977570f",
      "editorLineNumber.foreground": c.faint,
      "editorLineNumber.activeForeground": "#" + c.comment,
      "editorCursor.foreground": "#" + c.number,
      "editor.selectionBackground": c.select,
      "editorIndentGuide.background1": c.line,
      "editorGhostText.foreground": c.faint,
      "editorWidget.background": c.bg,
    },
  };
}

monaco.editor.defineTheme("calm-light", calmTheme("light"));
monaco.editor.defineTheme("calm-dark", calmTheme("dark"));

export { monaco };
