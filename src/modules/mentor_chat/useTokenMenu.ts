/**
 * `mentor_chat` module: the pop-up list the Mentor's composer shows while you type "@" (files)
 * or a leading "/" (commands), and its keys: ↑ ↓ to move, Enter or Tab to pick, Esc to close.
 *
 * The rules (what counts as a trigger, how a pick is inserted) are pure functions in
 * composerTokens.ts; this hook keeps the list state for Composer.tsx.
 */
import { KeyboardEvent, RefObject, useMemo, useState } from "react";
import { rankByQuery } from "../files";
import { SLASH_COMMANDS, Trigger, replaceTrigger, triggerAt } from "./composerTokens";

/** One row in the pop-up. */
export interface MenuRow {
  /** What gets inserted after the "@" or "/". */
  value: string;
  /** The small grey text on the right (a command's purpose; empty for files). */
  hint: string;
}

/** The most rows the pop-up shows at once. */
const MAX_ROWS = 8;

/** What the hook gives the composer. */
export interface TokenMenu {
  /** The rows to show, or empty when there is no pop-up. */
  rows: MenuRow[];
  kind: "@" | "/" | null;
  selected: number;
  setSelected: (index: number) => void;
  /** Call on every change and caret move, with the textarea's text and caret. */
  update: (text: string, caret: number) => void;
  /** Handles ↑ ↓ Enter Tab Esc while the pop-up is open; returns true if it used the key. */
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** Inserts a row (by index) into the draft. */
  pick: (index: number) => void;
}

/**
 * @param files project files (relative paths) for "@"
 * @param inputRef the textarea, to read the caret and put it back after a pick
 * @param setDraft replaces the draft text
 */
export function useTokenMenu(files: string[], inputRef: RefObject<HTMLTextAreaElement | null>, setDraft: (text: string) => void): TokenMenu {
  const [trigger, setTrigger] = useState<Trigger>(null);
  const [selected, setSelected] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<string | null>(null);

  const rows = useMemo<MenuRow[]>(() => {
    if (!trigger) return [];
    if (trigger.kind === "/") {
      return SLASH_COMMANDS.filter((c) => c.name.startsWith(trigger.query.toLowerCase())).map((c) => ({ value: c.name, hint: c.about }));
    }
    const ranked = trigger.query ? rankByQuery(files, trigger.query, (f) => f, MAX_ROWS) : files.slice(0, MAX_ROWS);
    return ranked.map((f) => ({ value: f, hint: "" }));
  }, [trigger, files]);

  const update = (text: string, caret: number) => {
    const found = triggerAt(text, caret);
    const key = found ? `${found.kind}${found.start}` : null;
    // After Esc, stay closed until the person starts a different "@" or "/".
    setTrigger(key && key === dismissedAt ? null : found);
    if (key !== dismissedAt) setDismissedAt(null);
    setSelected(0);
  };

  const pick = (index: number) => {
    const input = inputRef.current;
    const row = rows[index];
    if (!input || !row || !trigger) return;
    const next = replaceTrigger(input.value, trigger.start, input.selectionStart, trigger.kind, row.value);
    setDraft(next.text);
    setTrigger(null);
    // Put the caret after the inserted text once React has updated the textarea.
    requestAnimationFrame(() => input.setSelectionRange(next.caret, next.caret));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!rows.length) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const step = event.key === "ArrowDown" ? 1 : -1;
      setSelected((selected + step + rows.length) % rows.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      pick(selected);
    } else if (event.key === "Escape") {
      setDismissedAt(trigger ? `${trigger.kind}${trigger.start}` : null);
      setTrigger(null);
    } else {
      return false;
    }
    event.preventDefault();
    return true;
  };

  return { rows, kind: trigger?.kind ?? null, selected, setSelected, update, onKeyDown, pick };
}
