/**
 * Project screen: the left rail (`.pjl` in the mockup's `#v-project`): the milestone road and
 * the project's facts, including its mode (Build or Learn), which can be switched here.
 * Display only; ProjectScreen.tsx passes everything in, and the switch calls `onSwitchMode`.
 */
import type { ChecksState } from "../../modules/checks";
import { Plan, currentMilestoneIndex, milestoneProgress } from "../../modules/project_space";
import { roadLine } from "./projectText";
import type { ProjectFacts } from "./useProjectFacts";

/** Props for ProjectRail. */
export interface ProjectRailProps {
  plan: Plan;
  checks: ChecksState;
  facts: ProjectFacts;
  /** Switches the project between Build and Learn. */
  onSwitchMode: () => void;
}

/** The milestone road and the facts list. */
export function ProjectRail({ plan, checks, facts, onSwitchMode }: ProjectRailProps) {
  const learning = plan.mode === "learn";
  return (
    <aside className="pjl">
      <p className="over">Milestones</p>
      <Road plan={plan} />
      <p className="over">Project</p>
      <dl className="facts">
        <dt>Mode</dt>
        <dd>
          <button
            className="pj-mode"
            onClick={onSwitchMode}
            title={learning ? "Switch to Build: direct answers, Apply, whole-line suggestions, tasks tick themselves" : "Switch to Learn: step-by-step hints, no finished code for your task"}
          >
            {learning ? "Learn" : "Build"}
          </button>
        </dd>
        <dt>Python</dt>
        <dd>{facts.python ?? "not set"}</dd>
        <dt>Files</dt>
        <dd>{facts.fileCount ?? "…"}</dd>
        <dt>Tests</dt>
        <dd>
          <TestsFact checks={checks} />
        </dd>
        <dt>Changes</dt>
        <dd>{changesFact(facts)}</dd>
        {facts.worked && (
          <>
            <dt>Time</dt>
            <dd>{facts.worked}</dd>
          </>
        )}
      </dl>
    </aside>
  );
}

/** The road: done milestones ticked, the current one with a progress ring (`--p`), later ones plain. */
function Road({ plan }: { plan: Plan }) {
  const current = currentMilestoneIndex(plan);
  return (
    <ol className="road">
      {plan.milestones.map((milestone, index) => {
        const progress = milestoneProgress(milestone);
        const isDone = progress === 1;
        const isCurrent = index === current && !isDone;
        return (
          <li key={milestone.id} className={isDone ? "done" : isCurrent ? "cur" : ""}>
            <span className="rd">{isCurrent && <i style={{ "--p": progress } as React.CSSProperties} />}</span>
            <div>
              <b>{milestone.name}</b>
              <small>{roadLine(milestone, isCurrent)}</small>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** "4 pass · 1 fails", "running…", or "not run". */
function TestsFact({ checks }: { checks: ChecksState }) {
  if (checks.running) return <>running…</>;
  const run = checks.tests;
  if (!run || run.passed + run.failed === 0) return <>not run</>;
  return (
    <>
      {run.passed > 0 && <span className="okc">{run.passed} pass</span>}
      {run.passed > 0 && run.failed > 0 && " · "}
      {run.failed > 0 && <span className="errc">{run.failed} {run.failed === 1 ? "fails" : "fail"}</span>}
    </>
  );
}

/** "3 not committed" or "all committed" (git reports no changes for a folder that is not a repository). */
function changesFact(facts: ProjectFacts): string {
  if (!facts.changes) return "…";
  return facts.changes.files === 0 ? "all committed" : `${facts.changes.files} not committed`;
}
