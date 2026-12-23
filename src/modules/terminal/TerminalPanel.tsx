/**
 * `terminal` module: the live shell inside the Terminal panel's Terminal tab.
 *
 * Draws a real shell with xterm.js. When it appears it starts a shell in the project folder;
 * when it goes away (or the folder changes) it stops that shell. The parent sends commands
 * (Run file, Stop) through `command`, and clears the screen through `clearSignal`. It can also
 * hand its parent a reader of what is on screen (`onReader`), for the Mentor (run_records).
 * Used by TerminalSheet.tsx. All xterm.js code is in this file.
 */
import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { joinWrappedRows } from "../run_records";
import { closeTerminal, onTerminalOutput, openTerminal, resizeTerminal, writeToTerminal } from "./api";

/** A command to type into the shell. A new `id` means "run it", even if the text is the same. */
export interface TerminalCommand {
  id: number;
  text: string;
  /** Send `text` exactly, without pressing Return. Used for Stop, which sends Ctrl+C ("\x03"). */
  raw?: boolean;
}

/** The key Ctrl+C sends to a terminal: it asks the running program to stop. */
export const STOP_KEY = "\x03";

/** What the panel needs from its parent. */
export interface TerminalPanelProps {
  /** Folder the shell starts in, normally the open project. */
  cwd: string;
  /**
   * A command typed into each new shell as soon as it starts, such as activating the project's
   * Python environment. It shows in the terminal like any typed command, so the person sees
   * (and learns) what it does. Null or missing: nothing is typed.
   */
  startCommand?: string | null;
  theme: "light" | "dark";
  /** The latest command to run, or null. */
  command: TerminalCommand | null;
  /** Optional: any new value clears the screen (the panel's Clear button). */
  clearSignal?: number;
  /**
   * Optional: called with a function that returns the terminal's newest lines as plain text
   * (oldest first, wrapped rows joined), once the terminal exists, and with null when it goes.
   */
  onReader?: (read: (() => string[]) | null) => void;
}

/** How many screen rows the reader looks back over: more than run_records keeps, so wrapped rows still fit. */
const READ_BACK_ROWS = 120;

/** The newest rows of a terminal as plain text, with wrapped rows joined. */
function readNewestLines(terminal: Terminal): string[] {
  const buffer = terminal.buffer.active;
  const rows: { text: string; wrapped: boolean }[] = [];
  for (let i = Math.max(0, buffer.length - READ_BACK_ROWS); i < buffer.length; i++) {
    const row = buffer.getLine(i);
    if (row) rows.push({ text: row.translateToString(true), wrapped: row.isWrapped });
  }
  return joinWrappedRows(rows);
}

/**
 * The opencode look's colours (src/styles/opencode/) as xterm.js colours. xterm.js draws on a
 * canvas and cannot read CSS variables, so the values are copied here: keep them in step with
 * 02-tokens.css. Background is --surface (the panel), text and cursor --ink, and the ANSI colours
 * come from opencode's ramps (800 in light, 400 or 500 in dark), so `pytest` output uses the app's
 * own red and green. "white" maps to --sub in light mode, or it would vanish on the white panel.
 */
const THEMES = {
  light: {
    background: "#ffffff", foreground: "#161616", cursor: "#161616", cursorAccent: "#ffffff",
    selectionBackground: "rgba(118,152,253,.28)",
    black: "#161616", red: "#b82d35", green: "#198b43", yellow: "#ac8833", blue: "#3250df",
    magenta: "#c83d8b", cyan: "#007d9b", white: "#5c5c5c",
    brightBlack: "#808080", brightRed: "#d92e3c", brightGreen: "#2eaf5a", brightYellow: "#cb9f34",
    brightBlue: "#3b5cf6", brightMagenta: "#e4429e", brightCyan: "#0096b8", brightWhite: "#161616",
    scrollbarSliderBackground: "#dbdbdb", scrollbarSliderHoverBackground: "#aeaeae", scrollbarSliderActiveBackground: "#aeaeae",
  },
  dark: {
    background: "#161616", foreground: "#fafafa", cursor: "#fafafa", cursorAccent: "#161616",
    selectionBackground: "rgba(118,152,253,.28)",
    black: "#3a3a3a", red: "#f17471", green: "#6bd586", yellow: "#f2cf76", blue: "#7698fd",
    magenta: "#f799c6", cyan: "#65d9eb", white: "#fafafa",
    brightBlack: "#808080", brightRed: "#f29b96", brightGreen: "#96e3a6", brightYellow: "#f3da9b",
    brightBlue: "#a2bcff", brightMagenta: "#fabcd8", brightCyan: "#a3e4ef", brightWhite: "#ffffff",
    scrollbarSliderBackground: "#3a3a3a", scrollbarSliderHoverBackground: "#5c5c5c", scrollbarSliderActiveBackground: "#5c5c5c",
  },
};

