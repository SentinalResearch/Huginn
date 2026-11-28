/**
 * Code screen: the shell command the Run button (⌘R) types into the terminal for a file.
 *
 * Pure function, tested in runCommand.test.ts. The quoting function is passed in (the Code
 * screen passes the terminal module's `shellQuote`), so this file stays free of imports and
 * the rule "never let a file name break the command" lives in one place.
 */

/**
 * The command that runs `path` with `interpreter`, or null when we don't know how to run the
 * file (only Python files run for now).
 *
 * The terminal starts in `root`, so a file inside the project is named relative to it, which
 * reads better in the terminal ("python habits.py"). A bare "python3" is left unquoted so the
 * shell finds it on PATH as usual.
 */
export function runFileCommand(path: string, root: string, interpreter: string, quote: (text: string) => string): string | null {
  if (!path.endsWith(".py")) return null;
  const prefix = root.endsWith("/") ? root : root + "/";
  const file = path.startsWith(prefix) ? path.slice(prefix.length) : path;
  const program = interpreter.includes("/") ? quote(interpreter) : interpreter;
  return `${program} ${quote(file)}`;
}
