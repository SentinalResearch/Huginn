/**
 * `terminal` module: the terminal panel at the bottom of the window.
 *
 * Draws a real shell with xterm.js. When the panel appears it starts a shell in the project
 * folder; when it goes away (or the folder changes) it stops that shell. The Run file button
 * (in App.tsx) sends commands here through `command`. All xterm.js code is in this file.
 */
import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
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
  theme: "light" | "dark";
  /** The latest command to run, or null. */
  command: TerminalCommand | null;
}

/** Colors for xterm.js, matching the dock background (--dock) in App.css. */
const THEMES = {
  light: { background: "#fbfbfc", foreground: "#1d1d1f", cursor: "#2a44e0", selectionBackground: "#d6dcfa" },
  dark: { background: "#232327", foreground: "#ececf0", cursor: "#4f68ff", selectionBackground: "#3a3f66" },
};

/** Below this height (in pixels) the panel is collapsed, and we must not shrink the shell to 0 rows. */
const MIN_FIT_HEIGHT = 30;

/** One terminal with a live shell. */
export function TerminalPanel({ cwd, theme, command }: TerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  // The shell's id once it has started. Until then, typing and resizing have nowhere to go.
  const shellIdRef = useRef<number | null>(null);

  // Start a shell for `cwd`, and stop it when the folder changes or the panel goes away.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const terminal = new Terminal({
      fontFamily: "'SF Mono', ui-monospace, Menlo, 'JetBrains Mono', monospace",
      fontSize: 12.5,
      cursorBlink: true,
      theme: THEMES[theme],
    });
    // FitAddon works out how many columns and rows fit in the panel.
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(container);
    fit.fit();
    terminalRef.current = terminal;

    // Set when this effect is cleaned up, possibly before the shell even finished starting.
    let disposed = false;
    let stopListening: (() => void) | null = null;

    openTerminal(cwd, terminal.cols, terminal.rows)
      .then(async (id) => {
        if (disposed) {
          // The panel closed while the shell was starting: stop the shell right away.
          await closeTerminal(id);
          return;
        }
        shellIdRef.current = id;
        stopListening = await onTerminalOutput(
          id,
          (data) => terminal.write(data),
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
      if (container.clientHeight < MIN_FIT_HEIGHT) return;
      fit.fit();
      if (shellIdRef.current !== null) resizeTerminal(shellIdRef.current, terminal.cols, terminal.rows);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      typing.dispose();
      stopListening?.();
      if (shellIdRef.current !== null) closeTerminal(shellIdRef.current);
      shellIdRef.current = null;
      terminal.dispose();
      terminalRef.current = null;
    };
    // `theme` is left out on purpose: the next effect recolors the terminal without restarting the shell.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cwd]);

  // Follow light and dark mode without restarting the shell.
  useEffect(() => {
    if (terminalRef.current) terminalRef.current.options.theme = THEMES[theme];
  }, [theme]);

  // Type the latest command and press Return. "\r" is what the Return key sends to a shell.
  useEffect(() => {
    if (command && shellIdRef.current !== null) {
      writeToTerminal(shellIdRef.current, command.raw ? command.text : command.text + "\r");
      terminalRef.current?.focus();
    }
  }, [command]);

  return <div className="terminal-view" ref={containerRef} />;
}
