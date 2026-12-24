/**
 * `terminal` module: draws tags, colours and links on top of what the shell printed.
 *
 * - A tag at the end of each command's line: "running", then "✓ 0.4s" or "✕ KeyError · 0.2s"
 *   (commandTag.ts says the words), and a thin rule above the next prompt.
 * - Colours and small labels for error names, warnings, results and log levels (outputMarks.ts).
 * - Links from places in the project's code to the editor.
 *
 * All with xterm.js decorations and links, which lie over the text: what the program printed is
 * never changed, so copying and the Mentor's reading stay exact. Used by TerminalPanel.tsx.
 */
import type { IDecoration, IDisposable, ILink, IMarker, Terminal } from "@xterm/xterm";
import { CommandTag, RUNNING_TAG, SHELL_MARK, finishedTag, parseShellMark } from "./commandTag";
import { OutputMark, errorNameIn, outputMarks, testResultIn } from "./outputMarks";
import { ScreenLine, cellRuns, lineAt } from "./screenLines";
import { MARK_COLOURS, TerminalTheme } from "./terminalColours";

/** What the marks need to know. */
export interface ScreenMarksOptions {
  theme: TerminalTheme;
  /** The project's folder, to tell the person's files from a library's. */
  root: string;
  /** Opens `file` (relative to the project) at `line`, after a click on a place. */
  onOpen: (file: string, line: number) => void;
}

/** What `addScreenMarks` returns. */
export interface ScreenMarks {
  /** Redraws the colours for light or dark mode. */
  setTheme: (theme: TerminalTheme) => void;
  dispose: () => void;
}

/** Rows looked at in one go: a program that prints more than this at once scrolls it away anyway. */
const MAX_ROWS = 1000;
/** A command shorter than this never shows "running", so quick ones don't flicker. */
const RUNNING_AFTER_MS = 400;

/** The command that is running: its line, when it started, and its "running" tag. */
interface RunningCommand {
  line: IMarker | undefined;
  startedAt: number;
  timer: ReturnType<typeof setTimeout>;
  tag?: IDecoration;
}

/**
 * Starts drawing marks on `terminal`. Side effects: adds decorations and a link provider, and
 * listens to the shell's marks, until `dispose`.
 */
