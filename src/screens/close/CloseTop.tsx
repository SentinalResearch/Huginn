/**
 * Close screen: the top of the main column (`.pjtop`): overline, "You built <project>.", the
 * lead naming what was learned, the three actions (`.pjgo`) and "From your mentor".
 *
 * "Close project" closes at once when every final check passes; otherwise the first press asks
 * ("Close anyway?") and the second one closes, so unfinished work is never closed by accident.
 */
import { AskCloudButton } from "../../modules/model_settings";
import { useEffect, useState } from "react";
import type { WrapUpAnswer } from "./useWrapUp";
import { MarkedText } from "./MarkedText";
import { TitleText } from "../../modules/ui_kit";

/** Props for CloseTop. */
export interface CloseTopProps {
  overline: string;
  headline: string;
  lead: { sentence: string; concepts: string[] };
  allPassed: boolean;
  wrapUp: WrapUpAnswer;
  /** The line under the buttons after exporting ("Saved to …"), or "". */
  exportNote: string;
  onClose: () => void;
  onExport: () => void;
  onKeepWorking: () => void;
}

/** "a", "a and b", "a, b and c", each wrapped in <mark>. */
function MarkedList({ words }: { words: string[] }) {
  return (
    <>
      {words.map((word, index) => (
        <span key={word}>
          {index > 0 && (index === words.length - 1 ? " and " : ", ")}
          <mark>{word}</mark>
        </span>
      ))}
    </>
  );
}

/** The heading block and the mentor's brief. */
export function CloseTop(props: CloseTopProps) {
  const { lead, allPassed, onClose } = props;
  const [confirming, setConfirming] = useState(false);
  // Ask again on the next visit if the checks change.
  useEffect(() => setConfirming(false), [allPassed]);
  const close = () => (allPassed || confirming ? onClose() : setConfirming(true));
  return (
    <div className="pjtop">
      <div className="pjhead">
        <p className="over rise">{props.overline}</p>
        <h1 className="rise" style={{ "--i": 1 } as React.CSSProperties}><TitleText text={props.headline} /></h1>
        <p className="lead rise" style={{ "--i": 2 } as React.CSSProperties}>
          {lead.sentence}
          {lead.concepts.length > 0 && (
            <> You now use <MarkedList words={lead.concepts} />.</>
          )}
        </p>
        <div className="pjgo rise" style={{ "--i": 3 } as React.CSSProperties}>
          <button className="btn pri" onClick={close}>{confirming ? "Close anyway?" : "Close project"}</button>
          <button className="btn" onClick={props.onExport}>Export report</button>
          <button className="btn ghost" onClick={props.onKeepWorking}>Keep working</button>
        </div>
        {(props.exportNote || confirming) && (
          <p className="cl-note">{confirming ? "Some final checks have not passed. Press again to close it as it is." : props.exportNote}</p>
        )}
      </div>
      <div className="pjbrief rise" style={{ "--i": 3 } as React.CSSProperties}>
        <p className="over">From your mentor</p>
        <div className="brief">
          <WrapUpBrief answer={props.wrapUp} />
        </div>
      </div>
    </div>
  );
}

/** The brief, then the review's reasons; or a calm line while waiting. */
function WrapUpBrief({ answer }: { answer: WrapUpAnswer }) {
  if (answer.state === "no model") return <p className="cl-quiet">Choose a Mentor model in Settings (⌘,) for a final review.</p>;
  if (answer.state === "ask first") return <AskCloudButton label="Review the project" sends="your plan, test results and code" error={answer.error} onAsk={answer.ask} />;
  if (answer.state === "failed") return <p className="cl-quiet">The review did not come through. It tries again next time you open this page.</p>;
  if (answer.state !== "done") return <p className="cl-quiet cl-wait">The mentor is reviewing the project…</p>;
  const { brief, reasons, verdict } = answer.wrapUp;
  return (
    <>
      {brief && <MarkedText text={brief} />}
      {reasons.length > 0 && (
        <>
          <p className="cl-verdict">Review: {verdict}</p>
          <ul className="cl-reasons">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
