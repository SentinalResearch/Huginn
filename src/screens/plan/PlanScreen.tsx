/**
 * Screen: Plan. Chat with the planner on the left; the plan draws itself on the right.
 *
 * Matches the mockup's `#v-plan` (docs/design/mentor-editor.html): `.plan2` with `.pchat`
 * (PlanChat.tsx) and `.pcanvas` (PlanCanvas.tsx). Instead of the mockup's scripted demo, the
 * conversation is real (usePlanner.ts): each message gets a streamed reply and a plan as JSON,
 * which is merged into the plan so far (project_space's `mergeDraft`) and drawn with the
 * mockup's timings (useDrawing.ts). "Start coding →" saves the plan through `onPlanChange`
 * (App saves project.plan.json and PLAN.md), creates the missing files (startCoding.ts) and
 * moves to the Code screen.
 *
 * The draft plan and conversation live here, in memory, while the project is open. A project
 * that already has a plan opens with it fully drawn (no replay) and a short invitation to change it.
 * When the saved plan changes on another screen (a task ticked) while the draft holds an unsaved
 * revision, the two are merged (project_space's `rebaseDraft`) instead of the revision being lost.
 * An unsaved draft is also kept in the session store with the conversation, so a relaunch brings
 * back the drawn plan, not only the chat about it (savedDraft.ts).
 */
import { useEffect, useRef, useState } from "react";
import { readFile } from "../../modules/files";
import { DEFAULT_MODE, Plan, PlanDraft, ProjectMode, hasUnsavedChanges, mergeDraft, rebaseDraft } from "../../modules/project_space";
import type { ScreenProps } from "../types";
import { PlanCanvas } from "./PlanCanvas";
import { PlanChat } from "./PlanChat";
import { setUpFiles } from "./startCoding";
import { draftToRestore, draftToStore } from "./savedDraft";
import { metaLine, noteText, rememberPlan, pythonVersionFrom, tildePath } from "./text";
import { useDrawing } from "./useDrawing";
import { LINES, ThreadItem, usePlanner } from "./usePlanner";
import { STATE_KEYS, loadState, saveStateSoon } from "../../modules/sessions";
import "./plan-screen.css";

/** The composer's choices, stored on the plan: the mode (Build or Learn) and starter files. */
type Toggles = Pick<Plan, "mode" | "starterFiles">;

/** The project settings file another screen writes; we read the Python version from it. */
const PROJECT_SETTINGS = ".learneditor.json";

