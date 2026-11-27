/**
 * `editor` module: one-time Monaco setup. Import this file once, before any editor is shown.
 *
 * What it does:
 * 1. By default `@monaco-editor/react` downloads Monaco from a CDN. This app is local-only,
 *    so we hand it the copy installed in node_modules instead (`loader.config`).
 * 2. Monaco does heavy work (tokenizing, diffing) in a background web worker. Vite builds the
 *    worker file for us when it sees the `?worker` import suffix.
 * 3. Defines the "xcode-light" and "xcode-dark" color themes from the Mentor editor mockup.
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

/**
 * Xcode's syntax colors (Default Light and Default Dark), from the Mentor editor mockup.
 * Token colors have no "#", as Monaco's rules expect. Keep in sync with App.css.
 */
const PALETTE = {
  light: { bg: "#ffffff", ink: "1d1d1f", keyword: "9b2393", fn: "326d74", comment: "5d6c79", string: "c41a16", number: "1c00cf", type: "0f68a0", lineNo: "#b4b4ba", current: "#f3f6fe", select: "#d6dcfa", cursor: "#2a44e0", guide: "#ececf0", ghost: "#a8a8ae" },
  dark: { bg: "#1f1f23", ink: "ececf0", keyword: "fc5fa3", fn: "67b7a4", comment: "7f8c98", string: "fc6a5d", number: "d0bf69", type: "5dd8ff", lineNo: "#5c5c64", current: "#26283a", select: "#3a3f66", cursor: "#4f68ff", guide: "#37373c", ghost: "#6a6a72" },
};

/** Builds one Monaco theme from a palette. */
function xcodeTheme(mode: "light" | "dark"): monaco.editor.IStandaloneThemeData {
  const c = PALETTE[mode];
  return {
    base: mode === "light" ? "vs" : "vs-dark",
    inherit: true,
    rules: [
      { token: "", foreground: c.ink },
      { token: "keyword", foreground: c.keyword, fontStyle: "bold" },
      { token: "identifier.function", foreground: c.fn },
      { token: "type", foreground: c.type },
      { token: "comment", foreground: c.comment },
      { token: "string", foreground: c.string },
      { token: "number", foreground: c.number },
    ],
    colors: {
      "editor.background": c.bg,
      "editor.lineHighlightBackground": c.current,
      "editor.lineHighlightBorder": c.current,
      "editorLineNumber.foreground": c.lineNo,
      "editorLineNumber.activeForeground": "#" + c.comment,
      "editorCursor.foreground": c.cursor,
      "editor.selectionBackground": c.select,
      "editorIndentGuide.background1": c.guide,
      "editorGhostText.foreground": c.ghost,
      "editorWidget.background": c.bg,
    },
  };
}

monaco.editor.defineTheme("xcode-light", xcodeTheme("light"));
monaco.editor.defineTheme("xcode-dark", xcodeTheme("dark"));

export { monaco };
