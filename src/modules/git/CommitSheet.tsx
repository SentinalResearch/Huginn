/**
 * `git` module: the Commit page (mockup: `#commit`, class `.sheet.commit`), and the props
 * contracts of it and of the quiet changes line (ChangesLine.tsx).
 *
 * The page lists the changed files with checkboxes, previews the diff of the file you pick,
 * and offers a message the Mentor model drafted from the changes (useCommitDraft.ts), for you
 * to edit in your own words. "Commit N files" commits exactly the ticked files (Rust:
 * src-tauri/src/git/commit.rs). It never pushes. The Code screen places it; it draws its own
 * `.scrim` behind it, and a click there or Esc closes it.
 */
import { useEffect, useRef, useState } from "react";
import type { ChecksState } from "../checks";
import type { ModelSettingsHandle } from "../model_settings";
import { FileChange, gitBranch, gitCommit } from "./api";
import { commitSummary, diffLines, failingTestsWarning, filesLabel } from "./changes";
import { DraftState, useCommitDraft } from "./useCommitDraft";
import { announceGitChanged, useChanges } from "./useChanges";
import "./commitSheet.css";

/** What the changes line needs. */
export interface ChangesLineProps {
  /** Project folder. */
  root: string;
  /** Opens the Commit page. */
  onOpen: () => void;
  /** Optional: any new value re-reads the changes (for example after a file was saved). */
  refreshSignal?: unknown;
}

/** What the Commit page needs. */
export interface CommitSheetProps {
  root: string;
  open: boolean;
  onClose: () => void;
  /** For the commit message the mentor drafts from the changes. */
  models: ModelSettingsHandle;
  /** To warn when tests fail ("1 test is failing. You can commit work in progress…"). */
  checks: ChecksState;
  /** Called after a successful commit, so the file tree and header can refresh. */
  onCommitted: () => void;
}

