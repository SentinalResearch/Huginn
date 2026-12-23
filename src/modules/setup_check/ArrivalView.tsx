/**
 * `setup_check` module: the first thing a new person sees, laid out like the Start screen:
 * begin the setup, or look around first. Only on the first launch (firstLaunch.ts).
 */
import { CSSProperties, useEffect } from "react";
import { STOPS } from "./guideText";
import { TitleText, HuginnMark } from "../ui_kit";

const order = (i: number) => ({ "--i": i }) as CSSProperties;

/** The arrival view. While `on`, ⏎ begins and esc looks around. */
export function ArrivalView({ on, onBegin, onLater }: { on: boolean; onBegin: () => void; onLater: () => void }) {
  useEffect(() => {
    if (!on) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const onControl = event.target instanceof Element && event.target.closest("button,a") !== null;
      if (event.key === "Enter" && !onControl) event.preventDefault(), onBegin();
      if (event.key === "Escape") event.preventDefault(), onLater();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, onBegin, onLater]);
  return (
    <section className={`view${on ? " on" : ""}`} inert={!on}>
      <div className="jhello">
        <div className="rise"><HuginnMark /></div>
        <h1 className="rise" style={order(1)}><TitleText text="Welcome to Huginn" /></h1>
        <p className="lead rise" style={order(2)}>Before your first program, let’s set up your workshop.<br />You learn the editor on the way.</p>
        <ol className="route rise" style={order(3)}>
          {STOPS.map((stop, i) => <li key={stop.name} style={order(i)}><b>0{i + 1}</b><span>{stop.name}</span></li>)}
        </ol>
      </div>
      <div className="jcorner">
        <div className="pick rise" style={order(4)}>
          <button className="opt" onClick={onBegin}><b>Begin setup</b><span>Four short stops. Nothing installs until you say so.</span><kbd>⏎</kbd></button>
          <button className="opt quiet" onClick={onLater}><b>Look around first</b><span>Settings ▸ Setup check brings you back here.</span><kbd>esc</kbd></button>
        </div>
      </div>
    </section>
  );
}
