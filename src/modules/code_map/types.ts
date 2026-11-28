/**
 * `code_map` module: the shape of the code map, as the Rust half sends it.
 *
 * FOUNDATION CONTRACT: mirrors the structs in src-tauri/src/code_map.rs, which come from the
 * JSON that src-tauri/src/code_map/analyze.py prints. Change all three together.
 */

/** One Python file of the project. */
export interface MapFile {
  /** Relative to the project, "/" separators, e.g. "tests/test_habits.py". */
  path: string;
  /** True for pytest files (test_*.py or *_test.py). */
  isTest: boolean;
  /** Why it could not be read ("SyntaxError: invalid syntax · line 3"), or null. */
  error: string | null;
}

/** A data file a function names, and what it does with it. */
export interface DataUse {
  /** As written in the code, e.g. "habits.json". */
  file: string;
  mode: "reads" | "writes" | "reads and writes" | "uses";
}

/** One function or method. */
export interface MapFunction {
  /** "file::qualname", e.g. "habits.py::add_checkin". Unique in the map. */
  id: string;
  file: string;
  name: string;
  /** "Class.method" for methods, else the plain name. */
  qualname: string;
  className: string | null;
  /** Short form for its box, e.g. "add_checkin(name)". */
  signature: string;
  /** First and last line of the def, 1-based, inclusive. */
  line: number;
  endLine: number;
  /** First docstring line, or "". */
  doc: string;
  /** A pytest test function. */
  isTest: boolean;
  /** Ids of the project functions it calls. */
  calls: string[];
  data: DataUse[];
  /** Ideas it uses, e.g. "dicts", "with open", "KeyError". */
  concepts: string[];
  /** Its text from the def line (cut after 300 lines). */
  source: string;
}

/** The whole map. */
export interface CodeMap {
  files: MapFile[];
  functions: MapFunction[];
  /** Every data file any function names, sorted. */
  dataFiles: string[];
  /** .py files left out because the folder had too many. */
  skipped: number;
}

/** What the `code_map_build` command answers. */
export interface CodeMapReport {
  map: CodeMap | null;
  /** Why there is no map (no Python, analyzer failed), or null. */
  note: string | null;
}
