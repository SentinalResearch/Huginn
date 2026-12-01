/**
 * `setup_check` module: the sheet that slides up under the code. "Setup" shows each Fix's exact
 * command and what it printed; "Downloads" shows the models coming in, with Stop.
 */
import { useEffect, useRef } from "react";
import { formatMillis, pullFraction, pullLabel } from "../model_settings";
import type { ModelStep } from "./useGetModels";
import type { Journey } from "./useJourney";

/** The sheet. Side effect: keeps the newest output in view. */
export function TerminalSheet({ journey }: { journey: Journey }) {
  const { sheet, runs, getModels } = journey;
  const output = useRef<HTMLPreElement>(null);
  useEffect(() => {
    output.current?.scrollTo({ top: output.current.scrollHeight });
  }, [runs]);
  const downloads = sheet === "downloads";
  return (
    <section className={`jterm${sheet ? " on" : ""}`} aria-label="Terminal" inert={!sheet}>
      <div className="th">
        <div className="ttabs">
          <button className={downloads ? "" : "on"} onClick={() => journey.setSheet("setup")}>Setup</button>
          <button className={downloads ? "on" : ""} onClick={() => journey.setSheet("downloads")}>Downloads <em>{getModels.steps.length || ""}</em></button>
        </div>
        <span className="r">{downloads ? "through your own Ollama · Stop any time" : "runs only what you accept"}</span>
      </div>
      {downloads ? (
        <ul className="dl">{getModels.steps.map((step) => <Download key={step.role} step={step} onStop={getModels.stop} />)}</ul>
      ) : (
        <pre ref={output}>
          {runs.map((run, i) => (
            <span key={i}>
              {run.command && <span className="ln"><span className="pr">$</span> {run.command}</span>}
              {run.lines.map((text, at) => <span key={at} className="ln">{text}</span>)}
              {run.output === null ? <span className="ln dim">Running…</span> : <span className="ln" style={run.ok ? undefined : { color: "var(--err)" }}>{run.output}</span>}
            </span>
          ))}
        </pre>
      )}
    </section>
  );
}

/** One model coming in. */
function Download({ step, onStop }: { step: ModelStep; onStop: () => void }) {
  const role = step.role === "completions" ? "Completions" : "Mentor";
  const timed = step.millis === undefined ? "" : ` · answered in ${formatMillis(step.millis)}`;
  const words = { waiting: "waiting", pulling: pullLabel(step.pull), have: `Downloaded · ready for ${role}${timed}`, failed: step.error ?? "failed", stopped: "stopped" }[step.state];
  const share = step.state === "have" ? 1 : (pullFraction(step.pull) ?? 0);
  return (
    <li className={step.state === "have" ? "done" : ""}>
      <b>{step.model}</b>
      <small>{words}{step.state === "pulling" && <> <button className="stop" onClick={onStop}>Stop</button></>}</small>
      <span className="prog"><b style={{ width: `${Math.round(share * 100)}%` }} /></span>
    </li>
  );
}