export function addScreenMarks(terminal: Terminal, options: ScreenMarksOptions): ScreenMarks {
  let theme = options.theme;
  // Colours over the output, redrawn when the width or the theme changes.
  let colours: IDecoration[] = [];
  // The first row not looked at yet. A marker, because rows move when old ones scroll away.
  let next: IMarker | undefined;
  let running: RunningCommand | null = null;

  /** The buffer row the cursor is on. */
  const cursorRow = () => terminal.buffer.active.baseY + terminal.buffer.active.cursorY;
  /** A marker that stays with buffer row `row`. */
  const markRow = (row: number) => terminal.registerMarker(row - cursorRow());
  /** True while a full-screen program (vim, less) has the screen: nothing is drawn over those. */
  const fullScreen = () => terminal.buffer.active.type === "alternate";

  /** Colours every finished line from `from` down to the cursor's own, which may still change. */
  function colourFrom(from: number) {
    const buffer = terminal.buffer.active;
    let row = Math.max(0, from, cursorRow() - MAX_ROWS);
    while (row < cursorRow()) {
      const line = lineAt(buffer, row);
      if (line.lastRow >= cursorRow()) break;
      for (const mark of outputMarks(line.text, options.root)) colourPart(line, mark);
      row = line.lastRow + 1;
    }
    next?.dispose();
    next = markRow(row);
  }

  /** Draws one part of a line. Plain colours give way to a program's own; tags are always drawn. */
  function colourPart(line: ScreenLine, mark: OutputMark) {
    if (!mark.kind.endsWith("-tag") && hasOwnColour(line, mark)) return;
    const { text, back } = MARK_COLOURS[theme][mark.kind];
    for (const run of cellRuns(line, mark.start, mark.end)) {
      const marker = markRow(run.row);
      if (!marker) continue;
      const drawn = terminal.registerDecoration({ marker, x: run.column, width: run.width, foregroundColor: text, backgroundColor: back });
      if (drawn) colours.push(drawn);
    }
  }

  /** True when the program coloured the start of this part itself. */
  function hasOwnColour(line: ScreenLine, mark: OutputMark): boolean {
    const { row, column } = line.cells[mark.start];
    return !terminal.buffer.active.getLine(row)?.getCell(column)?.isFgDefault();
  }

  /** Takes the colours off from row `from` on, and draws them again. */
  function redrawFrom(from: number) {
    if (fullScreen()) return;
    const kept = colours.filter((drawn) => !drawn.isDisposed && drawn.marker.line < from);
    const old = new Set(colours);
    kept.forEach((drawn) => old.delete(drawn));
    old.forEach((drawn) => drawn.dispose());
    colours = kept;
    colourFrom(from);
  }

  /** Takes every colour off. */
  function removeColours() {
    colours.forEach((drawn) => drawn.dispose());
    colours = [];
  }

  /** Puts a tag at the right end of the row at `line`, in short form (or not at all) when text is in the way. */
  function drawTag(line: IMarker | undefined, tag: CommandTag): IDecoration | undefined {
    if (!line || line.isDisposed || line.line < 0) return undefined;
    const used = terminal.buffer.active.getLine(line.line)?.translateToString(true).length ?? 0;
    // Two cells around the words, and one between the text and the tag.
    const text = [tag.text, tag.text[0]].find((words) => used + words.length + 3 <= terminal.cols);
    if (!text) return undefined;
    const drawn = terminal.registerDecoration({ marker: line, anchor: "right", width: text.length + 2 });
    drawn?.onRender((element) => {
      if (element.dataset.tag === text) return; // Called on every redraw of the screen.
      element.dataset.tag = text;
      element.classList.add("term-tag", tag.tone);
      const label = document.createElement("span");
      label.textContent = text;
      element.replaceChildren(label);
    });
    return drawn;
  }

  /** A command begins: the row above the cursor holds the end of what was typed. */
  function commandStarts() {
    const line = terminal.registerMarker(-1);
    const command: RunningCommand = { line, startedAt: Date.now(), timer: setTimeout(() => (command.tag = drawTag(line, RUNNING_TAG)), RUNNING_AFTER_MS) };
    running = command;
  }

  /** A command ended: its tag says how, and a rule separates it from the next prompt. */
  function commandEnds(exitCode: number) {
    if (!running) return;
    const { line, startedAt, timer, tag } = running;
    running = null;
    clearTimeout(timer);
    tag?.dispose();
    // "clear" takes the command's own line away: nothing left to tag.
    if (!line || line.isDisposed || line.line < 0) return;
    // Programs such as pip redraw lines while they run, so colours are settled at the end.
    redrawFrom(line.line + 1);
    drawTag(line, finishedTag(exitCode, Date.now() - startedAt, resultSaidSince(line.line + 1)));
    const rule = terminal.registerDecoration({ marker: terminal.registerMarker(0), width: terminal.cols });
    rule?.onRender((element) => element.classList.add("term-rule"));
  }

  /** What the output from `row` on says about the result: the last test count and the last error name. */
  function resultSaidSince(row: number) {
    const said: { tests: string | null; error: string | null } = { tests: null, error: null };
    for (let current = Math.max(row, cursorRow() - MAX_ROWS); current < cursorRow(); current++) {
      const { text } = lineAt(terminal.buffer.active, current);
      said.tests = testResultIn(text) ?? said.tests;
      said.error = errorNameIn(text) ?? said.error;
    }
    return said;
  }

  /** The links on one row (1-based, as xterm.js counts them). */
  function linksOn(row: number): ILink[] {
    const line = lineAt(terminal.buffer.active, row - 1);
    return outputMarks(line.text, options.root).flatMap((mark): ILink[] => {
      const { target } = mark;
      if (!target) return [];
      const runs = cellRuns(line, mark.start, mark.end);
      const last = runs[runs.length - 1];
      return [{
        text: line.text.slice(mark.start, mark.end),
        range: { start: { x: runs[0].column + 1, y: runs[0].row + 1 }, end: { x: last.column + last.width, y: last.row + 1 } },
        activate: () => options.onOpen(target.file, target.line),
      }];
    });
  }

  const listeners: IDisposable[] = [
    terminal.parser.registerOscHandler(SHELL_MARK, (data) => {
      const mark = parseShellMark(data);
      if (mark?.kind === "start") commandStarts();
      if (mark?.kind === "end") commandEnds(mark.exitCode);
      return true;
    }),
    terminal.onWriteParsed(() => {
      if (!fullScreen()) colourFrom(next && !next.isDisposed && next.line >= 0 ? next.line : 0);
    }),
    // xterm.js would paint the colours over vim or less too: take them off until it closes.
    terminal.buffer.onBufferChange(() => (fullScreen() ? removeColours() : redrawFrom(0))),
    terminal.onResize(() => redrawFrom(0)), // Lines wrap at other places now.
    terminal.registerLinkProvider({ provideLinks: (row, callback) => callback(linksOn(row)) }),
  ];

  return {
    setTheme: (newTheme) => {
      if (newTheme === theme) return;
      theme = newTheme;
      redrawFrom(0);
    },
    dispose: () => {
      if (running) clearTimeout(running.timer);
      listeners.forEach((listener) => listener.dispose());
    },
  };
}