/** The Plan screen. Props: see ScreenProps in ../types.ts. */
export function PlanScreen({ active, project, plan, onPlanChange, models, navigate }: ScreenProps) {
  const [draft, setDraft] = useState<Plan | null>(null);
  const [toggles, setToggles] = useState<Toggles>({ mode: DEFAULT_MODE, starterFiles: false });
  const [python, setPython] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // True while the saved conversation is loading, so the empty thread isn't saved over it.
  const [restoring, setRestoring] = useState(false);
  const drawing = useDrawing();
  // Refs hold the latest values for callbacks that finish after newer renders.
  const draftNow = useRef<Plan | null>(null);
  const togglesNow = useRef(toggles);
  togglesNow.current = toggles;
  // The plans before the planner's latest changes, newest last, for "Undo this change". In memory only.
  const [undoPlans, setUndoPlans] = useState<Plan[]>([]);
  const sessionRoot = useRef<string | null>(null); // Which project the conversation belongs to.
  const adopted = useRef<Plan | null>(null); // The last plan taken from (or given to) App.

  /** Replaces the draft plan; the ref is set at once so a second reply merges onto this one. */
  const replaceDraft = (next: Plan | null) => {
    draftNow.current = next;
    setDraft(next);
  };

  /** Forgets the plans that Undo could go back to. */
  const clearUndo = () => setUndoPlans([]);

  /** A usable plan arrived from the planner: merge it into the plan so far and draw the difference. */
  const onDraft = (incoming: PlanDraft) => {
    if (!project) return;
    const previous = draftNow.current;
    const idea = planner.items.find((item) => item.kind === "u")?.text ?? "";
    const next = { ...mergeDraft(previous, incoming, { idea, rootName: project.name, now: new Date() }), ...togglesNow.current };
    replaceDraft(next);
    if (previous) setUndoPlans((plans) => rememberPlan(plans, previous));
    drawing.draw(previous, next, () => planner.note(noteText(next, previous)));
  };

  const planner = usePlanner({ models, currentPlan: () => draftNow.current, onDraft });

  /** Goes back to the plan before the planner's latest change; pressing it again goes further back. */
  const undoChange = () => {
    const before = undoPlans[undoPlans.length - 1];
    if (!before) return;
    setUndoPlans(undoPlans.slice(0, -1));
    const restored = { ...before, ...togglesNow.current };
    replaceDraft(restored);
    drawing.show(restored);
    planner.note("Change undone");
  };

  /** Takes a plan from App (an existing plan, or one changed on another screen) and shows it drawn. */
  const adopt = (from: Plan | null) => {
    adopted.current = from;
    clearUndo();
    replaceDraft(from);
    if (from) setToggles({ mode: from.mode, starterFiles: from.starterFiles });
    drawing.show(from);
  };

  /** Shows a draft brought back from the session store, fully drawn, with its toggles. */
  const showRestoredDraft = (restored: Plan) => {
    replaceDraft(restored);
    // A draft stored before modes existed has none: it gets the default.
    setToggles({ mode: restored.mode ?? DEFAULT_MODE, starterFiles: restored.starterFiles });
    drawing.show(restored);
  };

  /**
   * The saved plan changed on another screen. An unsaved revision is kept, with the other
   * screen's edits merged in; with nothing unsaved, the new plan is simply taken.
   */
  const followSavedPlan = (latest: Plan) => {
    const base = adopted.current;
    const current = draftNow.current;
    if (!base || !current || !hasUnsavedChanges(current, base)) return adopt(latest);
    adopted.current = latest;
    // The plans to go back to get the other screen's progress too, so Undo never unticks a task.
    setUndoPlans((plans) => plans.map((earlier) => rebaseDraft(earlier, base, latest)));
    const merged = rebaseDraft(current, base, latest);
    replaceDraft(merged);
    drawing.show(merged);
  };

  // When the screen shows: start a new conversation for a newly opened project, or pick up a
  // plan another screen changed. Runs only on these changes, not on every render, on purpose.
  useEffect(() => {
    if (!active || !project) return;
    if (sessionRoot.current !== project.root) {
      const root = project.root;
      sessionRoot.current = root;
      planner.reset();
      adopt(plan);
      // Bring back this project's planning conversation and unsaved draft from the session store,
      // if there are any; otherwise start with the opening (or "here is your plan") line.
      setRestoring(true);
      Promise.all([loadState<ThreadItem[]>(root, STATE_KEYS.planner), loadState<unknown>(root, STATE_KEYS.planDraft)]).then(([saved, savedDraft]) => {
        if (sessionRoot.current !== root) return;
        if (Array.isArray(saved) && saved.length) planner.restore(saved);
        else planner.say(plan ? LINES.revisit : LINES.opening);
        const draftBack = draftToRestore(savedDraft, plan);
        if (draftBack) showRestoredDraft(draftBack);
        setRestoring(false);
      });
    } else if (plan && plan !== adopted.current) {
      followSavedPlan(plan);
    }
  }, [active, project?.root, plan]); // eslint-disable-line react-hooks/exhaustive-deps

  // Remember the unsaved draft (or that there is none) after every change, once restoring is done.
  useEffect(() => {
    if (project && !restoring && sessionRoot.current === project.root) {
      saveStateSoon(project.root, STATE_KEYS.planDraft, draftToStore(draft, adopted.current));
    }
  }, [draft, restoring, project?.root]); // eslint-disable-line react-hooks/exhaustive-deps

  // Remember the planning conversation for this project after every change.
  useEffect(() => {
    if (project && !restoring && planner.items.length && sessionRoot.current === project.root) {
      saveStateSoon(project.root, STATE_KEYS.planner, planner.items);
    }
  }, [planner.items, restoring, project?.root]); // eslint-disable-line react-hooks/exhaustive-deps

  // The Python version for the meta line, from the project settings file if there is one.
  useEffect(() => {
    if (!active || !project) return;
    let current = true;
    readFile(`${project.root.replace(/\/+$/, "")}/${PROJECT_SETTINGS}`)
      .then(pythonVersionFrom, () => null)
      .then((version) => current && setPython(version));
    return () => {
      current = false;
    };
  }, [active, project?.root]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Changes the composer's choices, on the draft too, so the plan carries them. */
  const choose = (changes: Partial<Toggles>) => {
    const next = { ...toggles, ...changes };
    setToggles(next);
    if (draftNow.current) replaceDraft({ ...draftNow.current, ...next });
  };

  /** Saves the plan, creates the missing files, and opens the Code screen. */
  const startCoding = async () => {
    const current = draftNow.current;
    if (!current || !project || starting) return;
    const final = { ...current, ...toggles };
    setStarting(true);
    adopted.current = final; // So the plan coming back from App isn't mistaken for an outside change.
    onPlanChange(final);
    saveStateSoon(project.root, STATE_KEYS.planDraft, null); // Saved now: nothing unsaved to bring back.
    const call = models.choiceFor("planner") ?? models.choiceFor("completions");
    const result = await setUpFiles(project.root, final, call, () => {});
    if (result.created.length) planner.note(`Created ${result.created.length} file${result.created.length === 1 ? "" : "s"}`);
    if (result.skipped.length) planner.say(`I left ${result.skipped.join(", ")} for you to create when you get there.`);
    setStarting(false);
    navigate("code");
  };

  const hasPlan = draft !== null && draft.milestones.length > 0;
  // Coming back to a saved plan: the button saves the changes, or just returns if nothing changed.
  // (`plan` is the saved plan from App; `draft` is what's drawn now.)
  // Compared by content: the drawn draft and the saved plan are often equal but separate objects.
  const changed = plan !== null && JSON.stringify({ ...draft, ...toggles }) !== JSON.stringify(plan);
  const startLabel = plan ? (changed ? "Save changes, back to code" : "Back to code") : undefined;
  const status = planner.busy || (hasPlan && !drawing.state.ready) ? "drawing" : hasPlan ? "ready" : "listening";
  return (
    <section className={`view${active ? " on" : ""}`} id="v-plan" aria-hidden={!active}>
      <div className="plan2">
        <PlanChat
          path={project ? tildePath(project.root) : ""}
          call={models.choiceFor("planner")}
          items={planner.items}
          pending={planner.pending}
          busy={planner.busy}
          suggestions={draft?.suggestions ?? []}
          suggestionsOn={drawing.state.suggest && !planner.busy}
          mode={toggles.mode}
          onMode={(mode: ProjectMode) => choose({ mode })}
          starterFiles={toggles.starterFiles}
          onToggleStarterFiles={() => choose({ starterFiles: !toggles.starterFiles })}
          onSend={planner.send}
          onUndo={undoPlans.length && !planner.busy ? undoChange : null}
        />
        <PlanCanvas
          plan={hasPlan ? draft : null}
          drawing={drawing.state}
          status={status}
          meta={draft ? metaLine(draft, python) : ""}
          starting={starting}
          onStart={startCoding}
          startLabel={startLabel}
        />
      </div>
    </section>
  );
}
