/**
 * `editor` module: one-time Monaco setup. Import this file once, before any editor is shown.
 *
 * What it does:
 * 1. By default `@monaco-editor/react` downloads Monaco from a CDN. This app is local-only,
 *    so we hand it the copy installed in node_modules instead (`loader.config`).
 * 2. Monaco does heavy work (tokenizing, diffing) in a background web worker. Vite builds the
 *    worker file for us when it sees the `?worker` import suffix.
 * 3. Defines the "mentor-light" and "mentor-dark" colour themes with the opencode look's colours, so
 *    the code matches the panels around it (src/styles/opencode/).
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
 * The editor's colours: opencode's, as src/styles/opencode/ gives them to the rest of the app.
 * Monaco cannot read CSS variables, so the values are repeated here: keep the two in sync
 * (02-tokens.css names each one's --v2-* source). Token colours have no "#", as Monaco's rules
 * expect; editor colours do, some ending in two digits of transparency.
 */
const PALETTE = {
  light: { bg: "#ffffff", widget: "#ffffff", ink: "161616", kw: "c83d8b", str: "198b43", num: "007b80", type: "5230c2", punct: "5c5c5c", cm: "5c5c5c", sub: "#161616", faint: "#aeaeae", hover: "#0000000a", select: "#7698fd47", line: "#00000014", mark: "#f6c2515c", slider: "#00000029" },
  dark: { bg: "#161616", widget: "#242424", ink: "fafafa", kw: "f799c6", str: "96e3a6", num: "93e9f6", type: "9e99f7", punct: "aeaeae", cm: "aeaeae", sub: "#fafafa", faint: "#5c5c5c", hover: "#ffffff0f", select: "#7698fd47", line: "#ffffff14", mark: "#f6c25142", slider: "#ffffff29" },
};

/** Monaco theme names for the two appearances. CodeEditor picks one from its `theme` prop. */
export const EDITOR_THEMES = { light: "mentor-light", dark: "mentor-dark" } as const;

/**
 * Builds one Monaco theme from a palette, with opencode's code colours: keywords pink, strings
 * green, numbers cyan, types purple, comments and punctuation grey, everything else in ink.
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
      { token: "type", foreground: c.type },
      { token: "delimiter", foreground: c.punct },
    ],
    colors: {
      "editor.background": c.bg,
      "editor.foreground": "#" + c.ink,
      // The current line is var(--hover), as `pre.src div.cur`, with no border around it.
      "editor.lineHighlightBackground": c.hover,
      "editor.lineHighlightBorder": "#00000000",
      "editorLineNumber.foreground": c.faint,
      "editorLineNumber.activeForeground": c.sub,
      "editorCursor.foreground": "#" + c.ink,
      "editor.selectionBackground": c.select,
      "editor.inactiveSelectionBackground": c.hover,
      "editorIndentGuide.background1": c.line,
      "editorIndentGuide.activeBackground1": c.line,
      // Ghost text is `.ghost` in the mockup: var(--faint).
      "editorGhostText.foreground": c.faint,
      "editorWidget.background": c.widget,
      "editorGutter.background": c.bg,
      "scrollbarSlider.background": c.slider,
      "editor.findMatchHighlightBackground": c.mark,
      // Brackets in the punctuation grey; Monaco's default colours them blue, green and gold.
      ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((depth) => [`editorBracketHighlight.foreground${depth}`, "#" + c.punct])),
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
