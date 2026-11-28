/**
 * Screens: what every screen receives from App.tsx.
 *
 * FOUNDATION CONTRACT. Each screen lives in its own folder (start, plan, code, project, close)
 * and is drawn inside the stage under the header. Screens are kept mounted and shown with the
 * design's `.view.on` class, so state (an open terminal, a chat) survives switching screens.
 */
import type { ModelSettingsHandle } from "../modules/model_settings";
import type { Plan } from "../modules/project_space";
import type { ChecksState } from "../modules/checks";
import type { RecentProject } from "../shell/recentProjects";
import type { Screen } from "../shell/Header";

/** The open project. */
export interface Project {
  /** Absolute path of the project folder. */
  root: string;
  /** Folder name, shown in the header. */
  name: string;
}

/** Props every screen gets. */
export interface ScreenProps {
  /** True when this screen is the one showing. Start animations only while active. */
  active: boolean;
  /** "light" or "dark", for the editor, terminal and the start art. */
  theme: "light" | "dark";
  project: Project | null;
  /** The project's plan, or null before planning. */
  plan: Plan | null;
  /** Replaces the plan and saves it to project.plan.json and PLAN.md. */
  onPlanChange: (plan: Plan) => void;
  models: ModelSettingsHandle;
  checks: ChecksState;
  /** Moves to another screen. */
  navigate: (screen: Screen) => void;
}

/** Extra props for the Start screen. */
export interface StartScreenProps extends ScreenProps {
  recent: RecentProject[];
  /** Opens an existing project folder (then shows Code, or Plan if it has no plan yet). */
  onOpenProject: (root: string) => void;
  /** A new project folder was created; continue to planning. */
  onProjectCreated: (root: string) => void;
  /** Which corner choice to open, set by ⌘N / ⌘O; null for none. */
  initialChoice: "new" | "open" | null;
}

/** Extra props for the Code screen. */
export interface CodeScreenProps extends ScreenProps {
  /** Increases on each ⌘P (or a click on the header search): open quick open. */
  quickOpenSignal: number;
}

/** Extra props for the Close screen. */
export interface CloseScreenProps extends ScreenProps {
  /** Archives the project and returns to Start. */
  onCloseProject: () => void;
}
