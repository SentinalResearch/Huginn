/**
 * `terminal` module: the terminal panel at the bottom of the window.
 *
 * Draws a real shell with xterm.js. When the panel appears it starts a shell in the project
 * folder; when it goes away (or the folder changes) it stops that shell. All xterm.js code in
 * the module is in this file.
 */
import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { closeTerminal, onTerminalOutput, openTerminal, resizeTerminal, writeToTerminal } from "./api";

/** What the panel needs from its parent. */
export interface TerminalPanelProps {
  /** Folder the shell starts in, normally the open project. */
  cwd: string;
  theme: "light" | "dark";
}

/** Colors for xterm.js, matching the app's light and dark styles in App.css. */
const THEMES = {
  light: { background: "#fbfbfa", foreground: "#2b2b2b", cursor: "#2b2b2b", selectionBackground: "#c9d7ef" },
  dark: { background: "#1e1f22", foreground: "#d8d8d8", cursor: "#d8d8d8", selectionBackground: "#3a4a66" },
};

/** One terminal with a live shell. */
export function TerminalPanel({ cwd, theme }: TerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const terminal = new Terminal({ fontSize: 13, cursorBlink: true, theme: THEMES[theme] });
    // FitAddon works out how many columns and rows fit in the panel.
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(container);
    fit.fit();

    // Set once the shell has started. Until then, typing and resizing have nowhere to go.
    let shellId: number | null = null;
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
        shellId = id;
        stopListening = await onTerminalOutput(
          id,
          (data) => terminal.write(data),
          () => terminal.write("\r\n[The shell has exited]\r\n"),
        );
      })
      .catch((error) => terminal.write(`Could not start a shell: ${error}\r\n`));

    // Keys the person types go to the shell. The shell echoes them back, which is what we see.
    const typing = terminal.onData((data) => {
      if (shellId !== null) writeToTerminal(shellId, data);
    });

    // Re-fit when the panel changes size, then tell the shell the new size.
    const resizeObserver = new ResizeObserver(() => {
      fit.fit();
      if (shellId !== null) resizeTerminal(shellId, terminal.cols, terminal.rows);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      typing.dispose();
      stopListening?.();
      if (shellId !== null) closeTerminal(shellId);
      terminal.dispose();
    };
    // A new folder means a new shell there. The theme is read once; changing it restarts the shell,
    // which is acceptable because the system theme rarely changes mid-session.
  }, [cwd, theme]);

  return <div className="terminal-panel" ref={containerRef} />;
}
