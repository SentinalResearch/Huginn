/**
 * App shell: the header across the top, which changes per screen (mockup: "header as the app's
 * navigation and status", class `hd2`).
 *
 * Huginn's mark follows the traffic lights (drawn by macOS) on every screen. On Code this is the
 * only bar: there is no footer, so the header also says where you are and holds the panel buttons.
 *
 *   start    nothing else
 *   setup    the setup's progress in the middle and Skip on the right (drawn by setup_check)
 *   plan     project name · "Planning" · "Skip planning" (first plan), or [Plan | Code | Map | Project]
 *            once it has one. "Skip planning" is the way out when the Planner model is down or
 *            keeps failing: it goes to Code without a plan (planning is offered again next time).
 *   code     project ▾ · branch · [Plan | Code | Map | Project]   [ habits.py › streak  ⌘P ]   task · run/tests · panels
 *   map      project ▾ · [Plan | Code | Map | Project]   [ search ]   (how the code connects)
 *   project  project ▾ · [Plan | Code | Map | Project]   [ search ]
 *
 * Without a plan the nav leaves out Plan: [Code | Map | Project].
 *   close    project name
 *
 * A gear at the far right opens Settings (models, help level) on every screen but Settings
 * itself; the Mac menu bar's Huginn ▸ Settings… (⌘,) does the same (src-tauri/src/app_menu.rs).
 *
 * The code screen's own parts are drawn by the code screen with React portals, so this file stays
 * free of code-screen logic: the branch into `#hdr-git-slot`, the open file and function into the
 * search box (`#hdr-place-slot`), Run, tests and the panel buttons into `#hdr-code-slot`. The
 * current task and milestone segments are drawn here because they come from the plan.
 */
import { useEffect, useRef } from "react";
import { HuginnMark, Icon } from "../modules/ui_kit";

export type Screen = "start" | "plan" | "code" | "map" | "project" | "close" | "settings" | "setup";

/** Id of the element the code screen renders its header controls into. */
export const HEADER_CODE_SLOT = "hdr-code-slot";

/** Id of the element after the project's name; the code screen draws the git branch into it. */
export const HEADER_GIT_SLOT = "hdr-git-slot";

/** Id of the element inside the search box; the code screen says there which file and function is open. */
export const HEADER_PLACE_SLOT = "hdr-place-slot";

/** Id of the element in the header's middle; the Setup check draws its progress into it. */
export const HEADER_CENTER_SLOT = "hdr-center-slot";

export interface HeaderProps {
  screen: Screen;
  projectName: string;
  /** Progress of each milestone, 0 to 1, for the small segments. Empty when there is no plan. */
  milestones: number[];
  /** 1-based number of the current milestone, for "2 of 4". */
  currentMilestone: number;
  /** The task the person is on, e.g. "Check in a habit"; "" when there is none. */
  currentTask: string;
  /** True once the project has a plan: the nav then offers Plan, to go back and change it. */
  hasPlan: boolean;
  onNavigate: (screen: Screen) => void;
  /** The project name's ▾ button: switch project (goes back to Start). */
  onSwitchProject: () => void;
  /** The search box: quick open on the code screen. */
  onQuickOpen: () => void;
  /** The gear: opens Settings. */
  onOpenSettings: () => void;
}

/** The header's switch between the main screens, with and without a plan (no plan: no Plan tab). */
const NAV_WITH_PLAN = ["plan", "code", "map", "project"] as const;
const NAV_WITHOUT_PLAN = ["code", "map", "project"] as const;
/** What each switch tab says. */
const NAV_LABELS: Record<(typeof NAV_WITH_PLAN)[number], string> = { plan: "Plan", code: "Code", map: "Map", project: "Project" };

/** Fills each milestone segment from 0 to its progress, like the mockup's `fill()`, so changes animate. */
function useGrowingWidths(values: number[]) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const bars = ref.current?.querySelectorAll<HTMLElement>("b") ?? [];
    bars.forEach((bar, i) => {
      // Two frames: the first lays out at the old width, the second starts the transition.
      requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = `${Math.round((values[i] ?? 0) * 100)}%`)));
    });
  }, [values]);
  return ref;
}

