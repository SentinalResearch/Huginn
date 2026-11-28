/**
 * `code_map` module: turns a CodeMap into what the Map page draws: columns of boxes (one per
 * file, plus the data files and the tests) and the lines between them.
 *
 * Pure functions, no React and no Tauri; tested in graph.test.ts, which doubles as examples.
 */
import type { CodeMap, MapFunction } from "./types";

/** What a line on the map means: a call, a read or write of a data file, or a test checking a function. */
export type EdgeKind = "call" | "data" | "test";

/** One line on the map, between two box ids. Data boxes use the id `dataId(file)`. */
export interface MapEdge {
  from: string;
  to: string;
  kind: EdgeKind;
}

/** One column of the map: a code file with its functions, or the tests. */
export interface MapColumn {
  /** Heading above the column, a file path, or "tests" when tests come from several files. */
  title: string;
  kind: "code" | "tests";
  /** Boxes in the column, grouped under small headings (one group for a plain code file). */
  groups: { title: string; functions: MapFunction[] }[];
  /** Data files drawn at the bottom of this column (only the last code column has them). */
  data: string[];
}

/** The box id of a data file, so data files and functions never share an id. */
export function dataId(file: string): string {
  return `data:${file}`;
}

/** Every line on the map: calls between functions, data reads and writes, and tests. */
export function edgesOf(map: CodeMap): MapEdge[] {
  const known = new Set(map.functions.map((fn) => fn.id));
  const edges: MapEdge[] = [];
  for (const fn of map.functions) {
    for (const target of fn.calls) {
      if (known.has(target)) edges.push({ from: fn.id, to: target, kind: fn.isTest ? "test" : "call" });
    }
    if (!fn.isTest) for (const use of fn.data) edges.push({ from: fn.id, to: dataId(use.file), kind: "data" });
  }
  return edges;
}

/** The ids joined to `id` by any line, and `id` itself: what stays bright when it is picked. */
export function relatedTo(edges: MapEdge[], id: string): Set<string> {
  const related = new Set([id]);
  for (const edge of edges) {
    if (edge.from === id) related.add(edge.to);
    if (edge.to === id) related.add(edge.from);
  }
  return related;
}

/** The project's own functions that call `id` (tests left out: they are listed as "Tested by"). */
export function callersOf(map: CodeMap, id: string): MapFunction[] {
  return map.functions.filter((fn) => !fn.isTest && fn.calls.includes(id));
}

/** The functions `fn` calls, in the order it calls them. */
export function calleesOf(map: CodeMap, fn: MapFunction): MapFunction[] {
  const byId = new Map(map.functions.map((f) => [f.id, f]));
  return fn.calls.map((id) => byId.get(id)).filter((f): f is MapFunction => !!f);
}

/** The test functions that call `id` directly. */
export function testsOf(map: CodeMap, id: string): MapFunction[] {
  return map.functions.filter((fn) => fn.isTest && fn.calls.includes(id));
}

/**
 * The map's columns, left to right: code files ordered so callers sit left of what they call
 * (the entry point first, storage last), then one column of tests. Data files go at the
 * bottom of the last code column, next to the code that usually reads and writes them.
 */
export function columnsOf(map: CodeMap): MapColumn[] {
  const code = map.functions.filter((fn) => !fn.isTest);
  const tests = map.functions.filter((fn) => fn.isTest);
  const files = orderFiles(code);
  const columns: MapColumn[] = files.map((file) => ({
    title: file,
    kind: "code",
    groups: [{ title: file, functions: code.filter((fn) => fn.file === file) }],
    data: [],
  }));
  if (columns.length > 0) columns[columns.length - 1].data = map.dataFiles;
  if (tests.length > 0) columns.push(testsColumn(tests));
  return columns;
}

/** One column holding every test, grouped by test file. */
function testsColumn(tests: MapFunction[]): MapColumn {
  const files = [...new Set(tests.map((fn) => fn.file))];
  return {
    title: files.length === 1 ? files[0] : "tests",
    kind: "tests",
    groups: files.map((file) => ({ title: file, functions: tests.filter((fn) => fn.file === file) })),
    data: [],
  };
}

/**
 * Code files in calling order. Each file's rank is the length of the longest chain of other
 * files calling into it, so a file only ever called sits right of its callers. Files on a
 * loop (a calls b, b calls a) keep the rank they reached; ties go alphabetically.
 */
export function orderFiles(code: MapFunction[]): string[] {
  const fileOf = new Map(code.map((fn) => [fn.id, fn.file]));
  const files = [...new Set(code.map((fn) => fn.file))].sort();
  const calls = new Map(files.map((file) => [file, new Set<string>()]));
  for (const fn of code) {
    for (const target of fn.calls) {
      const targetFile = fileOf.get(target);
      if (targetFile && targetFile !== fn.file) calls.get(fn.file)!.add(targetFile);
    }
  }
  const rank = new Map(files.map((file) => [file, 0]));
  // Relax ranks at most once per file: enough for any chain, and it stops on loops.
  for (let round = 0; round < files.length; round++) {
    for (const [from, targets] of calls) {
      for (const to of targets) rank.set(to, Math.max(rank.get(to)!, rank.get(from)! + 1));
    }
  }
  return [...files].sort((a, b) => rank.get(a)! - rank.get(b)! || a.localeCompare(b));
}

/** The function to show first: one a failing test reaches, else the first box of the first column. */
export function firstPick(map: CodeMap, failingTests: Set<string>): string | null {
  const columns = columnsOf(map);
  const code = columns.filter((c) => c.kind === "code").flatMap((c) => c.groups.flatMap((g) => g.functions));
  const failing = code.find((fn) => testsOf(map, fn.id).some((test) => failingTests.has(test.id)));
  return failing?.id ?? code[0]?.id ?? map.functions[0]?.id ?? null;
}
