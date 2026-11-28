/**
 * `mentor_chat` module: the inside of the Mentor panel, the mockup's calm feed (`#mentor`):
 * the `.mb` feed of events, questions, answers, hints and ideas, then the `.mf` composer.
 *
 * It wires the hooks together: useMentorFeed (the list and its events), useMentorChat
 * (questions and streamed answers), useHints (the hint ladder) and useIdeas ("Another way").
 * MentorSheet.tsx puts it in the sheet; MentorPanel.tsx shows it without one.
 */
import { useEffect, useRef, useState } from "react";
import { Composer } from "./Composer";
import { baseName } from "./context";
import type { FeedItem } from "./feed";
import { HintCard, IdeaCard, MentorText, MilestoneEvent, TestsEvent, YouBubble } from "./FeedItems";
import { MarkdownView } from "./MarkdownView";
import type { MentorSheetProps } from "./MentorSheet";
import { useHints } from "./useHints";
import { useIdeas } from "./useIdeas";
import { useMentorChat } from "./useMentorChat";
import { useFeedEvents, useMentorFeed } from "./useMentorFeed";
import "./mentorSheet.css";

/** How often "2 min" style times refresh. */
const CLOCK_MS = 30_000;

/** The words `.mstat` and the header's activity use for each answer phase. */
const PHASE_WORD: Partial<Record<string, string>> = { waiting: "thinking…", thinking: "thinking…", writing: "writing…" };

/** A clock that ticks every CLOCK_MS, so relative times stay true. */
function useClock(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * The feed and composer. Props: see MentorSheetProps. Side effects: model calls (chat,
 * hints, ideas), and the onActivity / onNote / onReveal / onApply callbacks.
 */
export function MentorFeed(props: MentorSheetProps) {
  const { open, onClose, models, getContext, focusSignal, onActivity, onNote, checks, plan, lastSaved } = props;
  const [draft, setDraft] = useState("");
  const [includeTerminal, setIncludeTerminal] = useState(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const now = useClock();

  const feed = useMentorFeed();
  useFeedEvents(feed, checks, plan);
  const chat = useMentorChat({ models, feed, getContext, checks, plan, includeTerminal });
  const hints = useHints({ models, feed, getContext, checks, plan });
  const ideas = useIdeas({ models, feed, lastSaved, open, onNote });

  const state = chat.answer.state;
  const phaseWord = PHASE_WORD[state.phase] ?? (hints.busy ? "thinking…" : null);
  const busy = chat.streaming || hints.busy;

  // Tell the header what the mentor is doing ("Mentor writing…"), or null when idle.
  useEffect(() => {
    onActivity?.(phaseWord ? `Mentor ${phaseWord}` : null);
  }, [phaseWord, onActivity]);

  // ⌘J, the header icon or "Ask →": focus the composer.
  useEffect(() => {
    if (focusSignal > 0) inputRef.current?.focus();
  }, [focusSignal]);

  // Keep the newest item in view as the feed grows, an answer streams, or the panel opens.
  useEffect(() => {
    // Smooth like the mockup, unless the person asked the system for less motion.
    const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: calm ? "auto" : "smooth" });
  }, [feed.items, state.text, open]);

  function send() {
    if (busy || !draft.trim()) return;
    void chat.ask(draft);
    setDraft("");
  }

  function hint() {
    void hints.requestHint(draft.trim());
    setDraft("");
  }

  // Only the newest test run offers "Get a hint": older failures may already be fixed.
  const latestTestsId = [...feed.items].reverse().find((item) => item.kind === "tests")?.id;
  const context = getContext();
  const watching = context?.fileName ?? (lastSaved ? baseName(lastSaved.path) : "");
  const status = phaseWord ?? (watching ? `watching ${watching}` : "waiting for a file");

  return (
    <>
      <div className="mb" ref={feedRef}>
        {feed.items.length === 0 && !chat.streaming && (
          <div className="m mempty">
            <p>I'm watching as you write. Ask about your code, or ask for a hint when a test fails.</p>
          </div>
        )}
        {feed.items.map((item) => (
          <FeedEntry key={item.id} item={item} now={now} visible={open} latest={item.id === latestTestsId} props={props} actions={{ hints, ideas }} />
        ))}
        {chat.streaming && (
          <div className="m">
            {state.text ? <MarkdownView text={state.text} /> : <span className="typing" aria-label="The mentor is answering"><i /><i /><i /></span>}
          </div>
        )}
      </div>
      <Composer
        inputRef={inputRef}
        draft={draft}
        onDraft={setDraft}
        onSend={send}
        onHint={hint}
        onStop={chat.answer.stop}
        onClose={onClose}
        includeTerminal={includeTerminal}
        onIncludeTerminal={setIncludeTerminal}
        status={status}
        busy={busy}
        streaming={chat.streaming}
        ready={!!models.choiceFor("mentor")}
      />
    </>
  );
}

/** The hooks a feed entry's buttons call. */
interface EntryActions {
  hints: ReturnType<typeof useHints>;
  ideas: ReturnType<typeof useIdeas>;
}

/** Draws one feed item with the right view, and connects its buttons. */
function FeedEntry(entry: { item: FeedItem; now: number; visible: boolean; latest: boolean; props: MentorSheetProps; actions: EntryActions }) {
  const { item, now, visible, latest, props, actions } = entry;
  switch (item.kind) {
    case "tests":
      return <TestsEvent item={item} now={now} onHint={latest ? () => void actions.hints.requestHint("") : undefined} />;
    case "milestone":
      return <MilestoneEvent item={item} now={now} visible={visible} />;
    case "you":
      return <YouBubble item={item} />;
    case "mentor":
      return <MentorText item={item} />;
    case "hint":
      return <HintCard item={item} onNext={() => actions.hints.nextHint(item.id)} onRetry={() => void actions.hints.requestHint("")} />;
    case "idea": {
      const { idea } = item;
      const { onReveal, onApply } = props;
      const done = () => actions.ideas.dismiss(item.id);
      return (
        <IdeaCard
          idea={idea}
          actions={{
            onReveal: onReveal && (() => onReveal(idea.path, idea.fromLine)),
            onRewrite: () => {
              done();
              onReveal?.(idea.path, idea.fromLine);
            },
            onApply: onApply && (() => {
              onApply(idea.path, idea.fromLine, idea.toLine, idea.newLines.join("\n"));
              done();
            }),
            onDismiss: done,
          }}
        />
      );
    }
  }
}
