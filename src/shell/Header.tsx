/**
 * App shell: the header across the top, which changes per screen (mockup: "header as the app's
 * navigation and status", class `hd2`).
 *
 * The app's name, "Huginn", follows the traffic lights (drawn by macOS) on every screen.
 *
 *   start    nothing else
 *   setup    the setup's progress in the middle and Skip on the right (drawn by setup_check)
 *   plan     project name · "Planning" · "Skip planning" (first plan), or [Plan | Code | Map | Project]
 *            once it has one. "Skip planning" is the way out when the Planner model is down or
 *            keeps failing: it goes to Code without a plan (planning is offered again next time).
 *   code     project ▾ · [Plan | Code | Map | Project]   [ Search files, run a command, ask ⌘P ]   milestones · run/tests · mentor
 *   map      project ▾ · [Plan | Code | Map | Project]   [ search ]   (how the code connects)
 *   project  project ▾ · [Plan | Code | Map | Project]   [ search ]
 *
 * Without a plan the nav leaves out Plan: [Code | Map | Project].
 *   close    project name
 *
 * A gear at the far right opens Settings (models, help level) on every screen but Settings
 * itself; the Mac menu bar's Huginn ▸ Settings… (⌘,) does the same (src-tauri/src/app_menu.rs).
 *
 * The code screen's own controls (Run, tests count, Mentor icon and its note) are drawn by the
 * code screen into the slot `#hdr-code-slot` with a React portal, so this file stays free of
 * code-screen logic. The milestone segments are drawn here because they come from the plan.
 */
import { useEffect, useRef } from "react";

export type Screen = "start" | "plan" | "code" | "map" | "project" | "close" | "settings" | "setup";

/** Id of the element the code screen renders its header controls into. */
export const HEADER_CODE_SLOT = "hdr-code-slot";

/** Id of the element in the header's middle; the Setup check draws its progress into it. */
export const HEADER_CENTER_SLOT = "hdr-center-slot";

export interface HeaderProps {
  screen: Screen;
  projectName: string;
  /** Progress of each milestone, 0 to 1, for the small segments. Empty when there is no plan. */
  milestones: number[];
  /** 1-based number of the current milestone, for "2 of 4". */
  currentMilestone: number;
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
        {/* The app's name, right after macOS's traffic lights, on every screen. */}
        <span className="hbrand" data-tauri-drag-region>Huginn</span>
        <div className="where" style={{ opacity: screen === "start" ? 0 : 1 }} data-tauri-drag-region>
          {/* No project open (e.g. Settings from Start): no switcher, rather than an empty one. */}
          {props.projectName ? (
            <button className="psw" title="Switch project" onClick={props.onSwitchProject}>
              <b>{props.projectName}</b>
              <svg viewBox="0 0 16 16" aria-hidden>
                <path d="M5 6.5l3 3 3-3" />
              </svg>
            </button>
          ) : (
            screen === "settings" && <b>Settings</b>
          )}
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
          <svg viewBox="0 0 16 16" aria-hidden>
            <circle cx="7" cy="7" r="4.25" />
            <path d="M10.2 10.2L13 13" />
          </svg>
          <span>Search files, run a command, ask</span>
          <kbd>⌘P</kbd>
        </button>
      ) : (
        <div className="hcenter" id={HEADER_CENTER_SLOT} data-tauri-drag-region />
      )}

      <div className="tright">
        {screen === "code" && props.milestones.length > 0 && (
          <button className="ms" title="Project (⌘M)" onClick={() => props.onNavigate("project")}>
            <span className="segs" ref={segsRef}>
              {props.milestones.map((_, i) => (
                <i key={i}>
                  <b />
                </i>
              ))}
            </span>
            {props.currentMilestone} of {props.milestones.length}
          </button>
        )}
        {/* The code screen renders Run, tests and the Mentor icon here. */}
        <div id={HEADER_CODE_SLOT} style={{ display: "contents" }} />
        {screen !== "settings" && (
          <button className="ibtn" title="Settings (⌘,)" aria-label="Settings" onClick={props.onOpenSettings}>
            {/* A plain gear: a circle in a ring of eight short teeth. */}
            <svg viewBox="0 0 16 16" aria-hidden>
              <circle cx="8" cy="8" r="2.25" />
              <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.6 3.6l1.05 1.05M11.35 11.35l1.05 1.05M3.6 12.4l1.05-1.05M11.35 4.65l1.05-1.05" />
              <circle cx="8" cy="8" r="4.25" />
            </svg>
          </button>
        )}
      </div>
    </header>
  );
}
