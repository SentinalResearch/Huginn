/**
 * `files` module: finding and replacing text inside one file's text, for Find in files (⌘⇧F).
 *
 * Pure functions with no Tauri or React imports, tested in findText.test.ts. The search across
 * the whole project (searchProject.ts) and the replace (the Code screen) both call these, so a
 * replace changes exactly the matches the person saw listed.
 *
 * Matching uses JavaScript's own regular expressions. A plain search escapes the typed text,
 * so `a.b` finds "a.b" and not "axb"; "Whole word" wraps it in `\b`; "Regex" uses it as typed.
 */

/** How the typed text is matched. */
export interface FindOptions {
  /** True: "Habit" does not find "habit". */
  caseSensitive: boolean;
  /** True: "add" does not find "add_habit". */
  wholeWord: boolean;
  /** True: the typed text is a regular expression (`def \w+`). */
  regex: boolean;
}

/** Plain, case-insensitive matching: what a new search starts with. */
export const DEFAULT_FIND_OPTIONS: FindOptions = { caseSensitive: false, wholeWord: false, regex: false };

/** One match inside a file. */
export interface TextMatch {
  /** 1-based line number. */
  line: number;
  /** 1-based column of the first matched character. */
  column: number;
  /** Number of characters matched on that line. */
  length: number;
  /** The whole line, for showing the match in its context. */
  lineText: string;
}

/** A compiled search, or why the typed text cannot be one (a broken regex). */
export type FindPattern = { ok: true; pattern: RegExp } | { ok: false; reason: string };

/** Characters that mean something in a regular expression and must be escaped for a plain search. */
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/**
 * Turns the typed text and options into a global, line-by-line regular expression.
 * Errors: returns `{ ok: false }` for empty text or a regex that does not compile.
 */
export function buildPattern(query: string, options: FindOptions): FindPattern {
  if (query === "") return { ok: false, reason: "Type something to find." };
  let source = options.regex ? query : query.replace(REGEX_SPECIAL, "\\$&");
  if (options.wholeWord) source = `\\b(?:${source})\\b`;
  // "g" finds every match; "m" lets ^ and $ mean the start and end of each line.
  const flags = options.caseSensitive ? "gm" : "gim";
  try {
    return { ok: true, pattern: new RegExp(source, flags) };
  } catch (error) {
    return { ok: false, reason: `Not a valid regex: ${(error as Error).message}` };
  }
}

/**
 * Every match of `pattern` in `text`, line by line, up to `limit` matches.
 * Matches never span lines, which keeps the results list one line per row.
 * An empty match (a regex like `x*`) is skipped, since there is nothing to show or replace.
 */
export function findMatches(text: string, pattern: RegExp, limit = Infinity): TextMatch[] {
  const matches: TextMatch[] = [];
  const lines = text.split("\n");
  for (let index = 0; index < lines.length && matches.length < limit; index++) {
    const lineText = lines[index];
    for (const found of lineText.matchAll(pattern)) {
      if (found[0].length === 0) continue;
      matches.push({ line: index + 1, column: (found.index ?? 0) + 1, length: found[0].length, lineText });
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

/**
 * `text` with every match of `pattern` replaced by `replacement`, line by line (the same
 * matches `findMatches` lists). In regex mode `$1` in the replacement means the first group
 * and `$&` the whole match; in a plain search the replacement is taken literally.
 * Returns the new text and how many matches were replaced.
 */
export function replaceMatches(text: string, pattern: RegExp, replacement: string, options: FindOptions): { text: string; count: number } {
  let count = 0;
  const lines = text.split("\n").map((line) =>
    line.replace(pattern, (whole: string, ...rest: unknown[]) => {
      if (whole.length === 0) return whole;
      count++;
      if (!options.regex) return replacement;
      // `rest` holds the groups, then the offset (a number): keep only the groups.
      const groups = rest.slice(0, rest.findIndex((item) => typeof item === "number"));
      return expandGroups(replacement, whole, groups as (string | undefined)[]);
    }),
  );
  return { text: lines.join("\n"), count };
}

/** Fills `$&` (the match), `$1`…`$99` (groups) and `$$` (a dollar sign) into a replacement. */
function expandGroups(replacement: string, whole: string, groups: (string | undefined)[]): string {
  return replacement.replace(/\$(\$|&|\d{1,2})/g, (token, name: string) => {
    if (name === "$") return "$";
    if (name === "&") return whole;
    const group = Number(name);
    return group >= 1 && group <= groups.length ? (groups[group - 1] ?? "") : token;
  });
}
