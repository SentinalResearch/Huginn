/**
 * `setup_check` module: its part of the app header (progress, Skip for now, the sleeping Mentor
 * icon), drawn with React portals into the two slots App.tsx names, so this module does not
 * depend on the shell.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { STOPS } from "./guideText";
import { Icon } from "../ui_kit";
import type { Journey } from "./useJourney";

/** Ids of the header elements to draw into. */
export interface HeaderSlots {
  center: string;
  right: string;
}

/** Draws into the slots. `arriving` shows only the Mentor icon, as on the arrival view. */
export function JourneyHeader({ slots, journey, arriving, onSkip }: { slots: HeaderSlots; journey: Journey; arriving: boolean; onSkip: () => void }) {
  const [elements, setElements] = useState<(HTMLElement | null)[]>([null, null]);
  useEffect(() => setElements([document.getElementById(slots.center), document.getElementById(slots.right)]), [slots.center, slots.right]);
  const [center, right] = elements;
  const { state, progress, awake, finished } = journey;
  return (
    <>
      {center && !arriving && createPortal(
        <div className="where">
          <b>Setting up</b><span className="jst">{finished ? "Ready" : STOPS[state.stop - 1].name}</span>
          <span className="ms"><span className="segs">{progress.map((share, i) => <i key={i}><b style={{ width: `${share * 100}%` }} /></i>)}</span>{state.stop} of 4</span>
        </div>, center)}
      {right && createPortal(
        <>
          {!arriving && !finished && <><button className="ibtn skip" onClick={onSkip}>Skip for now</button><span className="hsep" /></>}
          <span className={`ibtn mic ${awake ? "wake" : "sleep"}`} title={awake ? "The Mentor is awake" : "Mentor: wakes once a model is ready"}><Icon name="mentor" className="mico" /><span className="pip" id="hpip" /></span>
        </>, right)}
    </>
  );
}
