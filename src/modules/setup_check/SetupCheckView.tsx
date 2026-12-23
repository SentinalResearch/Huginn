/**
 * `setup_check` module: the Setup check screen, a first walk through the editor. It shows by
 * itself on the first launch (after a short arrival view), and Settings ▸ Setup check opens it
 * again at any time.
 *
 * A read-only setup.py writes itself, one line per thing Huginn needs, and each line checks
 * itself for real. A Fix is grey text that Tab accepts, with its exact command beside it, and
 * runs only then. Design: docs/design/setup-journey.html; styles: 15-setup-journey.css. What
 * happens is in useJourney.ts; this file only lays the pieces out. Used by App.tsx.
 */
import { useCallback, useState } from "react";
import { FileIcon, useConceptArt } from "../ui_kit";
import type { ModelSettingsHandle } from "../model_settings";
import { ArrivalView } from "./ArrivalView";
import { CodePanel } from "./CodePanel";
import { isFirstLaunch } from "./firstLaunch";
import { GuidePanel } from "./GuidePanel";
import { STOPS } from "./guideText";
import { HeaderSlots, JourneyHeader } from "./JourneyHeader";
import { FinishCard, StatusBar } from "./StatusBar";
import { TerminalSheet } from "./TerminalSheet";
import { Journey, useJourney } from "./useJourney";
import { useJourneyKeys } from "./useJourneyKeys";

/** The concept art's milestones: the four stops. */
const RING_NAMES = STOPS.map((stop) => stop.name);

/** Props for SetupCheckView. */
export interface SetupCheckViewProps {
  /** The open project's folder, or null: the project lines then wait for one. */
  projectRoot: string | null;
  /** The model settings (App.tsx holds them). */
  models: ModelSettingsHandle;
  /** True while this screen shows. */
  active: boolean;
  /** Leaves the Setup check (to the screen it was opened from). */
  onDone: () => void;
  /** The app's appearance, for the arrival's art. */
  theme?: "light" | "dark";
  /** Where in the app header to draw the progress and Skip; left out: not drawn. */
  headerSlots?: HeaderSlots;
}

/** The Setup check screen. Side effects: see useJourney.ts. */
export function SetupCheckView({ projectRoot, models, active, onDone, theme = "light", headerSlots }: SetupCheckViewProps) {
  const [arriving, setArriving] = useState(() => isFirstLaunch(localStorage));
  const walking = active && !arriving;
  const journey = useJourney(projectRoot, models, walking);
  useJourneyKeys(journey, walking, onDone);
  const canvas = useConceptArt(active && arriving, theme, RING_NAMES);
  const begin = useCallback(() => setArriving(false), []);
  return (
    <div className={`setupj${arriving ? "" : " insetup"}`}>
      {headerSlots && active && <JourneyHeader slots={headerSlots} journey={journey} arriving={arriving} onSkip={onDone} />}
      <div className="jart" aria-hidden><canvas ref={canvas} /><div className="veil" /></div>
      <ArrivalView on={arriving} onBegin={begin} onLater={onDone} />
      <section className={`view jsetup${arriving ? "" : " on"}`} inert={arriving}>
        <CodeSide journey={journey} onDone={onDone} />
        <GuidePanel journey={journey} models={models} />
      </section>
      {!arriving && <StatusBar journey={journey} />}
    </div>
  );
}

/** The editor side: the tab, the code, the terminal sheet, the Continue pill and the finish. */
function CodeSide({ journey, onDone }: { journey: Journey; onDone: () => void }) {
  const stop = STOPS[journey.state.stop - 1];
  return (
    <div className={`scode${journey.sheet ? " termon" : ""}`}>
      <div className="ftabs">
        <button className="on" tabIndex={-1}><FileIcon name="setup.py" />setup.py{!journey.finished && <i className="mod" />}</button>
        <span className="crumbs">Setup › setup.py › <b>{journey.finished ? "done" : stop.name.toLowerCase()}</b></span>
      </div>
      <CodePanel journey={journey} />
      <FinishCard journey={journey} onStart={onDone} />
      <TerminalSheet journey={journey} />
      {!journey.finished && <button className="gnext" onClick={journey.advance}>{stop.next} <i>→</i>{/* An open list has ⏎ to itself. */}{!journey.openList && <kbd>⏎</kbd>}</button>}
    </div>
  );
}
