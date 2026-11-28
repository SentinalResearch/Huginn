/**
 * `ghost_text` module: connects the suggestion rules to Monaco.
 *
 * Registers a Monaco "inline completions provider": Monaco calls it when the person pauses
 * typing, and shows what it returns as grey ghost text that Tab accepts.
 * All Monaco code in this module is in this file.
 *
 * The model calls are passed in (`GhostTextDeps`), so this module never imports
 * model_settings. App.tsx connects the two.
 */
import type * as Monaco from "monaco-editor";
import { cleanHint, fimSuffix, firstLineOf, hintMessages, HintMessage, shouldSuggest, splitAround } from "./ghostText";

/** Same values as model_settings' HelpLevel. */
export type GhostLevel = "line" | "hint" | "off";

/** What ghost text needs from the rest of the app. */
export interface GhostTextDeps {
  /**
   * The current help level. Read on every request, so changes apply right away. The caller
   * applies learning mode first (see `effectiveLevel`).
   */
  getLevel: () => GhostLevel;
  /** Fill-in-the-middle: the code between prefix and suffix. Rejects if no model is set. */
  complete: (prefix: string, suffix: string) => Promise<string>;
  /** A chat answer to `messages`, used for hints. */
  ask: (messages: HintMessage[]) => Promise<string>;
  /** Told when a request starts (true) and ends (false), to show that the model is working. */
  onBusyChange?: (busy: boolean) => void;
}

/** Wait this long after the last keystroke before asking the model, so we don't ask on every key. */
const DEBOUNCE_MS = 350;

/** Languages that get ghost text. Python first, as the design doc decides. */
const LANGUAGES = ["python"];

/** Registers ghost text with Monaco. Call once; returns a handle whose `dispose()` removes it. */
export function registerGhostText(monaco: typeof Monaco, deps: GhostTextDeps): Monaco.IDisposable {
  return monaco.languages.registerInlineCompletionsProvider(LANGUAGES, {
    debounceDelayMs: DEBOUNCE_MS,
    displayName: "Huginn ghost text",

    async provideInlineCompletions(model, position, _context, token) {
      const level = deps.getLevel();
      if (level === "off") return { items: [] };

      const lineAfter = model.getLineContent(position.lineNumber).slice(position.column - 1);
      if (!shouldSuggest(lineAfter)) return { items: [] };

      const { prefix, suffix } = splitAround(model.getValue(), model.getOffsetAt(position));
      deps.onBusyChange?.(true);
      try {
        const text = level === "line" ? firstLineOf(await deps.complete(prefix, fimSuffix(suffix))) : cleanHint(await deps.ask(hintMessages(prefix, suffix)));
        // The person kept typing while the model worked: this suggestion is already stale.
        if (token.isCancellationRequested || !text) return { items: [] };
        const range = new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column);
        return { items: [{ insertText: text, range }] };
      } catch (error) {
        // A missing or offline model should never interrupt typing; it is shown on the Models screen.
        console.warn("Ghost text unavailable:", error);
        return { items: [] };
      } finally {
        deps.onBusyChange?.(false);
      }
    },

    // Nothing to clean up: our suggestions hold no resources.
    disposeInlineCompletions() {},
  });
}
