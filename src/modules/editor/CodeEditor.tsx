/**
 * `editor` module: the Monaco code editor for the file in front, styled like the mockup's code
 * (`pre.src` in docs/design/mentor-editor.html): JetBrains Mono 14 px on 28 px lines, quiet
 * line numbers, the current line in var(--hover), and the design's code colours.
 *
 * Each file gets its own Monaco "model" (keyed by `path`), so switching tabs keeps each file's
 * undo history and cursor position. ⌘S calls `onSave`. Ghost text is registered separately
 * (ghost_text module, from App.tsx) and appears here because `inlineSuggest` is on.
 *
 * Extras drawn as Monaco decorations (styles in editor.css):
 * - gutter marks for lines changed since the last commit, when the caller knows `baseText`;
 * - a short highlight on a line the mentor points to (`reveal`);
 * - dots beside the lines where a stepped-through program should stop (`stops`);
 * - the line a stepped-through program is about to run (`pausedLine`).
 *
 * Font size, tab size and word wrap come from the person's settings (`settings`, editorSettings.ts).
 *
 * All Monaco-specific code in the module is in this file, monacoModels.ts and monacoSetup.ts.
 * Used by the Code screen (src/screens/code).
 */
import { RefObject, useEffect, useRef, useState } from "react";
import Editor, { OnMount } from "@monaco-editor/react";
import { EDITOR_THEMES, monaco } from "./monacoSetup";
import { languageFor } from "./languages";
import { lineChanges } from "./lineChanges";
import { DEFAULT_EDITOR_SETTINGS, EditorSettings } from "./editorSettings";
import "./editor.css";

/** A request to scroll to a line and highlight it. A new `id` means "do it again". */
export interface RevealRequest {
  path: string;
  /** 1-based line number. */
  line: number;
  /** Optional 1-based column for the cursor; 1 when missing. */
  column?: number;
  /** Optional: false skips the yellow flash (Back and Forward only move the cursor). */
  flash?: boolean;
  id: number;
}

/** What the editor needs from its parent. */
export interface CodeEditorProps {
  /** Absolute path of the file shown. Used as the Monaco model id. */
  path: string;
  /** The file's current text. */
  text: string;
  /** Called on every edit with the full new text. */
  onChange: (text: string) => void;
  /** Called when the person presses ⌘S inside the editor, with the exact text at that moment. */
  onSave: (text: string) => void;
  /** Called when the cursor moves, with 1-based line and column, for the tab row and the header. */
  onCursorChange?: (line: number, column: number) => void;
  /** "light" or "dark": picks the mentor-light or mentor-dark theme. */
  theme: "light" | "dark";
  /**
   * The file's text at the last commit, for the green/amber gutter marks; "" for a file git
   * does not know yet (every line is new); null or missing when unknown (no marks).
   */
  baseText?: string | null;
  /** Scroll to and briefly highlight a line of this file. Ignored when `path` differs. */
  reveal?: RevealRequest | null;
  /**
   * Optional: the lines (1-based) with a "stop here" dot, and what to call on a click beside a line
   * (or F9) and when an edit moved the dots with their lines. Without them the editor has no dots.
   */
  stops?: { lines: number[]; onToggle: (line: number) => void; onMoved: (lines: number[]) => void } | null;
  /** Optional: the line (1-based) a paused program is about to run, or null. Kept in view. */
  pausedLine?: number | null;
  /** Optional: words shown after a line's code, such as "count = 1" after the line that just ran. Not part of the file. */
  lineNote?: { line: number; text: string } | null;
  /** Font size, tab size and word wrap (editorSettings.ts); the defaults when missing. */
  settings?: EditorSettings;
  /** Optional: the person clicked or tabbed into this editor; gets the cursor's line and column. */
  onFocus?: (line: number, column: number) => void;
  /** Optional: false keeps the keyboard where it is when the editor appears (default true). */
  focusOnMount?: boolean;
}

/** Wait this long after typing stops before recomputing gutter marks (ms). */
const GUTTER_DELAY_MS = 150;
/** How long a revealed line stays highlighted (ms); matches the fade in editor.css. */
const FLASH_MS = 2400;

/** Line height as a multiple of the font size. The mockup used 2, which showed a third fewer lines of code. */
const LINE_HEIGHT = 1.6;

/** Monaco options that make the editor look like the mockup. Kept together so they are easy to compare. */
const OPTIONS: monaco.editor.IStandaloneEditorConstructionOptions = {
  fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
  fontSize: 14,
  lineHeight: 22, // See LINE_HEIGHT.
  // Line numbers: 5 digits of JetBrains Mono at 14 px is about the mockup's 40 px column, and
  // 22 px of decoration space after it brings the code to 64 px, where the mockup starts it.
  lineNumbersMinChars: 5,
  lineDecorationsWidth: 22,
  glyphMargin: false,
  folding: false, // The mockup has no fold arrows; fewer controls for learners.
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  automaticLayout: true, // Resize when panels open and close around the editor.
  tabSize: 4, // The Python standard (PEP 8).
  insertSpaces: true,
  renderLineHighlight: "all", // Number and line together, like `pre.src div.cur`.
  occurrencesHighlight: "off", // No boxes around every copy of the word: calmer.
  selectionHighlight: false,
  padding: { top: 0, bottom: 48 },
  inlineSuggest: { enabled: true }, // Shows ghost text from the ghost_text module.
  quickSuggestions: false, // Monaco's own word popup would compete with ghost text.
  overviewRulerLanes: 0,
  overviewRulerBorder: false,
  hideCursorInOverviewRuler: true,
  cursorWidth: 2, // The mockup's caret is 2 px.
  scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
};

