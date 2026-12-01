/**
 * `setup_check` module: the setup.py panel. Draws the lines typed so far with their caret,
 * margin notes, gutter bars, grey suggestions and the list, and keeps the newest in view.
 */
import { CSSProperties, useEffect, useRef } from "react";
import { highlight } from "./highlight";
import type { CodeLine, Note, NoteKey } from "./journeyTypes";
import { SuggestionList } from "./SuggestionList";
import type { Journey } from "./useJourney";

/** A line's gutter colour class, from its note. */
const GUTTER: Partial<Record<Note["state"], string>> = { ok: " gok", warn: " gwarn", bad: " gbad" };
/** What each offered key looks like. */
const KEY_CAPS: Record<NoteKey["key"], string> = { Tab: "Tab", Run: "⌘⏎", Explain: "⌥/" };

/** The code. Side effect: scrolls itself as lines arrive. */
export function CodePanel({ journey }: { journey: Journey }) {
  const { shown } = journey.typing;
  const scroller = useRef<HTMLDivElement>(null);
  const current = shown[shown.length - 1]?.line.id;
  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollTo({ top: box.scrollHeight });
  }, [shown.length, journey.sheet, journey.openList]);

  return (
    <div className="sc" ref={scroller}>
      <pre className="src" id="jsrc">
        {shown.map(({ line, text, typed, settled }) => {
          const note = settled ? line.note : typed && line.note ? { state: "chk" as const, text: line.checkingChips ? "" : "Checking…", chips: line.checkingChips } : undefined;
          const gutter = (settled && line.note && GUTTER[line.note.state]) || "";
          return (
            <div key={line.id} className={`${line.id === current ? "cur" : ""}${gutter}${line.yours ? " gyou" : ""}`}>
              <span className="tx"><Code text={text} />{line.id === current && !journey.finished && <span className="caret" />}</span>
              {settled && line.ghost && <span className="ghost">{line.ghost}</span>}
              {note && <MarginNote note={note} line={line} journey={journey} />}
              {typed && line.list && line.list === journey.openList && <List journey={journey} text={text} />}
              {journey.finished && line.note && !line.code.startsWith("#") && <span className="sw" style={{ width: `calc(${text.length}ch + 16px)` }} />}
            </div>
          );
        })}
      </pre>
      {journey.openList && <div style={{ height: 32 + journey.options.length * 36 }} />}
    </div>
  );
}

/** Coloured Python. */
function Code({ text }: { text: string }) {
  return <>{highlight(text).map((piece, i) => <span key={i} className={piece.kind}>{piece.text}</span>)}</>;
}

/** The open list, under the end of its line's text. */
function List({ journey, text }: { journey: Journey; text: string }) {
  return (
    <span style={{ "--sx": `min(calc(54px + ${text.length}ch), max(56px, 100vw - 820px))` } as CSSProperties}>
      <SuggestionList title={journey.openList === "python" ? "Install Python" : "Mentor size"} options={journey.options} selected={journey.selected} onChoose={(i) => void journey.choose(i)} />
    </span>
  );
}

/** What the check found, in plain words, with the keys it offers. */
function MarginNote({ note, line, journey }: { note: Note; line: CodeLine; journey: Journey }) {
  // A command must be readable in full before Tab runs it, so it wraps on rows of its own.
  const keys = note.keys?.map((key) => <KeyHint key={key.key} hint={key} line={line} journey={journey} />);
  const ownRow = note.keys?.some((key) => key.command) ?? false;
  return (
    <>
    <span className={`mn sn ${note.state}`}>
      {note.state === "dl" && <><span className="mbar"><b style={{ width: `${Math.round((note.progress ?? 0) * 100)}%` }} /></span><span className="pct">{note.progress == null ? "…" : `${Math.round(note.progress * 100)}%`}</span></>}
      {note.state !== "dl" && note.state !== "plain" && !note.chips && <i className="sd" />}
      {note.chips?.map((chip) => <span key={chip.label} className={`scan${chip.found === null ? "" : chip.found ? " yes" : " no"}`}><i />{chip.label}</span>)}
      {note.text}
      {note.code && <code>{note.code}</code>}
      {!ownRow && keys}
    </span>
    {ownRow && <span className="mn sn plain cmdrow">{keys}</span>}
    </>
  );
}

/** One key and its button; a click does exactly what the key does. */
function KeyHint({ hint, line, journey }: { hint: NoteKey; line: CodeLine; journey: Journey }) {
  const press = () => (hint.key === "Run" ? void journey.ask() : hint.key === "Explain" ? journey.explain() : journey.accept(line));
  return (
    <>
      <kbd>{KEY_CAPS[hint.key]}</kbd>{hint.label}
      {hint.command && <code>{hint.command}</code>}
      <button className={`mh${hint.key === "Explain" ? " q" : ""}`} onClick={press}>{hint.button}</button>
    </>
  );
}
