/**
 * Screen: Project. Where the project stands, full screen: the milestone road and facts on the
 * left, and one wide main column with the status, the mentor's brief, what needs the person,
 * the whole project's done / missing split, the current milestone's tasks, notes and activity.
 * Clicking a task opens its ticket.
 *
 * Matches the mockup's `#v-project` (docs/design/mentor-editor.html): `.pj` with `.pjl`
 * (ProjectRail.tsx) and `.pjc` (ProjectTop, NeedsYou, StandSection, TaskList, ProjectSide), plus
 * the `.sheet.ticket` (TicketSheet.tsx). Everything is real data: the plan (project_space), the
 * test results and problems (`checks` prop), git changes and the project config
 * (useProjectFacts.ts), and a brief from the Mentor model (useCachedAnswer.ts + brief.ts).
 *
 * Changes the person makes here (tick a task, tick a step, add a task, edit notes, open a task
 * in code) go through planEdit.ts and `onPlanChange`, which saves project.plan.json and PLAN.md.
 * Each change is passed as a function of the latest plan, so a change that finishes later (a
 * task the model is still mapping) never undoes one made meanwhile (a task ticked while waiting).
 *
 * In Build mode the page also ticks tasks by itself: after each test run, a task whose named
 * tests all start passing is marked done (autoDone.ts). The screen stays mounted, so this runs
 * whichever screen is showing.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TestRun } from "../../modules/checks";
import { chat } from "../../modules/model_settings";
import { Plan, currentMilestoneIndex, nextTask } from "../../modules/project_space";
import { NEW_TASK_SCHEMA } from "../../modules/prompts";
import type { ScreenProps } from "../types";
import { briefFacts, briefPrompt } from "./brief";
import { NeedsYou } from "./NeedsYou";
import { NeedAction, needsYou } from "./needs";
import { askAboutTask } from "./ticket";
import { tasksFinishedByTests } from "./autoDone";
import { newTaskPrompt, parseTaskReply, plainTask } from "./newTask";
import { addTaskToMilestone, setStepsDone, startTask, toggleTaskDone } from "./planEdit";
import { ProjectRail } from "./ProjectRail";
import { ProjectSide } from "./ProjectSide";
import { learnedChips, planActivity, standing } from "./projectText";
import { ProjectTop } from "./ProjectTop";
import { StandSection } from "./StandSection";
import { TaskList } from "./TaskList";
import { TicketSheet } from "./TicketSheet";
import { useCachedAnswer } from "./useCachedAnswer";
import { useProjectFacts } from "./useProjectFacts";
import "./project.css";
import { TitleText } from "../../modules/ui_kit";

/** The brief is short and quick: thinking off, a small token budget (60 words is about 80 tokens). */
const BRIEF_OPTIONS = { reasoningEffort: "none", maxTokens: 240 };
/** Mapping a sentence to a task: thinking off too, so the new task appears in seconds. */
const NEW_TASK_OPTIONS = { reasoningEffort: "none", maxTokens: 700, temperature: 0.2, jsonSchema: NEW_TASK_SCHEMA };

/**
 * Build mode's automatic ticks: after each new test run, marks done the tasks whose named tests
 * just started passing (rules in autoDone.ts), applied to the latest plan.
 * Side effect: plan changes through `onPlanChange` (which saves the plan).
 */
