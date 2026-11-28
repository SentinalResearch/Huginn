/**
 * Project screen: a task's ticket (`.sheet.ticket` with its `.scrim`), as in the mockup.
 *
 * Header (id, title, status, milestone), the flow (Open → Done), and two columns: What, Done
 * when, the mentor's steps (tickable), then Files, Connected tasks and what it teaches. The
 * footer asks the mentor or opens the task in code. Esc or a click on the scrim closes it.
 *
 * The sheet is drawn into the window element (`#win`, rendered by App.tsx) with a portal, like
 * the mockup where tickets sit over the whole window rather than inside the scrolling page.
 * What each part says comes from ticket.ts; this file only draws it.
 */
import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { TestRun } from "../../modules/checks";
import type { Plan } from "../../modules/project_space";
import { findTask } from "./planEdit";
import { AddedLines, FLOW_STAGES, STATUS_LABEL, connectedTasks, doneWhenLines, fileLines, flowClasses, stepLines, stepsAfterClick } from "./ticket";
import { TicketSide } from "./TicketSide";

/** The id of the window element the sheet is drawn into (App.tsx renders `<div id="win">`). */
const WINDOW_ID = "win";

/** Props for TicketSheet. */
export interface TicketSheetProps {
  /** The task shown, or null when the ticket is closed. */
  taskId: string | null;
  plan: Plan;
  tests: TestRun | null;
  added: AddedLines;
  onClose: () => void;
  /** A step was clicked: save this many ticked steps. */
  onSteps: (taskId: string, stepsDone: number) => void;
  onAsk: (taskId: string) => void;
  onOpenInCode: (taskId: string) => void;
}

/** The ticket sheet and its scrim, drawn over the window. */
export function TicketSheet(props: TicketSheetProps) {
  const { taskId, onClose } = props;
  const open = taskId !== null;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const host = document.getElementById(WINDOW_ID);
  const layer = (
    <>
      <div className={`scrim${open ? " on" : ""}`} onClick={onClose} aria-hidden="true" />
      <div className={`sheet ticket${open ? " on" : ""}`} role="dialog" aria-label="Ticket" aria-hidden={!open}>
        {open && <TicketBody {...props} taskId={taskId} />}
      </div>
    </>
  );
  return host ? createPortal(layer, host) : layer;
}

/** Everything inside the sheet, for one task. */
function TicketBody({ taskId, plan, tests, added, onClose, onSteps, onAsk, onOpenInCode }: TicketSheetProps & { taskId: string }) {
  const place = findTask(plan, taskId);
  if (!place) return null;
  const { task, milestoneIndex } = place;
  const milestone = plan.milestones[milestoneIndex];
  const flow = flowClasses(task);
  return (
    <>
      <div className="tkh">
        <span className="tkid">{task.id}</span>
        <b>{task.title}</b>
        <span className="tkst">{STATUS_LABEL[task.status]}</span>
        <span className="muted">{milestone.name} · M{milestoneIndex + 1}</span>
        <button className="tib" onClick={onClose} aria-label="Close">
          <svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
        </button>
      </div>
      <ol className="flow">
        {FLOW_STAGES.map((stage, index) => (
          <li key={stage.name} className={flow[index] || undefined}>
            <i />
            {stage.name}
            <small>{index === 0 && task.tag ? "the mentor found it" : stage.about}</small>
          </li>
        ))}
      </ol>
      <div className="tkb">
        <div className="tkm">
          <p className="over">What</p>
          <p className="tkw">{task.what || "No description yet."}</p>
          <p className="over">Done when</p>
          <ul className="dw">
            {doneWhenLines(task, tests).map((line) => (
              <li key={line.text} className={line.state || undefined}>
                {line.text}
                {line.note && <small>{line.note}</small>}
              </li>
            ))}
            {task.doneWhen.length === 0 && <li>It works the way the title says.</li>}
          </ul>
          <p className="over">Steps the mentor suggests</p>
          <ol className="stp">
            {stepLines(task).map((step, index) => {
              // A finished task shows every step ticked; there is nothing left to tick.
              const tick = () => task.status !== "done" && onSteps(task.id, stepsAfterClick(task, index));
              return (
                <li
                  key={index}
                  className={`${step.state} pj-step`.trim()}
                  role="button"
                  tabIndex={0}
                  aria-pressed={step.state === "ok"}
                  onClick={tick}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      tick();
                    }
                  }}
                >
                  <span>{step.text}</span>
                </li>
              );
            })}
          </ol>
          {task.steps.length === 0 && <p className="pj-quiet">No steps yet. Ask the mentor to break it down.</p>}
        </div>
        <TicketSide plan={plan} task={task} files={fileLines(task, tests, added)} links={connectedTasks(plan, task.id)} />
      </div>
      <div className="tkf">
        <span className="muted">{task.tag ? "Added by the mentor" : "From your plan"} · {task.files.length} {task.files.length === 1 ? "file" : "files"}</span>
        <button className="btn ghost" onClick={() => onAsk(task.id)}>Ask the mentor</button>
        <button className="btn pri" onClick={() => onOpenInCode(task.id)}>Open in code →</button>
      </div>
    </>
  );
}
