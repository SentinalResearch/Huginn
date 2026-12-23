/**
 * `files` module: Find in files (⌘⇧F), a sheet over the code that searches every project file
 * and can replace what it found. Built from quick open's sheet (`.sheet.files` in the mockup),
 * with a second box for the replacement:
 *
 *   ┌ Find in files…                    Aa  W  .* ┐
 *   │ Replace with…                  Replace all  │
 *   │ habits.py · 2                               │
 *   │   12  def add_habit(name):                  │
 *   │ 3 matches in 2 files                        │
 *   └─────────────────────────────────────────────┘
 *
 * Aa = match case, W = whole word, .* = regular expression (see findText.ts). Searches about
 * 200 ms after typing stops (searchProject.ts). ↑ ↓ pick a match, Enter opens it, Esc closes.
 * Replacing is done by the caller (`onReplaceAll`), which knows which files are open in tabs;
 * this file only asks it to change the files listed, with the same matching rules.
 * The dimmed backdrop (`.scrim`) is drawn by the caller, as for quick open.
 */
import { KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_FIND_OPTIONS, FindOptions, TextMatch, buildPattern, replaceMatches } from "./findText";
import { ProjectSearch, searchProject } from "./searchProject";
import { fileBadge, relativePath } from "./paths";
import "./files.css";

/** What Find in files needs from its parent. */
export interface FindInFilesProps {
  open: boolean;
  /** Project folder, searched. */
  root: string;
  onClose: () => void;
  /** An open tab's current text (unsaved edits included), or null to read the file from disk. */
  textOf: (path: string) => string | null;
  /** Opens a file at a 1-based line. */
  onOpenMatch: (path: string, line: number) => void;
  /**
   * Changes each file in `paths` with `change` (old text → new text). The caller decides how:
   * an open tab becomes an unsaved, undoable edit; a closed file is written to disk.
   * Resolves once all are done.
   */
  onReplaceAll: (paths: string[], change: (text: string) => string) => Promise<void>;
  /** Asks the person to confirm a replace (`message`); resolves true to go ahead. */
  confirm: (message: string) => Promise<boolean>;
}

/** Wait this long after typing stops before searching (ms). */
const SEARCH_DELAY_MS = 200;
/** The mockup focuses the box 50 ms after the sheet starts to appear, once it is visible. */
const FOCUS_DELAY_MS = 50;
/** Characters of a line shown before its match, so a long line still shows the match. */
const CONTEXT_CHARS = 32;

/** One clickable result: a match and the file it is in. */
interface Hit {
  path: string;
  match: TextMatch;
}

/** The Find in files sheet. */
export function FindInFiles(props: FindInFilesProps) {
  const { open, root } = props;
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [options, setOptions] = useState<FindOptions>(DEFAULT_FIND_OPTIONS);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const findRef = useRef<HTMLInputElement>(null);
  const pattern = useMemo(() => buildPattern(query, options), [query, options]);
  const { result, searchAgain } = useSearch(open, root, pattern.ok ? pattern.pattern : null, props.textOf);
  const hits: Hit[] = useMemo(() => result?.files.flatMap((file) => file.matches.map((match) => ({ path: file.path, match }))) ?? [], [result]);

  // Each time it opens: keep the last search (handy to look again), select the text, focus.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => findRef.current?.select(), FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [open]);
  useEffect(() => setSelected(0), [result]);

  const openHit = (hit: Hit | undefined) => {
    if (!hit) return;
    props.onClose();
    props.onOpenMatch(hit.path, hit.match.line);
  };
  const replaceAll = async () => {
    if (!pattern.ok || !result || result.files.length === 0) return;
    const count = `${result.total}${result.cut ? "+" : ""} match${result.total === 1 ? "" : "es"} in ${result.files.length} file${result.files.length === 1 ? "" : "s"}`;
    if (!(await props.confirm(`Replace ${count} with “${replacement}”? Open files change in their tabs (⌘Z undoes it there); other files are saved straight away.`))) return;
    setBusy(true);
    const change = (text: string) => replaceMatches(text, pattern.pattern, replacement, options).text;
    await props.onReplaceAll(result.files.map((file) => file.path), change).finally(() => setBusy(false));
    searchAgain();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    if (event.key in moves) {
      event.preventDefault();
      setSelected((index) => (index + moves[event.key] + hits.length) % Math.max(hits.length, 1));
    } else if (event.key === "Enter" && event.currentTarget === findRef.current) {
      event.preventDefault();
      openHit(hits[selected]);
    } else if (event.key === "Escape") {
      props.onClose();
    }
  };

  return (
    <div className={`sheet files fif${open ? " on" : ""}`} role="dialog" aria-label="Find in files" aria-hidden={!open}>
      <div className="fif-row">
        <input ref={findRef} placeholder="Find in files…" aria-label="Find in files" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onKeyDown} tabIndex={open ? 0 : -1} />
        <OptionButtons options={options} onChange={setOptions} open={open} />
      </div>
      <div className="fif-row">
        <input placeholder="Replace with…" aria-label="Replace with" value={replacement} onChange={(event) => setReplacement(event.target.value)} onKeyDown={onKeyDown} tabIndex={open ? 0 : -1} />
        <button className="fif-replace" disabled={busy || !result || result.total === 0} onClick={() => void replaceAll()} tabIndex={open ? 0 : -1}>
          Replace all
        </button>
      </div>
      <ResultList root={root} query={query} reason={pattern.ok ? null : pattern.reason} result={result} hits={hits} selected={selected} onHover={setSelected} onOpen={openHit} />
    </div>
  );
}

