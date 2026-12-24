/**
 * `mentor_chat` module: proactive "Another way" ideas after a save (mockup `.sug`).
 *
 * On each new save (`lastSaved.at` changes) of a Python file, at most once a minute and never
 * while a test fails (then a "better way" would be the fix, given away), the Mentor
 * model is asked (thinking off, JSON mode with ANOTHER_WAY_SCHEMA) whether ONE clearly better way exists to write the
 * lines just changed. If so, an idea card joins the feed; while the panel is closed, `onNote`
 * tells the header "New idea for line N". The rules live in ideas.ts; this hook wires them.
 *
 * Uses model_settings (chat, choiceFor("mentor")) and prompts, through their index.
 */
import { useCallback, useEffect, useRef } from "react";
import type { ChecksState } from "../checks";
import type { ModelSettingsHandle } from "../model_settings";
import { chat } from "../model_settings";
import { ANOTHER_WAY_SCHEMA, anotherWayPrompt, estimateTokens, questionRoom } from "../prompts";
import { baseName } from "./context";
import { newItemId } from "./feed";
import { SavedFile, changedRange, parseIdea, shouldAskForIdea } from "./ideas";
import type { MentorFeedHandle } from "./useMentorFeed";

/** Room for one small JSON answer. */
const IDEA_MAX_TOKENS = 500;
/** Very low temperature: we want the model to be sure, not inventive. */
const IDEA_TEMPERATURE = 0.1;

/** What useIdeas needs. */
export interface IdeasInput {
  models: ModelSettingsHandle;
  feed: MentorFeedHandle;
  lastSaved?: SavedFile | null;
  /** Whether the panel is showing; a closed panel raises a note instead. */
  open: boolean;
  onNote?: (note: string | null) => void;
  /** Test results: no idea is looked for while the latest run has failures. */
  checks?: ChecksState;
}

/** What useIdeas returns. */
export interface Ideas {
  /** Removes an idea card ("Not now", "I'll rewrite it", "Apply") and clears the header note. */
  dismiss: (id: string) => void;
  /** Marks an idea card stale: its lines changed after the save, so Apply is taken away. */
  markStale: (id: string) => void;
}

/**
 * Watches saves for ideas. Side effects: at most one model call per minute, feed updates,
 * and calls to `onNote`. Model errors are dropped on purpose: an idea nobody asked for must
 * never become an error message.
 */
export function useIdeas({ models, feed, lastSaved, open, onNote, checks }: IdeasInput): Ideas {
  const { add, remove, update, itemsRef } = feed;
  // The text each file had at its previous save, to find what was just written.
  const previousText = useRef(new Map<string, string>());
  const lastAskedAt = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;
  const onNoteRef = useRef(onNote);
  onNoteRef.current = onNote;
  // Read at save time through a ref, so a new test run doesn't re-create checkSave.
  const testsFailingRef = useRef(false);
  testsFailingRef.current = (checks?.tests?.failed ?? 0) > 0;

  // Opening the panel shows the idea, so the header's note is no longer needed.
  useEffect(() => {
    if (open) onNoteRef.current?.(null);
  }, [open]);

  const checkSave = useCallback(
    async (saved: SavedFile) => {
      const before = previousText.current.get(saved.path);
      previousText.current.set(saved.path, saved.text);
      const changed = before === undefined ? null : changedRange(before, saved.text);
      if (before !== undefined && !changed) return; // Saved without writing anything new.

      const call = models.automaticChoiceFor("mentor"); // Local models only: nobody asked for this.
      const ideaShowing = itemsRef.current.some((item) => item.kind === "idea");
      if (!call || !shouldAskForIdea({ path: saved.path, text: saved.text, lastAskedAt: lastAskedAt.current, ideaShowing, testsFailing: testsFailingRef.current, now: Date.now() })) return;
      lastAskedAt.current = Date.now();

      const request = { fileName: baseName(saved.path), changed };
      const rest = anotherWayPrompt({ ...request, code: "" }).map((m) => m.content).join("\n");
      const maxTokens = Math.max(0, questionRoom(call.contextTokens, IDEA_MAX_TOKENS) - estimateTokens(rest));
      const messages = anotherWayPrompt({ ...request, code: saved.text, maxTokens });
      const options = { ...call.options, reasoningEffort: "none", maxTokens: IDEA_MAX_TOKENS, temperature: IDEA_TEMPERATURE, jsonSchema: ANOTHER_WAY_SCHEMA };
      const reply = await chat(call.endpoint, call.model, messages, options).catch(() => null);
      const idea = reply ? parseIdea(reply.text, saved.path, saved.text, changed) : null;
      if (!idea) return;
      add({ id: newItemId(), at: Date.now(), kind: "idea", idea });
      if (!openRef.current) onNoteRef.current?.(`New idea for line ${idea.fromLine}`);
    },
    [models, itemsRef, add],
  );

  // Once per save: a save is new when its time changes.
  const savedAt = lastSaved?.at;
  const checkedAt = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!lastSaved || savedAt === checkedAt.current) return;
    checkedAt.current = savedAt;
    void checkSave(lastSaved);
  }, [lastSaved, savedAt, checkSave]);

  const dismiss = useCallback(
    (id: string) => {
      remove(id);
      onNoteRef.current?.(null);
    },
    [remove],
  );

  const markStale = useCallback(
    (id: string) => update(id, (old) => (old.kind === "idea" ? { ...old, stale: true } : old)),
    [update],
  );

  return { dismiss, markStale };
}
