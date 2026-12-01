/**
 * `setup_check` module: a React hook for stop 4's real model calls: the Mentor's hello, the
 * explanation of a grey suggestion, and the suggestion itself from Completions.
 *
 * Answers stream into `feed`. Side effects: model calls, only on the person's key or click (the
 * suggestion follows the hello). A call still running is stopped when the screen goes away.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatMessage, ChatStream, ModelSettingsHandle, completeCode, streamChat } from "../model_settings";
import { setupExplainPrompt, setupHelloPrompt } from "../prompts";

/** Tokens for the rest of one `print(` line, and the longest suggestion worth showing. */
const PRINT_TOKENS = 24;
const PRINT_MAX_CHARS = 48;
/** Shown when Completions has no usable answer; the line's note says so. */
const EXAMPLE_PRINT = '"Hello, Huginn!")';

/** One message in the feed. */
export interface FeedMessage {
  from: "you" | "mentor" | "event";
  text: string;
  /** True while the answer still streams in. */
  streaming?: boolean;
}

/** What the hook returns. Both calls resolve with "" when fine, else why it failed. */
export interface MentorHello {
  feed: FeedMessage[];
  hello: () => Promise<string>;
  explain: (code: string) => Promise<string>;
  /** Asks Completions to finish `print(`. Never rejects. */
  suggestPrint: () => Promise<{ text: string; fromModel: boolean }>;
  note: (text: string) => void;
}

/** The usable part of what Completions wrote after `print(`: one whole short call, or "". */
export function printSuggestion(reply: string): string {
  const line = reply.split("\n")[0].trim();
  return line.length > 1 && line.length <= PRINT_MAX_CHARS && line.endsWith(")") ? line : "";
}

/** Runs stop 4's calls with the model settings `models`. */
export function useMentorHello(models: ModelSettingsHandle): MentorHello {
  const [feed, setFeed] = useState<FeedMessage[]>([]);
  const stream = useRef<ChatStream | null>(null);
  useEffect(() => () => stream.current?.stop(), []);

  const changeLast = (change: (last: FeedMessage) => FeedMessage) => setFeed((list) => [...list.slice(0, -1), change(list[list.length - 1])]);

  const ask = useCallback(
    async (said: string, messages: ChatMessage[]): Promise<string> => {
      const call = models.choiceFor("mentor");
      if (!call) return "No Mentor model is chosen";
      stream.current?.stop();
      setFeed((list) => [...list, { from: "you", text: said }, { from: "mentor", text: "", streaming: true }]);
      const running = streamChat(call.endpoint, call.model, messages, call.options, (kind, text) => {
        if (kind === "text") changeLast((last) => ({ ...last, text: last.text + text }));
      });
      stream.current = running;
      try {
        const reply = await running.done;
        changeLast((last) => ({ ...last, text: reply.text || last.text || "(no words came back)", streaming: false }));
        return reply.text.trim() ? "" : "The model answered with no words";
      } catch (error) {
        changeLast((last) => ({ ...last, text: `I could not answer: ${error}`, streaming: false }));
        return "The Mentor could not answer";
      }
    },
    [models],
  );

  const suggestPrint = useCallback(async () => {
    const call = models.choiceFor("completions");
    const reply = call ? await completeCode(call.endpoint, call.model, "# Say hello to the person.\nprint(", "\n", PRINT_TOKENS).catch(() => null) : null;
    const text = printSuggestion(reply?.text ?? "");
    return text ? { text, fromModel: true } : { text: EXAMPLE_PRINT, fromModel: false };
  }, [models]);

  return {
    feed,
    hello: () => ask("hello", setupHelloPrompt()),
    explain: (code) => ask(`⌥/ explain ${code}`, setupExplainPrompt(code)),
    suggestPrint,
    note: (text) => setFeed((list) => [...list, { from: "event", text }]),
  };
}
