/**
 * Screens: what every screen receives from App.tsx.
 *
 * FOUNDATION CONTRACT. Each screen lives in its own folder (start, plan, code, map, project, close)
 * and is drawn inside the stage under the header. Screens are kept mounted and shown with the
 * design's `.view.on` class, so state (an open terminal, a chat) survives switching screens.
 */
import type { ModelSettingsHandle } from "../modules/model_settings";
import type { Plan, PlanChange } from "../modules/project_space";
import type { ChecksState } from "../modules/checks";
import type { EditorSettings } from "../modules/editor";
import type { ShortcutBindings } from "../modules/keyboard";
import type { RecentProject } from "../shell/recentProjects";
import type { Screen } from "../shell/Header";

/** The open project. */
export interface Project {
  /** Absolute path of the project folder. */
  root: string;
  /** Folder name, shown in the header. */
  name: string;
}

/**
 * Something another screen wants the Code screen to show, so a link lands on its real
 * destination instead of just the Code screen. Paths are relative to the project folder.
 *
 * - `commit`: the Commit page.
 * - `test`: the failing test `name` in `file`: the file opens at the test's `def` line and the
 *   Terminal panel shows its Tests tab.
 * - `tests`: the Terminal panel's Tests tab.
 * - `file`: `path` opens, at `line` (1-based) when given.
 * - `mentor`: the Mentor panel opens with the cursor in its question box, holding `question`
 *   when given (not sent: the person reads it, edits it and sends it).
 */
export type CodeRequest =
  | { kind: "commit" }
  | { kind: "test"; file: string; name: string }
  | { kind: "tests" }
  | { kind: "file"; path: string; line?: number }
  | { kind: "mentor"; question?: string };

/** Props every screen gets. */
export interface ScreenProps {
  /** True when this screen is the one showing. Start animations only while active. */
  active: boolean;
  /** "light" or "dark", for the editor, terminal and the start art. */
  theme: "light" | "dark";
  project: Project | null;
  /** The project's plan, or null before planning. */
  plan: Plan | null;
  /**
   * Changes the plan and saves it to project.plan.json and PLAN.md. Pass the new plan, or a
   * function that makes it from the latest plan: use the function after any wait, so edits made
   * meanwhile (a ticked task) are not undone. A function is ignored while there is no plan.
   */
  onPlanChange: (change: PlanChange) => void;
  models: ModelSettingsHandle;
  checks: ChecksState;
  /** Moves to another screen. */
  navigate: (screen: Screen) => void;
  /** Moves to the Code screen and shows what `request` names there (see CodeRequest). */
  openInCode: (request: CodeRequest) => void;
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
  /** The latest `openInCode` request; a new `id` (Date.now()) asks for it to be shown. Null at first. */
  codeRequest: { request: CodeRequest; id: number } | null;
  /** Font size, tab size, word wrap and format on save, from Settings ▸ Editor. */
  editorSettings: EditorSettings;
  /** The keys of the Code screen's shortcuts, from Settings ▸ Keyboard shortcuts. */
  shortcuts: ShortcutBindings;
}

/** Extra props for the Close screen. */
export interface CloseScreenProps extends ScreenProps {
  /** Archives the project and returns to Start. */
  onCloseProject: () => void;
}