/** The design's code font (--mono), JetBrains Mono, bundled from npm in main.tsx. */
const FONT_FAMILY = "'JetBrains Mono', ui-monospace, Menlo, monospace";

/** The mockup's terminal text: 12.5 px on a 20 px line (`.term pre`). */
const FONT_SIZE = 12.5;

/**
 * xterm.js sets line height as a multiple of the font's own height. JetBrains Mono at 12.5 px
 * is about 16.5 px tall, so 1.2 gives the mockup's 20 px lines.
 */
const LINE_HEIGHT = 1.2;

/** The mockup's caret (`.caret`): a 2 px bar, not xterm.js's default full block. */
const CURSOR_WIDTH = 2;

/**
 * How long the shell's output must stay quiet, in ms, before its first prompt counts as drawn.
 * The start command waits for that: typed earlier, the terminal echoes it once as raw input
 * and zsh draws it again after the prompt, so "conda activate ai_env" showed up twice.
 * 250 ms covers zsh and conda start-up hooks that print in several bursts.
 */
const PROMPT_SETTLE_MS = 250;

/** If the shell prints nothing at all for this long (ms), type the start command anyway. */
const PROMPT_GIVE_UP_MS = 3000;

/** Below this height (in pixels) the panel is collapsed, and we must not shrink the shell to 0 rows. */
const MIN_FIT_HEIGHT = 30;

/** Below this width (in pixels) a shell squeezed beside others is not re-fitted, for the same reason. */
const MIN_FIT_WIDTH = 60;

/** True when the shell's box is too small to fit rows and columns into (collapsed or squeezed). */
function tooSmallToFit(container: HTMLElement): boolean {
  return container.clientHeight < MIN_FIT_HEIGHT || container.clientWidth < MIN_FIT_WIDTH;
}