/**
 * Runs the search about `SEARCH_DELAY_MS` after the pattern changes, while the sheet is open.
 * A newer search replaces an older one still running, so results never arrive out of order.
 */
function useSearch(open: boolean, root: string, pattern: RegExp | null, textOf: (path: string) => string | null) {
  const [result, setResult] = useState<ProjectSearch | null>(null);
  const [again, setAgain] = useState(0);
  const textOfRef = useRef(textOf);
  textOfRef.current = textOf;
  useEffect(() => {
    if (!open || !pattern) {
      if (!pattern) setResult(null);
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      searchProject(root, pattern, (path) => textOfRef.current(path)).then((found) => !stale && setResult(found));
    }, SEARCH_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, root, pattern, again]);
  return { result, searchAgain: () => setAgain((n) => n + 1) };
}

/** The three small toggles: match case, whole word, regular expression. */
function OptionButtons({ options, onChange, open }: { options: FindOptions; onChange: (next: FindOptions) => void; open: boolean }) {
  const toggles: { key: keyof FindOptions; label: string; title: string }[] = [
    { key: "caseSensitive", label: "Aa", title: "Match case" },
    { key: "wholeWord", label: "W", title: "Whole word" },
    { key: "regex", label: ".*", title: "Regular expression" },
  ];
  return (
    <span className="fif-opts" role="group" aria-label="Search options">
      {toggles.map((toggle) => (
        <button key={toggle.key} className={options[toggle.key] ? "on" : ""} title={toggle.title} aria-pressed={options[toggle.key]} tabIndex={open ? 0 : -1}
          onClick={() => onChange({ ...options, [toggle.key]: !options[toggle.key] })}>
          {toggle.label}
        </button>
      ))}
    </span>
  );
}

/** Props for the list of matches. */
interface ResultListProps {
  root: string;
  query: string;
  /** Why the typed text is not a search (empty, broken regex), or null. */
  reason: string | null;
  result: ProjectSearch | null;
  hits: Hit[];
  selected: number;
  onHover: (index: number) => void;
  onOpen: (hit: Hit) => void;
}

/** Matches grouped under their file's name, then a line with the totals. */
function ResultList({ root, query, reason, result, hits, selected, onHover, onOpen }: ResultListProps) {
  if (reason || !result) {
    return <ul><li className="qo-none">{query === "" ? "Type to search every file in the project." : (reason ?? "Searching…")}</li></ul>;
  }
  if (result.total === 0) return <ul><li className="qo-none">Nothing matches “{query}”.</li></ul>;
  return (
    <ul role="listbox" aria-label="Matches">
      {hits.map((hit, index) => {
        const relative = relativePath(hit.path, root);
        const startsFile = index === 0 || hits[index - 1].path !== hit.path;
        const inFile = result.files.find((file) => file.path === hit.path)?.matches.length ?? 0;
        return (
          <MatchRow key={`${hit.path}:${hit.match.line}:${hit.match.column}`} hit={hit} relative={relative} fileCount={startsFile ? inFile : null}
            selected={index === selected} onHover={() => onHover(index)} onOpen={() => onOpen(hit)} />
        );
      })}
      <li className="fif-sum">
        {result.total}
        {result.cut ? "+" : ""} match{result.total === 1 ? "" : "es"} in {result.files.length} file{result.files.length === 1 ? "" : "s"}
        {result.cut && " (showing the first ones; narrow the search to see the rest)"}
      </li>
    </ul>
  );
}

/** Props for one match row; `fileCount` is set on a file's first match, to draw its heading. */
interface MatchRowProps {
  hit: Hit;
  relative: string;
  fileCount: number | null;
  selected: boolean;
  onHover: () => void;
  onOpen: () => void;
}

/** One match: the file heading before a file's first match, then the line number and the line with the match marked. */
function MatchRow({ hit, relative, fileCount, selected, onHover, onOpen }: MatchRowProps) {
  const { before, matched, after } = splitLine(hit.match);
  const name = relative.slice(relative.lastIndexOf("/") + 1);
  return (
    <>
      {fileCount !== null && (
        <li className="sec fif-file">
          <span className="fi">{fileBadge(name).label}</span>
          {relative}
          <small>{fileCount}</small>
        </li>
      )}
      <li className={`fif-hit${selected ? " sel" : ""}`} role="option" aria-selected={selected} onMouseMove={onHover} onClick={onOpen}>
        <span className="fif-ln">{hit.match.line}</span>
        <code>
          {before}
          <mark>{matched}</mark>
          {after}
        </code>
      </li>
    </>
  );
}

/** Splits a match's line into the text before, the match, and after; drops indentation and keeps a long line's match in view. */
function splitLine(match: TextMatch): { before: string; matched: string; after: string } {
  const start = match.column - 1;
  const indent = match.lineText.length - match.lineText.trimStart().length;
  const from = Math.max(Math.min(indent, start), start - CONTEXT_CHARS);
  const before = (from > indent ? "…" : "") + match.lineText.slice(from, start);
  return { before, matched: match.lineText.slice(start, start + match.length), after: match.lineText.slice(start + match.length) };
}
