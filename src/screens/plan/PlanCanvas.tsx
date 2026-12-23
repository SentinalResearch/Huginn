/**
 * Plan screen: the right column (`.pcanvas`): the plan drawing itself. The live status, the
 * title, the meta line, the milestone spine, the layout tree and "Start coding →".
 *
 * Markup and class names follow the mockup's `#v-plan .pcanvas` (docs/design/mentor-editor.html).
 * What is visible comes from `drawing` (drawSchedule.ts), so parts appear in the mockup's order.
 * Display only: PlanScreen.tsx passes everything in.
 */
import type { Milestone, Plan } from "../../modules/project_space";
import { DrawState, milestoneKey } from "./drawSchedule";
import { markSegments } from "./text";
import { TitleText } from "../../modules/ui_kit";

/** Props for PlanCanvas. */
export interface PlanCanvasProps {
  /** The plan being drawn, or null before there is one. */
  plan: Plan | null;
  drawing: DrawState;
  /** "listening", "drawing" or "ready", shown next to "The plan". */
  status: string;
  /** The meta line ("4 milestones · about 6 sessions · Python 3.12"). */
  meta: string;
  /** True while files are being set up. */
  starting: boolean;
  onStart: () => void;
  /** The button's words; "Start coding" when omitted. Coming back to a plan, it says "Save changes" or "Back to code". */
  startLabel?: string;
}

/** The title's placeholder until the plan has a title (from the mockup). */
const PLACEHOLDER = "Your plan will draw itself here as we talk.";

/** One milestone on the spine. `number` counts from 1. */
function MilestoneItem({ milestone, number, set }: { milestone: Milestone; number: number; set: boolean }) {
  return (
    <li className={set ? "set" : ""}>
      <span className="ring"></span>
      <span className="num">{String(number).padStart(2, "0")}</span>
      <b>{milestone.name}</b>
      {milestone.learn && (
        <small>
          You'll learn: {markSegments(milestone.learn, milestone.learnMarks ?? []).map((s, i) => (s.marked ? <mark key={i}>{s.text}</mark> : s.text))}
        </small>
      )}
      {milestone.files.length > 0 && <em>{milestone.files.join(", ")}</em>}
    </li>
  );
}

/**
 * One layout line. The project folder (first line) is bold; tree glyphs are faint, as in the
 * mockup's `<span>├</span> main.py`.
 */
function TreeLine({ line }: { line: string }) {
  const match = /^([│├└ ]*[├└]) (.*)$/.exec(line);
  if (!match) return <div><b>{line}</b></div>;
  return (
    <div>
      <span>{match[1]}</span> {match[2]}
    </div>
  );
}

/** The right column of the Plan screen. */
export function PlanCanvas({ plan, drawing, status, meta, starting, onStart, startLabel }: PlanCanvasProps) {
  const milestones = plan?.milestones ?? [];
  const lines = (plan?.layout ?? []).filter((line) => drawing.lines.includes(line));
  const startOn = !!plan && drawing.ready;
  return (
    <div className="pcanvas">
      <div className="phead">
        <p className="over">
          The plan <span className="live">{status}</span>
        </p>
        <h2 className={drawing.titleEmpty ? "empty" : ""}>{drawing.titleEmpty ? PLACEHOLDER : <TitleText text={drawing.title} />}</h2>
        <p className="pmeta">{drawing.meta ? meta : ""}</p>
      </div>
      <div className="pbody">
        <ol className="spine">
          {milestones.map((m, index) => {
            const key = milestoneKey(m);
            return drawing.shown.includes(key) && <MilestoneItem key={key} milestone={m} number={index + 1} set={drawing.set.includes(key)} />;
          })}
        </ol>
        <div className="playout">
          <p className="over">{drawing.layoutLabel ? "Layout" : ""}</p>
          <div className="ptree">
            {/* Keyed by text (plus a count for repeats), so lines kept through a revision don't animate again. */}
            {lines.map((line, index) => (
              <TreeLine key={`${line}#${lines.slice(0, index).filter((l) => l === line).length}`} line={line} />
            ))}
          </div>
        </div>
      </div>
      <button
        className={`tact pstart${startOn ? " on" : ""}`}
        onClick={onStart}
        disabled={!startOn || starting}
        aria-busy={starting}
        aria-hidden={!startOn}
        tabIndex={startOn ? 0 : -1}
      >
        {startLabel ?? "Start coding"} <i>→</i>
      </button>
    </div>
  );
}