/**
 * The mockup's options with the person's settings on top. Lines grow with the font size
 * (LINE_HEIGHT), so a bigger font keeps the same look. `@monaco-editor/react` passes
 * changed options to the live editor, so a new setting shows at once.
 */
function optionsFor(settings: EditorSettings): monaco.editor.IStandaloneEditorConstructionOptions {
  return {
    ...OPTIONS,
    fontSize: settings.fontSize,
    lineHeight: Math.round(settings.fontSize * LINE_HEIGHT),
    tabSize: settings.tabSize,
    wordWrap: settings.wordWrap ? "on" : "off",
  };
}

/** With dots, a click on a line number sets one, so it must not also select the line. */
const WITH_DOTS: monaco.editor.IStandaloneEditorConstructionOptions = { selectOnLineNumbers: false, extraEditorClassName: "ed-dots" };
const WITHOUT_DOTS: monaco.editor.IStandaloneEditorConstructionOptions = { selectOnLineNumbers: true, extraEditorClassName: "" };

/** Shows one file in Monaco. */
export function CodeEditor({ path, text, onChange, onSave, onCursorChange, theme, baseText, reveal, stops = null, pausedLine = null, lineNote = null, settings = DEFAULT_EDITOR_SETTINGS, onFocus, focusOnMount = true }: CodeEditorProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  // Monaco mounts a moment after the first render; effects below wait for it through this flag.
  const [mounted, setMounted] = useState(false);
  // Monaco registers the ⌘S shortcut and cursor listener once, when it mounts. Refs let them
  // always call the newest callbacks, instead of the versions from the first render.
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursorChange);
  const onFocusRef = useRef(onFocus);
  useEffect(() => {
    onSaveRef.current = onSave;
    onCursorRef.current = onCursorChange;
    onFocusRef.current = onFocus;
  }, [onSave, onCursorChange, onFocus]);

  useGutterMarks(editorRef, mounted, path, text, baseText ?? null);
  useReportCursorOnSwitch(editorRef, mounted, path, onCursorRef);
  useReveal(editorRef, mounted, path, reveal ?? null);
  useStopDots(editorRef, mounted, path, stops);
  usePausedLine(editorRef, mounted, path, pausedLine);
  useLineNote(editorRef, mounted, path, lineNote);

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;
    // Read the text from Monaco itself, not from React state: if ⌘S comes right after a
    // keystroke, React may not have re-rendered yet and its copy would miss that keystroke.
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => onSaveRef.current(editor.getValue()));
    editor.onDidChangeCursorPosition((event) => onCursorRef.current?.(event.position.lineNumber, event.position.column));
    editor.onDidFocusEditorText(() => {
      const position = editor.getPosition();
      onFocusRef.current?.(position?.lineNumber ?? 1, position?.column ?? 1);
    });
    if (focusOnMount) editor.focus();
    setMounted(true);
  };

  return (
    <Editor
      path={path}
      value={text}
      language={languageFor(path)}
      theme={EDITOR_THEMES[theme]}
      onChange={(value) => onChange(value ?? "")}
      onMount={handleMount}
      options={{ ...optionsFor(settings), ...(stops ? WITH_DOTS : WITHOUT_DOTS) }}
      // Two editor groups can show one file (one Monaco model). Without this, closing one
      // group would dispose the model the other still shows. Closed files' models are
      // disposed by the Code screen instead (useOpenFiles.ts, useDisposeClosedModels).
      keepCurrentModel
    />
  );
}

/** The Monaco editor instance, once it has mounted. */
type EditorRef = RefObject<monaco.editor.IStandaloneCodeEditor | null>;

/** Draws the green (added) and amber (modified) gutter bars, recomputed shortly after typing stops. */
function useGutterMarks(editorRef: EditorRef, mounted: boolean, path: string, text: string, baseText: string | null) {
  const collectionRef = useRef<monaco.editor.IEditorDecorationsCollection | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      const editor = editorRef.current;
      if (!editor) return;
      collectionRef.current ??= editor.createDecorationsCollection();
      if (baseText === null) return collectionRef.current.clear();
      const changes = lineChanges(baseText, text);
      const mark = (line: number, className: string): monaco.editor.IModelDeltaDecoration => ({
        range: new monaco.Range(line, 1, line, 1),
        options: { isWholeLine: true, linesDecorationsClassName: className },
      });
      collectionRef.current.set([
        ...changes.added.map((line) => mark(line, "ed-gadd")),
        ...changes.modified.map((line) => mark(line, "ed-gmod")),
      ]);
    }, GUTTER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [editorRef, mounted, path, text, baseText]);
}

