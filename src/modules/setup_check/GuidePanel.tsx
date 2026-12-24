/**
 * `setup_check` module: the panel on the right. Four stops whose rings fill with what checked
 * out, a Why? each, tips; and, once the Mentor is awake, its feed under them.
 */
import { CSSProperties, useEffect, useRef, useState } from "react";
import { MarkdownView } from "../mentor_chat";
import type { ModelSettingsHandle } from "../model_settings";
import { STOPS, tipsFor } from "./guideText";
import { Icon } from "../ui_kit";
import type { Journey } from "./useJourney";

/** The guide. Side effect: scrolls to the newest message. */
export function GuidePanel({ journey, models }: { journey: Journey; models: ModelSettingsHandle }) {
  const body = useRef<HTMLDivElement>(null);
  const { awake } = journey;
  const { feed } = journey.mentor;
  const length = feed.reduce((sum, message) => sum + message.text.length, 0);
  useEffect(() => {
    if (awake) body.current?.scrollTo({ top: body.current.scrollHeight });
  }, [awake, feed.length, length]);
  const call = models.choiceFor("mentor");
  const status = awake && call ? `${call.model} on ${call.endpoint.name}` : journey.facts.mentorRow.state === "ok" ? "Mentor asleep" : "Mentor asleep, no model yet";
  return (
    <aside className={`guide${awake ? " awake" : ""}`}>
      <div className="ghd"><Icon name="mentor" className="mico" /><b>{awake ? "Mentor" : "Guide"}</b><span className="mstat"><i />{status}</span></div>
      <div className="gbody" ref={body}>
        <ol className="jroad">{STOPS.map((_, i) => <StopItem key={i} index={i} journey={journey} />)}</ol>
        {awake && (
          <div className="jfeed">
            <div className="wake-line">Mentor is awake</div>
            {feed.map((message, i) =>
              message.from === "you" ? <div key={i} className="u you">{message.text}</div>
              : message.from === "event" ? <div key={i} className="ev">{message.text}</div>
              : <div key={i} className="m"><MarkdownView text={message.text} />{message.streaming && <span className="caret" />}</div>)}
          </div>
        )}
      </div>
    </aside>
  );
}

/** One stop on the road. */
function StopItem({ index, journey }: { index: number; journey: Journey }) {
  const [why, setWhy] = useState(false);
  const { state, progress } = journey;
  const stop = STOPS[index];
  const current = state.stop === index + 1;
  const done = progress[index] >= 1 && (state.stop > index + 1 || journey.finished || (current && journey.typing.idle));
  const passed = state.stop > index + 1;
  return (
    <li className={`${current ? "cur" : ""}${done ? " done" : ""}`}>
      <span className="jr" style={{ "--p": progress[index] } as CSSProperties}>
        <svg viewBox="0 0 24 24" aria-hidden><circle className="t" cx="12" cy="12" r="10" /><circle className="p" cx="12" cy="12" r="10" /></svg><i />
      </span>
      <div>
        <div className="hd"><small>0{index + 1}</small><b>{stop.name}</b><em>{done ? doneLabel(index, journey) : passed ? "to finish" : ""}</em></div>
        <div className="bd" inert={!current}><div>
          <p>{stop.text}</p>
          {tipsFor(index + 1, journey.facts, state, journey.memory).map((tip) => <p key={tip.text} className="tip">{tip.key && <kbd>{tip.key}</kbd>}<span>{tip.text}</span></p>)}
          <button className="jwhy" aria-expanded={why} onClick={() => setWhy(!why)}>Why?</button>
          <div className={`jwy${why ? " on" : ""}`}><p>{stop.why}</p></div>
        </div></div>
      </div>
    </li>
  );
}

/** The word after a finished stop. */
function doneLabel(index: number, { facts, state }: Journey): string {
  if (index === 0) return facts.tools?.pythonFound?.version ?? "";
  if (index === 3) return facts.mentorRow.state !== "ok" ? "later" : state.ask === "done" ? "awake" : "";
  return "ready";
}
