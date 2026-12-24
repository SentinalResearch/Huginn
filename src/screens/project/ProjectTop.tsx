/**
 * Project screen: the top of the main column (`.pjtop`): overline, serif status sentence, lead,
 * the Continue button (or, once every milestone is done, "Wrap up the project", which opens the
 * Close page), and "From your mentor" (`.pjbrief`). Display only; the brief's answer
 * comes from ProjectScreen.tsx (useCachedAnswer + brief.ts).
 */
import { AskCloudButton } from "../../modules/model_settings";
import type { ChecksState } from "../../modules/checks";
import { Plan, nextTask } from "../../modules/project_space";
import { BRIEF_WORDS, briefSegments, clipWords } from "./brief";
import { allMilestonesDone, headline, lead, overline } from "./projectText";
import type { CachedAnswer } from "./useCachedAnswer";
import { TitleText } from "../../modules/ui_kit";

/** Props for ProjectTop. */
export interface ProjectTopProps {
  projectName: string;
  plan: Plan;
  checks: ChecksState;
  brief: CachedAnswer;
  /** Goes to the Code screen. */
  onContinue: () => void;
  /** Goes to the Close page (the wrap-up). Offered first once every milestone is done. */
  onWrapUp: () => void;
}

/** The status block and the mentor's brief, side by side. */
export function ProjectTop({ projectName, plan, checks, brief, onContinue, onWrapUp }: ProjectTopProps) {
  const next = nextTask(plan);
  // The lead says "The wrap-up page is ready when you are", so the button must take them there.
  const finished = allMilestonesDone(plan);
  return (
    <div className="pjtop">
      <div className="pjhead">
        <p className="over rise">{overline(projectName, plan)}</p>
        <h1 className="rise" style={{ "--i": 1 } as React.CSSProperties}><TitleText text={headline(plan)} /></h1>
        <p className="lead rise" style={{ "--i": 2 } as React.CSSProperties}>{lead(plan, checks.tests)}</p>
        <div className="pjgo rise" style={{ "--i": 3 } as React.CSSProperties}>
          {finished ? (
            <>
              <button className="btn pri" onClick={onWrapUp}>Wrap up the project →</button>
              <button className="btn ghost" onClick={onContinue}>Back to code</button>
            </>
          ) : (
            <button className="btn pri" onClick={onContinue}>{next ? `Continue: ${next.title} →` : "Back to code →"}</button>
          )}
          <span className="kb">⌘M back to code</span>
        </div>
      </div>
      <div className="pjbrief rise" style={{ "--i": 2 } as React.CSSProperties}>
        <p className="over">From your mentor</p>
        <div className="brief">
          <BriefBody brief={brief} />
        </div>
      </div>
    </div>
  );
}

/** The brief's text, or a calm line while it is written or when no model is set. */
function BriefBody({ brief }: { brief: CachedAnswer }) {
  if (brief.state === "no-model") return <p className="pj-quiet">Choose a Mentor model in Settings (⌘,) and it will write a short brief here.</p>;
  if (brief.state === "ask-first") return <AskCloudButton label="Write a brief" sends="a summary of your plan and test results" error={brief.error} onAsk={brief.ask} />;
  if (brief.state === "failed") return <p className="pj-quiet">The mentor could not be reached. It will try again next time you open this page.</p>;
  if (brief.state !== "done") return <p className="pj-quiet pj-wait">The mentor is reading the project…</p>;
  return <MarkedText text={clipWords(brief.text, BRIEF_WORDS)} />;
}

/** One paragraph with ==marks== drawn as <mark> and `code` as <code>. */
export function MarkedText({ text }: { text: string }) {
  return (
    <p>
      {briefSegments(text).map((segment, index) =>
        segment.kind === "mark" ? <mark key={index}>{segment.text}</mark> : segment.kind === "code" ? <code key={index}>{segment.text}</code> : segment.text,
      )}
    </p>
  );
}