/**
 * Reports the cursor once the editor shows another file. Monaco does not always send a cursor
 * event when it swaps files, and the tab row and the Back history need to know where the
 * cursor is in the file now in front.
 */
function useReportCursorOnSwitch(editorRef: EditorRef, mounted: boolean, path: string, onCursorRef: RefObject<CodeEditorProps["onCursorChange"]>) {
  useEffect(() => {
    const position = editorRef.current?.getPosition();
    if (position) onCursorRef.current?.(position.lineNumber, position.column);
  }, [editorRef, mounted, path, onCursorRef]);
}

/**
 * Draws the "stop here" dots, reports clicks beside a line and F9, and lets the dots travel with
 * their lines while the person edits (Monaco moves the marks; we read back where they went).
 */
function useStopDots(editorRef: EditorRef, mounted: boolean, path: string, stops: CodeEditorProps["stops"]) {
  const latest = useRef(stops);
  latest.current = stops;
  const enabled = Boolean(stops);
  const lines = stops?.lines.join() ?? "";

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !enabled) return;
    const { GUTTER_LINE_NUMBERS, GUTTER_LINE_DECORATIONS } = monaco.editor.MouseTargetType;
    const listeners = [
      editor.onMouseDown(({ target, event }) => {
        const beside = target.type === GUTTER_LINE_NUMBERS || target.type === GUTTER_LINE_DECORATIONS;
        if (beside && event.leftButton && target.position) latest.current?.onToggle(target.position.lineNumber);
      }),
      editor.addAction({
        id: "huginn.toggle-stop",
        label: "Stop here (set or remove the dot)",
        keybindings: [monaco.KeyCode.F9],
        run: () => latest.current?.onToggle(editor.getPosition()?.lineNumber ?? 1),
      }),
    ];
    return () => listeners.forEach((listener) => listener.dispose());
  }, [editorRef, mounted, enabled]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !lines) return;
    const marks = editor.createDecorationsCollection(
      lines.split(",").map((line) => ({ range: new monaco.Range(Number(line), 1, Number(line), 1), options: { isWholeLine: true, lineNumberClassName: "ed-stop" } })),
    );
    const editing = editor.onDidChangeModelContent(() => {
      const now = [...new Set(marks.getRanges().map((range) => range.startLineNumber))];
      if (now.join() !== lines) latest.current?.onMoved(now);
    });
    return () => {
      editing.dispose();
      marks.clear();
    };
  }, [editorRef, mounted, path, lines]);
}

/** Marks the line a paused program is about to run, and scrolls to it only when it is out of view. */
function usePausedLine(editorRef: EditorRef, mounted: boolean, path: string, line: number | null) {
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || line === null || line > (editor.getModel()?.getLineCount() ?? 0)) return;
    const marks = editor.createDecorationsCollection([
      { range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: "ed-paused", lineNumberClassName: "ed-paused-number" } },
    ]);
    editor.revealLineInCenterIfOutsideViewport(line);
    return () => marks.clear();
  }, [editorRef, mounted, path, line]);
}

/** Shows a note after a line's code. Drawn by Monaco beside the text, so the file never holds it. */
function useLineNote(editorRef: EditorRef, mounted: boolean, path: string, note: { line: number; text: string } | null) {
  const { line, text } = note ?? { line: 0, text: "" };
  useEffect(() => {
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (!editor || !model || !text || line > model.getLineCount()) return;
    const end = model.getLineMaxColumn(line);
    const marks = editor.createDecorationsCollection([
      { range: new monaco.Range(line, end, line, end), options: { showIfCollapsed: true, after: { content: ` ${text} `, inlineClassName: "ed-note" } } },
    ]);
    return () => marks.clear();
  }, [editorRef, mounted, path, line, text]);
}

/** Scrolls to a requested line, puts the cursor there and highlights it for a moment. */
function useReveal(editorRef: EditorRef, mounted: boolean, path: string, reveal: RevealRequest | null) {
  const doneRef = useRef<number | null>(null);
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !reveal || reveal.path !== path || doneRef.current === reveal.id) return;
    doneRef.current = reveal.id;
    const line = Math.min(Math.max(reveal.line, 1), editor.getModel()?.getLineCount() ?? 1);
    editor.revealLineInCenter(line, monaco.editor.ScrollType.Smooth);
    editor.setPosition({ lineNumber: line, column: Math.max(reveal.column ?? 1, 1) });
    editor.focus();
    if (reveal.flash === false) return;
    const flash = editor.createDecorationsCollection([
      { range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: "ed-flash" } },
    ]);
    setTimeout(() => flash.clear(), FLASH_MS);
  }, [editorRef, mounted, path, reveal]);
}
