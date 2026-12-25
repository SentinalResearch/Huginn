/**
 * `debugger` module: the dots beside lines, "stop here". Which lines of which files have one, as
 * plain data. Pure; tested in stops.test.ts. useStops.ts keeps them per project.
 */

/** The lines (1-based, sorted) with a dot, by the file's absolute path. Files without one are left out. */
export type Stops = Record<string, number[]>;

/** The same dots, with `lines` as the ones of `path`. */
export function withLines(stops: Stops, path: string, lines: number[]): Stops {
  const { [path]: _old, ...others } = stops;
  const sorted = [...new Set(lines)].sort((a, b) => a - b);
  return sorted.length > 0 ? { ...others, [path]: sorted } : others;
}

/**
 * The line a dot belongs on after a click beside `line`: that line, or the next one with code. A
 * program never pauses on an empty line or a comment, so a dot there would never do anything.
 * Null when only those follow.
 */
export function codeLineFrom(text: string, line: number): number | null {
  const lines = text.split("\n");
  for (let candidate = line; candidate <= lines.length; candidate++) {
    const code = lines[candidate - 1].trim();
    if (code !== "" && !code.startsWith("#")) return candidate;
  }
  return null;
}

/** Puts a dot beside `line` of the file, or takes away the one there. */
export function toggleStop(stops: Stops, path: string, text: string, line: number): Stops {
  const now = stops[path] ?? [];
  if (now.includes(line)) return withLines(stops, path, now.filter((other) => other !== line));
  const place = codeLineFrom(text, line);
  return place === null ? stops : withLines(stops, path, [...now, place]);
}

/** The dots of the files whose lines differ between `before` and `after`, for telling a running program. */
export function changedStops(before: Stops, after: Stops): Stops {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Object.fromEntries([...paths].filter((path) => String(before[path] ?? "") !== String(after[path] ?? "")).map((path) => [path, after[path] ?? []]));
}

/** Reads saved dots; anything that isn't a file with line numbers is dropped. */
export function cleanStops(saved: unknown): Stops {
  if (!saved || typeof saved !== "object") return {};
  return Object.entries(saved).reduce<Stops>((stops, [path, lines]) => (Array.isArray(lines) ? withLines(stops, path, lines.filter((line) => Number.isInteger(line) && line > 0)) : stops), {});
}
