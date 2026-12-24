/**
 * `terminal` module: the marks zsh prints around each command, and the words of the tag shown at
 * the end of the command's line ("✓ 0.4s", "✕ KeyError · 0.2s").
 *
 * The marks come from src-tauri/src/shell_integration/zshrc.zsh. Pure, tested in
 * commandTag.test.ts; screenMarks.ts puts the tag on the screen.
 */

/** The number of the escape sequence that carries our marks ("\e]4861;…\a"). Same as in zshrc.zsh. */
export const SHELL_MARK = 4861;

/** What a mark says. */
export type ShellMark = { kind: "start" } | { kind: "end"; exitCode: number };

/** A tag's words and how it looks: green, red, or quiet. */
export interface CommandTag {
  text: string;
  tone: "ok" | "bad" | "quiet";
}

/** The tag while a command runs. */
export const RUNNING_TAG: CommandTag = { text: "running", tone: "quiet" };

/** Exit codes with a meaning of their own: Ctrl+C, and the shell's "no such command". */
const STOPPED = 130;
const NOT_FOUND = 127;
/** Shorter times say nothing useful, so the tag leaves them out. */
const MIN_SHOWN_MS = 100;

/** Reads a mark's text, or null when it isn't one of ours. */
export function parseShellMark(data: string): ShellMark | null {
  if (data === "start") return { kind: "start" };
  const end = /^end;(\d+)$/.exec(data);
  return end ? { kind: "end", exitCode: Number(end[1]) } : null;
}

/**
 * The tag for a finished command.
 *
 * @param exitCode What the program returned; 0 means it worked.
 * @param millis How long it ran.
 * @param said What its output says about the result: pytest's count ("1 failed"), and the last
 *   error's name ("KeyError"). Both say more than "exit 1".
 */
export function finishedTag(exitCode: number, millis: number, said: { tests: string | null; error: string | null }): CommandTag {
  const time = millis >= MIN_SHOWN_MS ? formatDuration(millis) : "";
  const withTime = (text: string, separator: string) => (time ? `${text}${separator}${time}` : text);
  if (exitCode === 0) return { text: said.tests ? withTime(`✓ ${said.tests}`, " · ") : withTime("✓", " "), tone: "ok" };
  if (exitCode === STOPPED) return { text: withTime("stopped", " · "), tone: "quiet" };
  const reason = exitCode === NOT_FOUND ? "not found" : (said.tests ?? said.error ?? `exit ${exitCode}`);
  return { text: withTime(`✕ ${reason}`, " · "), tone: "bad" };
}

/** "0.4s", "12s", "2m 5s". */
export function formatDuration(millis: number): string {
  const seconds = millis / 1000;
  if (seconds < 9.95) return `${seconds.toFixed(1)}s`;
  const whole = Math.round(seconds);
  return whole < 60 ? `${whole}s` : `${Math.floor(whole / 60)}m ${whole % 60}s`;
}
