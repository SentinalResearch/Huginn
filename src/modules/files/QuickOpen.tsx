/**
 * `files` module: quick open (⌘P), a small sheet over the code to jump to a file or run a
 * command (mockup: `.sheet.files#files` in docs/design/mentor-editor.html):
 *
 *   ┌ Go to file or command…            ┐
 *   │ Files                             │
 *   │ py habits.py               editing│
 *   │ py streaks.py          milestone 3│
 *   │ Commands                          │
 *   │ ›  Run tests                   ⌘U │
 *   └───────────────────────────────────┘
 *
 * Lists every project file when it opens (allFiles.ts), filters as you type (fuzzy.ts), and
 * works with ↑ ↓ Enter and Esc. The commands and the small labels come from the caller (the
 * Code screen), so this file knows nothing about tests, settings or the plan. The dimmed
 * backdrop (`.scrim`) is drawn by the caller, which shares it with other sheets.
 */
import { KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { DirEntry } from "./api";
import { listAllFiles } from "./allFiles";
import { rankByQuery } from "./fuzzy";
import { fileBadge, relativePath } from "./paths";
import "./files.css";

/** One command in the list. */
export interface QuickCommand {
  label: string;
  /** Shortcut shown on the right, e.g. "⌘U"; omitted for none. */
  keys?: string;
  run: () => void;
}

/** What quick open needs from its parent. */
export interface QuickOpenProps {
  open: boolean;
  /** Project folder, searched for files. */
  root: string;
  onClose: () => void;
  onOpenFile: (path: string) => void;
  commands: QuickCommand[];
  /** A small grey label for a file ("editing", "milestone 3"), or "" for none. */
  labelFor?: (path: string) => string;
  /** Absolute paths to list first when nothing is typed (e.g. the open tabs). */
  preferred?: string[];
}

/** At most this many files and commands are listed, as in the mockup. */
const MAX_FILES = 8;
const MAX_COMMANDS = 6;
/** The mockup focuses the box 50 ms after the sheet starts to appear, once it is visible. */
const FOCUS_DELAY_MS = 50;

/** One row: either a file or a command. */
type Row = { kind: "file"; file: DirEntry; relative: string } | { kind: "command"; command: QuickCommand };

/** The quick open sheet. */
export function QuickOpen(props: QuickOpenProps) {
  const { open, root } = props;
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<DirEntry[]>([]);
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Each time it opens: start empty, re-list the files (they may have changed), focus the box.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelected(0);
    let stale = false;
    listAllFiles(root).then((list) => !stale && setFiles(list));
    const timer = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), FOCUS_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, root]);

  const rows = useRows(files, query, props);
  const run = (row: Row | undefined) => {
    if (!row) return;
    props.onClose();
    if (row.kind === "file") props.onOpenFile(row.file.path);
    else row.command.run();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    if (event.key in moves) {
      event.preventDefault();
      setSelected((index) => (index + moves[event.key] + rows.length) % Math.max(rows.length, 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(rows[selected]);
    } else if (event.key === "Escape") {
      props.onClose();
    }
  };

  return (
    <div className={`sheet files${open ? " on" : ""}`} role="dialog" aria-label="Quick open" aria-hidden={!open}>
      <input
        ref={inputRef}
        placeholder="Go to file or command…"
        aria-label="Search files and commands"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setSelected(0);
        }}
        onKeyDown={onKeyDown}
        tabIndex={open ? 0 : -1}
      />
      <ul role="listbox" aria-label="Results">
        {rows.length === 0 && <li className="qo-none">Nothing matches “{query}”.</li>}
        {rows.map((row, index) => (
          <RowItem
            key={row.kind === "file" ? row.file.path : `cmd:${row.command.label}`}
            row={row}
            index={index}
            rows={rows}
            selected={index === selected}
            label={row.kind === "file" ? (props.labelFor?.(row.file.path) ?? "") : ""}
            onHover={() => setSelected(index)}
            onRun={() => run(row)}
          />
        ))}
      </ul>
    </div>
  );
}

/** Filters and orders the files and commands for the current query. */
function useRows(files: DirEntry[], query: string, props: QuickOpenProps): Row[] {
  const { root, preferred, commands } = props;
  return useMemo(() => {
    // Preferred files (the open tabs) go first, so they win ties and lead an empty query.
    const first = new Set(preferred ?? []);
    const ordered = [...files.filter((f) => first.has(f.path)), ...files.filter((f) => !first.has(f.path))];
    const fileRows: Row[] = rankByQuery(ordered, query, (f) => relativePath(f.path, root), MAX_FILES).map((file) => ({
      kind: "file",
      file,
      relative: relativePath(file.path, root),
    }));
    const commandRows: Row[] = rankByQuery(commands, query, (c) => c.label, MAX_COMMANDS).map((command) => ({ kind: "command", command }));
    return [...fileRows, ...commandRows];
  }, [files, query, root, preferred, commands]);
}

/** Props for one row; `rows` and `index` tell it whether to draw its section title first. */
interface RowItemProps {
  row: Row;
  index: number;
  rows: Row[];
  selected: boolean;
  label: string;
  onHover: () => void;
  onRun: () => void;
}

/** One file or command row, with the "Files" or "Commands" title before the first of its kind. */
function RowItem({ row, index, rows, selected, label, onHover, onRun }: RowItemProps) {
  const startsSection = index === 0 || rows[index - 1].kind !== row.kind;
  return (
    <>
      {startsSection && <li className="sec">{row.kind === "file" ? "Files" : "Commands"}</li>}
      <li className={selected ? "sel" : ""} role="option" aria-selected={selected} onMouseMove={onHover} onClick={onRun}>
        {row.kind === "file" ? (
          <>
            <span className="fi">{fileBadge(row.file.name).label}</span>
            {row.relative}
            {label && <small>{label}</small>}
          </>
        ) : (
          <>
            <span className="fi">›</span>
            {row.command.label}
            {row.command.keys && (
              <small>
                <kbd>{row.command.keys}</kbd>
              </small>
            )}
          </>
        )}
      </li>
    </>
  );
}
