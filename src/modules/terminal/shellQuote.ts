/**
 * `terminal` module: builds safe shell commands for the Run buttons.
 *
 * Pure functions, tested in shellQuote.test.ts.
 */

/**
 * Wraps `text` in single quotes so the shell treats it as one plain word, even with spaces or
 * symbols in it. A single quote inside is written as '\'' (end quote, escaped quote, reopen).
 */
export function shellQuote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

/**
 * The command the "Run file" button types for `path`, or null if we don't know how to run it.
 * Python files use the project's `.venv` when it exists, so the person's installed packages work.
 */
export function runCommandFor(path: string, hasVenv: boolean): string | null {
  if (!path.endsWith(".py")) return null;
  const python = hasVenv ? ".venv/bin/python" : "python3";
  return `${python} ${shellQuote(path)}`;
}