function useTasksDoneByTests(plan: Plan | null, tests: TestRun | null, onPlanChange: ScreenProps["onPlanChange"]) {
  const previous = useRef<TestRun | null>(null);
  const planNow = useRef(plan);
  planNow.current = plan;
  useEffect(() => {
    if (!tests || tests === previous.current) return;
    const before = previous.current;
    previous.current = tests;
    // Most runs finish nothing: then the plan is not touched (and not saved again).
    if (!planNow.current || tasksFinishedByTests(planNow.current, before, tests).length === 0) return;
    onPlanChange((latest) => tasksFinishedByTests(latest, before, tests).reduce((next, taskId) => toggleTaskDone(next, taskId, new Date()), latest));
    // Keyed by the run: a new onPlanChange function each render must not tick again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tests]);
}

/** The Project screen. Props: see ScreenProps in ../types.ts. */
export function ProjectScreen({ active, project, plan, onPlanChange, models, checks, navigate, openInCode }: ScreenProps) {
  const facts = useProjectFacts(project?.root ?? null, active);
  const [ticketId, setTicketId] = useState<string | null>(null);
  // Counts visits, so the page's `.rise` entrance plays each time it is shown (it stays mounted).
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    if (active) setVisit((n) => n + 1);
    else setTicketId(null);
  }, [active]);

  useTasksDoneByTests(plan, checks.tests, onPlanChange);

  // Wait for the disk facts, so the first brief is not asked for with "unknown" and then again.
  const factsText = plan && facts.ready ? briefFacts(plan, checks.tests, facts.changes) : null;
  const brief = useCachedAnswer(models, "mentor", factsText, () => briefPrompt(factsText ?? ""), BRIEF_OPTIONS, active && plan !== null);

  /** Saves a change made from this page, applied to the latest plan. */
  const change = useCallback((edit: (plan: Plan) => Plan) => onPlanChange(edit), [onPlanChange]);

  // The open project, read after the model answers: a task mapped for one project must not be
  // added to another that was opened meanwhile.
  const projectRoot = useRef(project?.root);
  projectRoot.current = project?.root;

  /** Asks the model to map a sentence into a task, then adds it to the milestone that was current. */
  const addFromSentence = useCallback(
    async (sentence: string) => {
      if (!plan) return;
      const root = project?.root;
      const milestone = plan.milestones[currentMilestoneIndex(plan)];
      const call = models.choiceFor("mentor") ?? models.choiceFor("planner");
      let draft = plainTask(sentence);
      if (call) {
        const messages = newTaskPrompt(plan, milestone?.name ?? "", sentence);
        const reply = await chat(call.endpoint, call.model, messages, { ...call.options, ...NEW_TASK_OPTIONS }).catch(() => null);
        draft = (reply && parseTaskReply(reply.text, sentence)) ?? draft;
      }
      if (projectRoot.current !== root) return;
      // Applied to the plan as it is now: anything ticked while the model worked stays ticked.
      onPlanChange((latest) => addTaskToMilestone(latest, milestone?.id, draft, new Date()));
    },
    [plan, project?.root, models, onPlanChange],
  );

  const closeTicket = useCallback(() => setTicketId(null), []);
  const memo = useMemo(
    () => (plan ? { standing: standing(plan, checks.tests), learned: learnedChips(plan), activity: planActivity(plan, new Date()) } : null),
    [plan, checks.tests],
  );

  if (!project || !plan || !memo) return <EmptyProject active={active} hasProject={project !== null} onPlan={() => navigate(project ? "plan" : "start")} />;

  const milestone = plan.milestones[currentMilestoneIndex(plan)];
  /** What a "Needs you" link does: a ticket opens here; the rest go to their place on the Code screen. */
  const onNeed = (action: NeedAction) => (action.kind === "ticket" ? setTicketId(action.taskId) : openInCode(action.request));

  return (
    <section className={`view${active ? " on" : ""}`} id="v-project" aria-hidden={!active}>
      <div className="pj" key={visit}>
        <ProjectRail plan={plan} checks={checks} facts={facts} onSwitchMode={() => change((latest) => ({ ...latest, mode: latest.mode === "learn" ? "build" : "learn" }))} />
        <main className="pjc">
          <ProjectTop projectName={project.name} plan={plan} checks={checks} brief={brief} onContinue={() => navigate("code")} onWrapUp={() => navigate("close")} />
          <NeedsYou items={needsYou(checks.tests, facts.changes, checks.problems, plan)} onAction={onNeed} />
          <StandSection standing={memo.standing} />
          <div className="pjgrid">
            <div>
              {milestone ? (
                <TaskList
                  milestone={milestone}
                  nextId={nextTask(plan)?.id ?? null}
                  onOpen={setTicketId}
                  onToggleDone={(id) => change((p) => toggleTaskDone(p, id, new Date()))}
                  onAdd={addFromSentence}
                />
              ) : (
                <p className="pj-quiet">The plan has no milestones yet. Add them on the Plan screen.</p>
              )}
            </div>
            <ProjectSide notes={plan.notes} onNotes={(notes) => change((p) => ({ ...p, notes }))} learned={memo.learned} activity={memo.activity} />
          </div>
        </main>
      </div>
      {active && (
        <TicketSheet
          taskId={ticketId}
          plan={plan}
          tests={checks.tests}
          added={facts.added}
          onClose={closeTicket}
          onSteps={(id, count) => change((p) => setStepsDone(p, id, count, new Date()))}
          onAsk={(id) => {
            setTicketId(null);
            openInCode({ kind: "mentor", question: askAboutTask(plan, id) });
          }}
          onOpenInCode={(id) => {
            change((p) => startTask(p, id, new Date()));
            setTicketId(null);
            navigate("code");
          }}
        />
      )}
    </section>
  );
}

/** The calm page before there is a project or a plan, pointing to where to start. */
function EmptyProject({ active, hasProject, onPlan }: { active: boolean; hasProject: boolean; onPlan: () => void }) {
  return (
    <section className={`view${active ? " on" : ""}`} id="v-project" aria-hidden={!active}>
      <div className="pj-empty">
        <p className="over rise">Project</p>
        <h1 className="rise" style={{ "--i": 1 } as React.CSSProperties}><TitleText text={hasProject ? "No plan yet" : "No project open"} /></h1>
        <p className="lead rise" style={{ "--i": 2 } as React.CSSProperties}>
          {hasProject
            ? "Once you and the planner agree on milestones, this page shows where the project stands."
            : "Open or start a project, and this page shows its milestones, tasks and notes."}
        </p>
        <div className="rise" style={{ "--i": 3 } as React.CSSProperties}>
          <button className="btn pri" onClick={onPlan}>{hasProject ? "Plan it →" : "Go to start →"}</button>
        </div>
      </div>
    </section>
  );
}
