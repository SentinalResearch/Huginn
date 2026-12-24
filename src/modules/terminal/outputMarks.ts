/**
 * `terminal` module: finds the parts of a line of output worth a colour, a tag or a link:
 * error names, warnings, test results, log levels, and places in code ("habits.py", line 12).
 *
 * Many programs print these without colour (Python before 3.13, most scripts), so a learner has
 * to search a wall of grey text for the one line that matters. Pure functions on plain text,
 * tested in outputMarks.test.ts; screenMarks.ts draws the result on the terminal.
 */

/**
 * How a part is drawn. "…-tag": a small filled label. "error": red text. "place": a link into
 * the project's code. "library": code that isn't the person's own, in quiet grey.
 */
export type MarkKind = "error-tag" | "warning-tag" | "ok-tag" | "info-tag" | "error" | "place" | "library";

/** One part of a line: characters `start` up to `end` (not included). */
export interface OutputMark {
  start: number;
  end: number;
  kind: MarkKind;
  /** For "place": the file, relative to the project, and the 1-based line to open. */
  target?: { file: string; line: number };
}

/** Python's own line about a frame: `  File "/path/habits.py", line 12, in save`. */
const PYTHON_FRAME = /^\s*File "([^"]+)", line (\d+)/;
/** "habits.py:16" or "tests/test_habits.py:9:5", as pytest and Ruff print places. */
const FILE_AND_LINE = /(?<![\w/.-])((?:\/|\.\/)?[\w.-]+(?:\/[\w.-]+)*\.pyi?):(\d+)/g;
/** "KeyError: 'walk'" or "json.decoder.JSONDecodeError: …" at the start of a line; pytest puts "E   " before it. */
const ERROR_NAME = /^(?:E\s+)?((?:\w+\.)*\w*(?:Error|Exception|Interrupt|StopIteration|SystemExit))(?=:|\s*$)/;
/** "habits.py:4: DeprecationWarning: …": the name can stand anywhere before a colon. */
const WARNING_NAME = /\b(\w*Warning)(?=:)/;
/** A log level in capitals, at the start or after a time, a name or a bracket. */
const LOG_LEVEL = /(?:^|[\s[:])(DEBUG|INFO|WARNING|WARN|ERROR|CRITICAL|FATAL)(?=[\]:\s]|$)/;
/** pytest's word for one test. */
const TEST_WORD = /(?:^|\s)(PASSED|FAILED|SKIPPED|XFAIL|XPASS)(?=\s|$)/;
/** pytest's last line, "1 failed, 4 passed in 0.03s", and the counts in it. */
const TEST_SUMMARY = /\b(?:passed|failed|errors?|skipped)\b.* in [\d.]+s/;
const TEST_COUNT = /\d+ (passed|failed|errors?|skipped|warnings?)\b/g;
/** The "~~~^^^" line under the code that failed. */
const CARETS = /^\s*[~^]*\^[~^]*\s*$/;
/** "zsh: command not found: pyton" and other complaints from the shell itself. */
const SHELL_COMPLAINT = /^(?:zsh|bash|sh|fish): .+/;

/** The tag for each word pytest, a logger or a summary uses. */
const TAG_FOR: Record<string, MarkKind> = {
  PASSED: "ok-tag", XPASS: "warning-tag", FAILED: "error-tag", SKIPPED: "warning-tag", XFAIL: "warning-tag",
  passed: "ok-tag", failed: "error-tag", error: "error-tag", errors: "error-tag", skipped: "warning-tag", warning: "warning-tag", warnings: "warning-tag",
  DEBUG: "info-tag", INFO: "info-tag", WARNING: "warning-tag", WARN: "warning-tag", ERROR: "error-tag", CRITICAL: "error-tag", FATAL: "error-tag",
};

/**
 * The parts of `line` to mark, in order and never overlapping.
 *
 * @param line One whole line of output, without its line break or colour codes.
 * @param root The project's folder, to tell the person's code from a library's.
 */
export function outputMarks(line: string, root: string): OutputMark[] {
  if (line.startsWith("Traceback (most recent call last)")) return [{ start: 0, end: line.trimEnd().length, kind: "error" }];
  if (CARETS.test(line)) return [markOf(line, line.trim(), 0, "error")];
  if (SHELL_COMPLAINT.test(line)) return [{ start: 0, end: line.trimEnd().length, kind: "error" }];
  const found = [...frameMarks(line, root), ...placeMarks(line, root), ...wordMarks(line)];
  found.sort((a, b) => a.start - b.start);
  return found.filter((mark, i) => i === 0 || mark.start >= found[i - 1].end);
}

/** The error's name when `line` states one ("KeyError"), without its module, else null. */
export function errorNameIn(line: string): string | null {
  return ERROR_NAME.exec(line)?.[1].split(".").pop() ?? null;
}

/** pytest's result when `line` is its summary: "1 failed" when any did, else "4 passed"; null for other lines. */
export function testResultIn(line: string): string | null {
  if (!TEST_SUMMARY.test(line)) return null;
  const counts = [...line.matchAll(TEST_COUNT)].map((match) => match[0]);
  return counts.find((count) => /failed|error/.test(count)) ?? counts.find((count) => count.endsWith("passed")) ?? null;
}

/** The mark for `part`, looked for from `from` on. */
function markOf(line: string, part: string, from: number, kind: MarkKind): OutputMark {
  const start = line.indexOf(part, from);
  return { start, end: start + part.length, kind };
}

/** A Python frame: a link for the project's own file, grey for a library's. */
function frameMarks(line: string, root: string): OutputMark[] {
  const match = PYTHON_FRAME.exec(line);
  if (!match) return [];
  const file = inProject(match[1], root);
  const end = match[0].length;
  if (!file) return [{ start: match[0].indexOf("File"), end, kind: "library" }];
  return [{ start: match[0].indexOf(match[1]), end, kind: "place", target: { file, line: Number(match[2]) } }];
}

/** Links for "habits.py:16"; a place outside the project gets none. */
function placeMarks(line: string, root: string): OutputMark[] {
  return [...line.matchAll(FILE_AND_LINE)].flatMap((match): OutputMark[] => {
    const file = inProject(match[1], root);
    return file ? [{ start: match.index, end: match.index + match[0].length, kind: "place", target: { file, line: Number(match[2]) } }] : [];
  });
}

/** Tags for error names, warnings, test results and log levels. */
function wordMarks(line: string): OutputMark[] {
  if (TEST_SUMMARY.test(line)) return [...line.matchAll(TEST_COUNT)].map((m) => ({ start: m.index, end: m.index + m[0].length, kind: TAG_FOR[m[1]] }));
  const named = ERROR_NAME.exec(line);
  if (named) return [markOf(line, named[1], 0, "error-tag")];
  const warning = WARNING_NAME.exec(line);
  if (warning) return [markOf(line, warning[1], warning.index, "warning-tag")];
  const word = TEST_WORD.exec(line) ?? LOG_LEVEL.exec(line);
  return word ? [markOf(line, word[1], word.index, TAG_FOR[word[1]])] : [];
}

/** Folders inside a project that hold other people's code. */
const LIBRARY_FOLDER = /(^|\/)(site-packages|\.venv|venv|node_modules)\//;

/** `path` relative to the project when it is the person's own file, else null. */
function inProject(path: string, root: string): string | null {
  const relative = path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path.replace(/^\.\//, "");
  // "<stdin>" and "<frozen importlib>" are not files; "../x" and other full paths are outside.
  if (/^[/<]|^\.\.\//.test(relative) || LIBRARY_FOLDER.test(relative)) return null;
  return relative;
}
