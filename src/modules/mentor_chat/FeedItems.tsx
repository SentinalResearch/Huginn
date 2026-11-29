/**
 * `mentor_chat` module: how each kind of feed item looks, with the mockup's exact markup
 * (docs/design/mentor-editor.html, `#mentor .mb`): `.ev` events with `.evi` icons, `.mini`
 * milestone ticks, `.u.you` bubbles with a `.ref` chip, `.m` mentor text, the `.hint` ladder
 * and the `.sug` "Another way" card. Display only: actions come in as callbacks.
 *
 * Used by MentorFeed.tsx.
 */
import { useEffect, useState } from "react";
import { HINT_STEPS } from "../prompts";
import type { HintItem, MentorItem, MilestoneItem, TestsItem, YouItem } from "./feed";
import { relativeTime } from "./feed";
import type { Idea } from "./ideas";
import { dedent } from "./ideas";
import { InlineText, MarkdownView } from "./MarkdownView";

/** The tick in a `.evi.ok` circle, as drawn in the mockup. */
function Tick() {
  return (
    <svg viewBox="0 0 10 10" aria-hidden>
      <path d="M2 5.2l2 2 4-4.4" />
    </svg>
  );
}

/** "pytest · 4 passed, 1 failed", with its time. Offers a hint when something failed. */
export function TestsEvent({ item, now, onHint }: { item: TestsItem; now: number; onHint?: () => void }) {
  const failed = item.failed > 0;
  const nothingRan = item.passed === 0 && !failed;
  return (
    <>
      <div className="ev">
        <span className={failed ? "evi bad" : "evi ok"}>{failed ? "!" : <Tick />}</span>
        <span>
          <b>pytest</b> ·{" "}
          {nothingRan ? "no tests found" : <span className="okc">{item.passed} passed</span>}
          {failed && (
            <>
              , <span className="badc">{item.failed} failed</span>
            </>
          )}
        </span>
        <small>{relativeTime(item.at, now)}</small>
      </div>
      {failed && onHint && (
        <div className="links ev-links">
          <button onClick={onHint}>Get a hint →</button>
        </div>
      )}
    </>
  );
}

/** Delay before the first tick fills, and between ticks, as in the mockup's playMentor(). */
const TICK_START_MS = 200;
const TICK_STEP_MS = 160;

/** True when the person asked the system for less motion. */
function prefersCalm(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * "Milestone N done · name" and its tasks as `.mini` ticks, which fill one by one the first
 * time the panel shows them (instantly with reduced motion).
 */
export function MilestoneEvent({ item, now, visible }: { item: MilestoneItem; now: number; visible: boolean }) {
  const [filled, setFilled] = useState(0);
  const count = item.tasks.length;
  // Starts filling once the panel is open; a later close and reopen keeps the ticks filled.
  useEffect(() => {
    if (!visible) return;
    if (prefersCalm()) return setFilled(count);
    const timers = Array.from({ length: count }, (_, i) =>
      setTimeout(() => setFilled((now) => Math.max(now, i + 1)), TICK_START_MS + i * TICK_STEP_MS),
    );
    return () => timers.forEach(clearTimeout);
  }, [visible, count]);

  return (
    <>
      <div className="ev">
        <span className="evi ok"><Tick /></span>
        <span>
          <b>Milestone {item.number} done</b> · {item.name}
        </span>
        <small>{relativeTime(item.at, now)}</small>
      </div>
      {item.tasks.length > 0 && (
        <ul className="mini">
          {item.tasks.map((task, i) => (
            <li key={i} className={i < filled ? "ok" : ""}>{task}</li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The person's question, with the file and line it was asked from. */
export function YouBubble({ item }: { item: YouItem }) {
  return (
    <div className="u you">
      {item.ref && <span className="ref">{item.ref}</span>}
      <span className="q">{item.text}</span>
    </div>
  );
}

/** A finished mentor answer. Thinking, if any, is one quiet folded line, never inline. */
export function MentorText({ item }: { item: MentorItem }) {
  return (
    <div className="m">
      {item.text && <MarkdownView text={item.text} />}
      {item.note && <p className="mquiet">{item.note}</p>}
      {item.reasoning && (
        <details className="mthink">
          <summary>How it thought</summary>
          <p>{item.reasoning}</p>
        </details>
      )}
    </div>
  );
}

/** The hint ladder: "Hint 2 of 4", the hints so far, and "Next hint →". */
export function HintCard({ item, onNext, onRetry }: { item: HintItem; onNext: () => void; onRetry: () => void }) {
  const total = item.hints.length || HINT_STEPS;
  return (
    <div className="hint rise">
      <div className="sh">
        <span>{item.status === "ready" ? `Hint ${item.shown} of ${total}` : "Hint"}</span>
        <span className="steps" aria-hidden>
          {Array.from({ length: total }, (_, i) => <i key={i} className={i < item.shown ? "on" : ""} />)}
        </span>
      </div>
      {item.status === "loading" && <p className="mquiet">Thinking of a first nudge…</p>}
      {item.status === "failed" && <p className="mquiet">{item.error}</p>}
      {item.hints.slice(0, item.shown).map((hint, i) => (
        <p key={i} className={i < item.shown - 1 ? "was" : ""}><InlineText text={hint} /></p>
      ))}
      {item.status === "ready" && item.shown < total && (
        <div className="links"><button onClick={onNext}>Next hint →</button></div>
      )}
      {item.status === "failed" && (
        <div className="links"><button onClick={onRetry}>Try again</button></div>
      )}
    </div>
  );
}

/** What the "Another way" card can do; each is optional so the card works with any host. */
export interface IdeaActions {
  onReveal?: () => void;
  onRewrite: () => void;
  onApply?: () => void;
  onDismiss: () => void;
}

/** The "Another way" card: where, the change as a diff, why, and what to do about it. */
export function IdeaCard({ idea, actions, stale = false }: { idea: Idea; actions: IdeaActions; stale?: boolean }) {
  // Dedent old and new together so the diff lines keep their relative indentation.
  const shown = dedent([...idea.oldLines, ...idea.newLines]);
  const oldShown = shown.slice(0, idea.oldLines.length);
  const newShown = shown.slice(idea.oldLines.length);
  const where = idea.functionName ? `${idea.functionName} · line ${idea.fromLine}` : `line ${idea.fromLine}`;
  return (
    <div className="sug rise">
      <div className="sh">
        <span>Another way</span>
        <button className="ln" onClick={actions.onReveal}>{where}</button>
      </div>
      <pre className="udiff">
        {oldShown.map((line, i) => <span key={`d${i}`} className="d">- {line}</span>)}
        {newShown.map((line, i) => <span key={`a${i}`} className="a">+ {line}</span>)}
      </pre>
      <p><InlineText text={idea.why} /></p>
      {stale && <p className="was">These lines changed after the save, so Apply would hit the wrong code. Rewrite it by hand, or save again for a fresh idea.</p>}
      <div className="links">
        <button className="pri" onClick={actions.onRewrite}>I'll rewrite it</button>
        {actions.onApply && <button onClick={actions.onApply}>Apply</button>}
        <button onClick={actions.onDismiss}>Not now</button>
      </div>
    </div>
  );
}