export function Header(props: HeaderProps) {
  const { screen } = props;
  const afterPlanning = screen === "code" || screen === "map" || screen === "project";
  // The Plan | Code | Map | Project switch shows after planning, and on Plan itself once a plan exists
  // (coming back to change it). The very first planning shows only the "Planning" label.
  const showNav = afterPlanning || (screen === "plan" && props.hasPlan);
  const segsRef = useGrowingWidths(props.milestones);

  return (
    // data-tauri-drag-region: dragging empty parts of the header moves the window.
    <header className={`title hd2${screen === "start" ? " bare" : ""}`} data-tauri-drag-region>
      <div className="hl" data-tauri-drag-region>
        {/* Huginn's mark (with the name on Start), right after macOS's traffic lights, on every screen. */}
        <span className="hbrand" title="Huginn" data-tauri-drag-region>
          <HuginnMark />
          {screen === "start" && "Huginn"}
        </span>
        <div className="where" style={{ opacity: screen === "start" ? 0 : 1 }} data-tauri-drag-region>
          {/* No project open (e.g. Settings from Start): no switcher, rather than an empty one. */}
          {props.projectName ? (
            <button className="psw" title="Switch project" onClick={props.onSwitchProject}>
              <b>{props.projectName}</b>
              <Icon name="chevronDown" />
            </button>
          ) : (
            screen === "settings" && <b>Settings</b>
          )}
          <span id={HEADER_GIT_SLOT} style={{ display: "contents" }} />
          {screen === "plan" && !props.hasPlan && (
            <>
              <span className="hstage">Planning</span>
              <button className="hskip" title="Start coding without a plan" onClick={() => props.onNavigate("code")}>
                Skip planning
              </button>
            </>
          )}
          {showNav && (
            <nav className="hnav">
              {(props.hasPlan ? NAV_WITH_PLAN : NAV_WITHOUT_PLAN).map((target) => (
                <a
                  key={target}
                  href={`#${target}`}
                  className={screen === target ? "on" : ""}
                  onClick={(event) => {
                    event.preventDefault();
                    props.onNavigate(target);
                  }}
                >
                  {NAV_LABELS[target]}
                </a>
              ))}
            </nav>
          )}
        </div>
      </div>

      {afterPlanning ? (
        <button className="qs" title="Quick open (⌘P)" onClick={props.onQuickOpen}>
          <Icon name="search" />
          {/* The open file and function, or the hint while the code screen has nothing to say (:empty). */}
          <span className="qs-place" id={HEADER_PLACE_SLOT} />
          <span className="qs-hint">Search files, run a command, ask</span>
          <kbd>⌘P</kbd>
        </button>
      ) : (
        <div className="hcenter" id={HEADER_CENTER_SLOT} data-tauri-drag-region />
      )}

      <div className="tright">
        {screen === "code" && props.milestones.length > 0 && (
          <button className="ms" title={`Milestone ${props.currentMilestone} of ${props.milestones.length}${props.currentTask ? `: ${props.currentTask}` : ""} (Project, ⌘M)`} onClick={() => props.onNavigate("project")}>
            <span className="segs" ref={segsRef}>
              {props.milestones.map((_, i) => (
                <i key={i}>
                  <b />
                </i>
              ))}
            </span>
            <span className="ms-task">{props.currentTask || `${props.currentMilestone} of ${props.milestones.length}`}</span>
          </button>
        )}
        {/* The code screen renders Run, tests and the Mentor icon here. */}
        <div id={HEADER_CODE_SLOT} style={{ display: "contents" }} />
        {screen !== "settings" && (
          <button className="ibtn" title="Settings (⌘,)" aria-label="Settings" onClick={props.onOpenSettings}>
            <Icon name="settings" />
          </button>
        )}
      </div>
    </header>
  );
}