/** The Commit page. Side effects: reads the repository; on "Commit", writes a commit. */
export function CommitSheet({ root, open, onClose, models, checks, onCommitted }: CommitSheetProps) {
  const { changes, loading } = useChanges(root, open);
  const draft = useCommitDraft(open, changes, models);
  const branch = useBranch(root, open);
  // Unticked paths rather than ticked ones, so files that appear while the page is open start ticked.
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [edited, setEdited] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Each opening starts fresh: every file ticked, no message, no error.
  useEffect(() => {
    if (!open) return;
    setUnticked(new Set());
    setSelected(null);
    setMessage("");
    setEdited(false);
    setError(null);
    const focus = window.setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 50);
    return () => window.clearTimeout(focus);
  }, [open]);

  // The mentor's draft fills the box, unless the person already started typing.
  useEffect(() => {
    if (draft.state === "written" && !edited) setMessage(draft.message);
  }, [draft, edited]);

  useCloseOnEscape(open, onClose);

  const ticked = changes.filter((change) => !unticked.has(change.path));
  const preview = changes.find((change) => change.path === selected) ?? changes[0] ?? null;
  const warning = failingTestsWarning(checks.tests?.failed ?? 0);
  const canCommit = ticked.length > 0 && message.trim().length > 0 && !committing;

  const toggle = (path: string) => {
    const next = new Set(unticked);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setUnticked(next);
  };

  const commit = async () => {
    if (!canCommit) return;
    setCommitting(true);
    setError(null);
    try {
      await gitCommit(root, ticked.map((change) => change.path), message);
      announceGitChanged();
      onCommitted();
      onClose();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setCommitting(false);
    }
  };

  return (
    <>
      <div className={`scrim${open ? " on" : ""}`} onClick={onClose} aria-hidden="true" />
      <div className={`sheet commit${open ? " on" : ""}`} id="commit" role="dialog" aria-label="Commit" aria-hidden={!open}>
        <div className="ch">
          {branch ? <b>Commit to <span className="mono">{branch}</span></b> : <b>First commit</b>}
          <span className="muted">{commitSummary(ticked)}</span>
          <button className="tib" id="cClose" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
          </button>
        </div>
        <div className="cbody">
          <div className="cfiles">
            <FileList changes={changes} loading={loading} unticked={unticked} selected={preview?.path ?? null} onToggle={toggle} onSelect={setSelected} />
            {preview && <DiffPreview change={preview} />}
          </div>
          <div className="cmsg">
            <label className="over" htmlFor="cmIn">Message</label>
            <textarea
              id="cmIn"
              ref={textareaRef}
              rows={3}
              value={message}
              placeholder={draft.state === "writing" ? "" : "What does this commit do?"}
              onChange={(event) => {
                setEdited(true);
                setMessage(event.target.value);
              }}
            />
            <DraftNote state={draft.state} />
            {warning && <div className="cwarn"><span>!</span>{warning}</div>}
            {error && <p className="cerr" role="alert">{error}</p>}
            <div className="cact">
              <button className="btn ghost" id="cCancel" onClick={onClose}>Cancel</button>
              <button className="btn pri" disabled={!canCommit} onClick={commit}>
                {committing ? "Committing…" : `Commit ${filesLabel(ticked.length)}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** The ticked list of changed files, with M/A letters and +/− counts (mockup: `.cfiles label`). */
function FileList(props: {
  changes: FileChange[];
  loading: boolean;
  unticked: Set<string>;
  selected: string | null;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
}) {
  if (props.changes.length === 0) {
    return <p className="cempty">{props.loading ? "Reading your changes…" : "Nothing to commit. Your files match the last commit."}</p>;
  }
  return (
    <>
      {props.changes.map((change) => (
        <label key={change.path} className={change.path === props.selected ? "sel" : undefined} onClick={() => props.onSelect(change.path)}>
          <input type="checkbox" checked={!props.unticked.has(change.path)} onChange={() => props.onToggle(change.path)} />
          <em className={change.kind.toLowerCase()}>{change.kind}</em>
          <span className="cpath" title={change.oldPath ? `${change.oldPath} → ${change.path}` : change.path}>{change.path}</span>
          <span>
            {change.added > 0 && <i className="p">+{change.added}</i>}
            {change.removed > 0 && <i className="n">−{change.removed}</i>}
          </span>
        </label>
      ))}
    </>
  );
}

/** The selected file's diff (mockup: `.udiff.small`), led by the file name. */
function DiffPreview({ change }: { change: FileChange }) {
  const lines = change.binary ? [{ kind: "h" as const, text: "A binary file: no preview." }] : diffLines(change.diff);
  // The spans are display:block inside <pre>, so no whitespace may sit between them.
  return (
    <pre className="udiff small">
      <span className="h">{change.path}</span>
      {lines.map((line, index) => (
        <span key={index} className={line.kind === "c" ? undefined : line.kind}>{line.text}</span>
      ))}
    </pre>
  );
}

/** The small note under the message (mockup: `.csug`), saying who wrote the draft. */
function DraftNote({ state }: { state: DraftState }) {
  const text: Record<DraftState, string | null> = {
    idle: null,
    writing: "The mentor is writing a message from your changes…",
    written: "Written by the mentor from your changes. Edit it in your own words.",
    none: "Say what this commit does, in one short line.",
  };
  if (!text[state]) return null;
  return <p className="csug"><i />{text[state]}</p>;
}

/** The current branch, read again each time the page opens (null before the first commit). */
function useBranch(root: string, open: boolean): string | null {
  const [branch, setBranch] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let current = true;
    gitBranch(root)
      .then((name) => current && setBranch(name))
      .catch(() => current && setBranch(null));
    return () => {
      current = false;
    };
  }, [root, open]);
  return branch;
}

/** Calls `onClose` when Esc is pressed while the page is open. */
function useCloseOnEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
}
