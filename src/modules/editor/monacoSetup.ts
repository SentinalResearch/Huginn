/**
 * `editor` module: one-time Monaco setup. Import this file once, before any editor is shown.
 *
 * What it does:
 * 1. By default `@monaco-editor/react` downloads Monaco from a CDN. This app is local-only,
 *    so we hand it the copy installed in node_modules instead (`loader.config`).
 * 2. Monaco does heavy work (tokenizing, diffing) in a background web worker. Vite builds the
 *    worker file for us when it sees the `?worker` import suffix.
 * 3. Defines the "mentor-light" and "mentor-dark" colour themes from the design tokens, so the
 *    code looks like the mockup's `pre.src` (docs/design/mentor-editor.html).
 *
 * Only the base editor worker is loaded. Python has no worker of its own in Monaco; Python
 * smarts (hover, completions, type errors) come from basedpyright through the language_server module. Languages that do have workers (JSON, TypeScript)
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
 * The editor's colours, copied from the design tokens in src/styles/design/01-tokens.css
 * (light `:root` and dark `html[data-mode=dark]`). Monaco cannot read CSS variables, so the
 * values are repeated here: keep the two in sync. Token colours have no "#", as Monaco's rules
 * expect; editor colours do. `hover` is the token's rgba written as #rrggbbaa.
 */
const PALETTE = {
  light: { bg: "#f7f6f2", ink: "1c1b19", kw: "2a44e0", str: "2f7d4f", num: "a5600f", cm: "8d8c86", sub: "#5e5d58", faint: "#b9b8b2", hover: "#1c1b190d", select: "#2a44e01f", cursor: "#1c1b19", line: "#e6e5df", mark: "#ecd04a6b" },
  dark: { bg: "#161615", ink: "ecebe6", kw: "8c9eff", str: "8fd1a6", num: "e0a458", cm: "77766f", sub: "#a3a29c", faint: "#4a4945", hover: "#ecebe60f", select: "#3d5afe3d", cursor: "#ecebe6", line: "#2a2a27", mark: "#ecd04a38" },
};

/** Monaco theme names for the two appearances. CodeEditor picks one from its `theme` prop. */
export const EDITOR_THEMES = { light: "mentor-light", dark: "mentor-dark" } as const;

/**
 * Builds one Monaco theme from a palette, following the mockup's code colours: keywords blue
 * (`.k`), strings green (`.s`), numbers amber (`.n`), comments grey italic (`.c`), and
 * everything else, function names included, in ink.
 */
function mentorTheme(mode: "light" | "dark"): monaco.editor.IStandaloneThemeData {
  const c = PALETTE[mode];
  return {
    base: mode === "light" ? "vs" : "vs-dark",
    inherit: true,
    rules: [
      { token: "", foreground: c.ink },
      { token: "keyword", foreground: c.kw },
      { token: "string", foreground: c.str },
      { token: "number", foreground: c.num },
      { token: "comment", foreground: c.cm, fontStyle: "italic" },
      { token: "identifier", foreground: c.ink },
      { token: "type", foreground: c.ink },
      { token: "delimiter", foreground: c.ink },
    ],
    colors: {
      "editor.background": c.bg,
      "editor.foreground": "#" + c.ink,
      // The current line is var(--hover), as `pre.src div.cur`, with no border around it.
      "editor.lineHighlightBackground": c.hover,
      "editor.lineHighlightBorder": "#00000000",
      "editorLineNumber.foreground": c.faint,
      "editorLineNumber.activeForeground": c.sub,
      "editorCursor.foreground": c.cursor,
      "editor.selectionBackground": c.select,
      "editor.inactiveSelectionBackground": c.hover,
      "editorIndentGuide.background1": c.line,
      "editorIndentGuide.activeBackground1": c.line,
      // Ghost text is `.ghost` in the mockup: var(--faint).
      "editorGhostText.foreground": c.faint,
      "editorWidget.background": c.bg,
      "editorGutter.background": c.bg,
      "scrollbarSlider.background": c.hover,
      "editor.findMatchHighlightBackground": c.mark,
    },
  };
}

monaco.editor.defineTheme(EDITOR_THEMES.light, mentorTheme("light"));
monaco.editor.defineTheme(EDITOR_THEMES.dark, mentorTheme("dark"));

// Monaco measures character widths when an editor is created. JetBrains Mono is bundled but
// loads a moment later, so measure again once fonts are ready, or the caret drifts off the text.
if (typeof document !== "undefined" && document.fonts) {
  document.fonts.ready.then(() => monaco.editor.remeasureFonts());
}

export { monaco };
