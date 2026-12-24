/**
 * `terminal` module: the terminal's colours, for light and dark mode.
 *
 * xterm.js draws by itself and cannot read CSS variables, so the brand's colours
 * (src/styles/brand/01-tokens.css) are copied here: keep them in step with the tokens. Used by
 * TerminalPanel.tsx (the palette programs print with) and screenMarks.ts (tags and links).
 */
import type { MarkKind } from "./outputMarks";

export type TerminalTheme = "light" | "dark";

/**
 * What programs print with. Background is --bg (the panel), text and cursor --ink, and the ANSI
 * colours map to --err, --ok, --warn and --accent-fg, so `pytest` output uses the app's own red
 * and green. The "bright" colours are livelier versions, not repeats, so a program that uses both
 * (Python 3.13's tracebacks, Ruff) shows the difference. "white" maps to --sub in light mode, or
 * it would vanish on the light panel.
 */
export const THEMES = {
  light: {
    background: "#f7f6f2", foreground: "#0a0a0a", cursor: "#0a0a0a", cursorAccent: "#f7f6f2",
    selectionBackground: "rgba(42,68,224,.16)",
    black: "#0a0a0a", red: "#c0352b", green: "#2f7d4f", yellow: "#a5600f", blue: "#2a44e0",
    magenta: "#8a4fb0", cyan: "#1f7a8c", white: "#4a4a46",
    brightBlack: "#5e5e5a", brightRed: "#d92d20", brightGreen: "#16803c", brightYellow: "#b54708",
    brightBlue: "#3d5afe", brightMagenta: "#a62bc4", brightCyan: "#0b7285", brightWhite: "#0a0a0a",
    scrollbarSliderBackground: "#d6d5cf", scrollbarSliderHoverBackground: "#b9b8b2", scrollbarSliderActiveBackground: "#b9b8b2",
  },
  dark: {
    background: "#0a0a0a", foreground: "#f2f2f0", cursor: "#f2f2f0", cursorAccent: "#0a0a0a",
    selectionBackground: "rgba(61,90,254,.3)",
    black: "#4a4945", red: "#ff7a6e", green: "#6cc48f", yellow: "#e0a458", blue: "#8c9eff",
    magenta: "#c99ee8", cyan: "#7fc8d6", white: "#f2f2f0",
    brightBlack: "#77766f", brightRed: "#ff9b8f", brightGreen: "#86e3ab", brightYellow: "#ffc36b",
    brightBlue: "#adbaff", brightMagenta: "#e3b8ff", brightCyan: "#9fe6f2", brightWhite: "#ffffff",
    scrollbarSliderBackground: "#3a3a36", scrollbarSliderHoverBackground: "#4a4945", scrollbarSliderActiveBackground: "#4a4945",
  },
};

/** The text colour, and for tags the filled background, of each kind of mark. "#rrggbb" only: xterm.js takes nothing else. */
export const MARK_COLOURS: Record<TerminalTheme, Record<MarkKind, { text: string; back?: string }>> = {
  light: {
    "error-tag": { text: "#a3261d", back: "#f6dcd8" },
    "warning-tag": { text: "#84490a", back: "#f7e6c4" },
    "ok-tag": { text: "#1f6239", back: "#d9ecdd" },
    "info-tag": { text: "#2a44e0", back: "#e0e4f8" },
    error: { text: "#c0352b" },
    place: { text: "#2a44e0" },
    library: { text: "#5e5e5a" },
  },
  dark: {
    "error-tag": { text: "#ffb3aa", back: "#4a1d19" },
    "warning-tag": { text: "#ffd08a", back: "#45300f" },
    "ok-tag": { text: "#9be8b8", back: "#17402a" },
    "info-tag": { text: "#b9c4ff", back: "#20295c" },
    error: { text: "#ff7a6e" },
    place: { text: "#8c9eff" },
    library: { text: "#8d8c84" },
  },
};