/** One terminal with a live shell. */
export function TerminalPanel({ cwd, startCommand, theme, command, clearSignal, onReader }: TerminalPanelProps) {
  const onReaderRef = useRef(onReader);
  onReaderRef.current = onReader;
  const containerRef = useRef<HTMLDivElement>(null);
  // The newest start command, and the one already typed into the current shell (if any).
  const startCommandRef = useRef<string | null>(startCommand ?? null);
  const typedCommandRef = useRef<string | null>(null);

  /** Types the start command into the running shell, unless it was typed there already. */
  function typeStartCommand() {
    if (!promptReadyRef.current) return; // Called again once the first prompt is drawn.
    const id = shellIdRef.current;
    const wanted = startCommandRef.current;
    if (id === null || !wanted || typedCommandRef.current === wanted) return;
    typedCommandRef.current = wanted;
    // The shell keeps typed text until its prompt is ready, so this can go straight away.
    writeToTerminal(id, `${wanted}\r`);
  }
  const terminalRef = useRef<Terminal | null>(null);
  // The shell's id once it has started. Until then, typing and resizing have nowhere to go.
  const shellIdRef = useRef<number | null>(null);
  // True once the shell's first prompt is drawn (its output went quiet); see PROMPT_SETTLE_MS.
  const promptReadyRef = useRef(false);

  // Start a shell for `cwd`, and stop it when the folder changes or the panel goes away.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const terminal = new Terminal({
      fontFamily: FONT_FAMILY,
      fontSize: FONT_SIZE,
      lineHeight: LINE_HEIGHT,
      cursorBlink: true,
      cursorStyle: "bar",
      cursorWidth: CURSOR_WIDTH,
      theme: THEMES[theme],
    });
    // FitAddon works out how many columns and rows fit in the panel.
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(container);
    fit.fit();
    terminalRef.current = terminal;
    onReaderRef.current?.(() => readNewestLines(terminal));
    // xterm.js measures the font once. If JetBrains Mono was still loading, measure again
    // when it is ready, or the letters would sit on the wrong grid.
    document.fonts?.load(`${FONT_SIZE}px 'JetBrains Mono'`).then(() => {
      if (terminalRef.current !== terminal) return;
      terminal.options.fontFamily = FONT_FAMILY;
      if (tooSmallToFit(container)) return;
      fit.fit();
      if (shellIdRef.current !== null) resizeTerminal(shellIdRef.current, terminal.cols, terminal.rows);
    });

    // Set when this effect is cleaned up, possibly before the shell even finished starting.
    let disposed = false;
    let stopListening: (() => void) | null = null;
    // The timer that marks the first prompt as drawn; restarted by each chunk until then.
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    const promptDrawn = () => {
      promptReadyRef.current = true;
      typeStartCommand();
    };
    const waitForQuiet = (ms: number) => {
      if (promptReadyRef.current) return;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(promptDrawn, ms);
    };

    openTerminal(cwd, terminal.cols, terminal.rows)
      .then(async (id) => {
        if (disposed) {
          // The panel closed while the shell was starting: stop the shell right away.
          await closeTerminal(id);
          return;
        }
        shellIdRef.current = id;
        waitForQuiet(PROMPT_GIVE_UP_MS); // In case the shell prints nothing at all.
        stopListening = await onTerminalOutput(
          id,
          (data) => {
            terminal.write(data);
            waitForQuiet(PROMPT_SETTLE_MS);
          },
          () => terminal.write("\r\n[The shell has exited]\r\n"),
        );
      })
      .catch((error) => terminal.write(`Could not start a shell: ${error}\r\n`));

    // Keys the person types go to the shell. The shell echoes them back, which is what we see.
    const typing = terminal.onData((data) => {
      if (shellIdRef.current !== null) writeToTerminal(shellIdRef.current, data);
    });

    // Re-fit when the panel changes size, then tell the shell the new size.
    const resizeObserver = new ResizeObserver(() => {
      if (tooSmallToFit(container)) return;
      fit.fit();
      if (shellIdRef.current !== null) resizeTerminal(shellIdRef.current, terminal.cols, terminal.rows);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      clearTimeout(settleTimer);
      promptReadyRef.current = false;
      resizeObserver.disconnect();
      typing.dispose();
      stopListening?.();
      if (shellIdRef.current !== null) closeTerminal(shellIdRef.current);
      shellIdRef.current = null;
      typedCommandRef.current = null; // The next shell needs it typed again.
      onReaderRef.current?.(null);
      terminal.dispose();
      terminalRef.current = null;
    };
    // `theme` is left out on purpose: the next effect recolors the terminal without restarting the shell.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cwd]);

  // The project's environment is often read after the shell has started (the panel is mounted
  // with the Code screen), so type the command when it arrives, once per shell and command.
  useEffect(() => {
    startCommandRef.current = startCommand ?? null;
    typeStartCommand();
  }, [startCommand]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow light and dark mode without restarting the shell.
  useEffect(() => {
    if (terminalRef.current) terminalRef.current.options.theme = THEMES[theme];
  }, [theme]);

  // Clear the screen and scrollback when the Clear button is pressed (not on first show).
  useEffect(() => {
    if (clearSignal) terminalRef.current?.clear();
  }, [clearSignal]);

  // Type the latest command and press Return. "\r" is what the Return key sends to a shell.
  useEffect(() => {
    if (command && shellIdRef.current !== null) {
      writeToTerminal(shellIdRef.current, command.raw ? command.text : command.text + "\r");
      terminalRef.current?.focus();
    }
  }, [command]);

  return <div className="terminal-view" ref={containerRef} />;
}
