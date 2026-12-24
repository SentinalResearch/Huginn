/**
 * `git` module: asks the Mentor model to draft a commit message from the changes, once each
 * time the Commit page opens. Used by CommitSheet.tsx.
 *
 * Thinking is turned off: a commit subject needs no reasoning, and thinking would make the
 * person wait. When no Mentor model is set up, or the call fails, the draft stays empty and the
 * person writes their own message (the page says so).
 */
import { useEffect, useState } from "react";
import { chat, chatOptionsFor } from "../model_settings";
import type { ModelSettingsHandle } from "../model_settings";
import type { FileChange } from "./api";
import { COMMIT_MESSAGE_MAX_TOKENS, cleanCommitMessage, commitMessagePrompt } from "./commitMessage";

/** Where the draft is: not asked, being written, written, or none (no model or it failed). */
export type DraftState = "idle" | "writing" | "written" | "none";

/** What the hook returns. */
export interface CommitDraft {
  state: DraftState;
  /** The drafted message ("" until written). */
  message: string;
}

/**
 * Drafts a message for `changes` when `open` turns true and there are changes.
 * Side effects: one chat call to the Mentor model per opening (local models only; with OpenRouter the person writes the message).
 */
export function useCommitDraft(open: boolean, changes: FileChange[], models: ModelSettingsHandle): CommitDraft {
  const [draft, setDraft] = useState<CommitDraft>({ state: "idle", message: "" });
  const hasChanges = changes.length > 0;

  useEffect(() => {
    if (!open || !hasChanges) {
      setDraft({ state: "idle", message: "" });
      return;
    }
    const call = models.automaticChoiceFor("mentor"); // Local models only: nobody asked for this.
    if (!call) {
      setDraft({ state: "none", message: "" });
      return;
    }
    let current = true; // False when the page closed before the answer came.
    setDraft({ state: "writing", message: "" });
    const options = chatOptionsFor({ ...call.choice, thinking: "off", maxTokens: COMMIT_MESSAGE_MAX_TOKENS });
    chat(call.endpoint, call.model, commitMessagePrompt(changes), options)
      .then((reply) => {
        if (!current) return;
        const message = cleanCommitMessage(reply.text);
        setDraft({ state: message ? "written" : "none", message });
      })
      .catch(() => {
        if (current) setDraft({ state: "none", message: "" });
      });
    return () => {
      current = false;
    };
    // Drafted once per opening, from the changes seen when it opened. Re-drafting while the
    // person reads or edits would replace their text, so `changes` and `models` are left out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasChanges]);

  return draft;
}
