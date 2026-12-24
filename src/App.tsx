/**
 * App shell: the window, its header, and the screens, following docs/design/mentor-editor.html.
 *
 *   ┌──────────────────────────────────────────────────────────────┐
 *   │ header (shell/Header.tsx): changes per screen                 │
 *   ├──────────────────────────────────────────────────────────────┤
 *   │ stage: one screen at a time                                   │
 *   │   start → plan → code ⇄ map ⇄ project → close                 │
 *   └──────────────────────────────────────────────────────────────┘
 *
 * This file holds no feature logic. It owns the top-level state every screen shares (which
 * screen shows, the open project and its plan, model settings, test results, appearance) and
 * passes it down. Screens never import each other: when one wants to show something on the
 * Code screen (a commit, a failing test, the Mentor), it calls `openInCode`, and App hands the
 * request to the Code screen (CodeRequest in screens/types.ts).
 *
 * The Setup check (modules/setup_check) shows on the first launch and from Settings.
 *
 * Global keys: ⌘M Code ⇄ Project, ⌘N new project, ⌘O open project, ⌘P quick open, ⌘= ⌘- ⌘0
 * zoom (shell/useZoom.ts). ⌘, (settings)
 * is the Mac menu's Huginn ▸ Settings… item, which sends the "open-settings" event.
 * Code-screen keys (⌘B, ⌘`, ⌘J, ⌘R, ⌘U) belong to the code screen.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { message } from "@tauri-apps/plugin-dialog";
import { EditorSettingsSection, monaco, useEditorSettings } from "./modules/editor";
import { chat, completeCode, ModelsView, useModelSettings } from "./modules/model_settings";
import { effectiveLevel, registerGhostText } from "./modules/ghost_text";
import {
  Plan,
  PlanChange,
  PlanUnreadableError,
  applyPlanChange,
  currentMilestoneIndex,
  isLearning,
  loadPlan,
  milestoneProgress, nextTask,
  savePlan,
  setBrokenPlanAside,
} from "./modules/project_space";
import { useChecks } from "./modules/checks";
import { gitEnsureRepo } from "./modules/git";
import { flushStateSaves, useSaveBeforeQuit, useWorkSession } from "./modules/sessions";
import { HEADER_CENTER_SLOT, HEADER_CODE_SLOT, Header, Screen } from "./shell/Header";
import { AppearanceSection } from "./shell/AppearanceSection";
import { SettingsPage } from "./shell/SettingsPage";
import { useAppearance } from "./shell/useAppearance";
import { useFullscreen } from "./shell/useFullscreen";
import { useZoom } from "./shell/useZoom";
import { ShortcutsSection, isRecordingShortcut, useShortcuts } from "./modules/keyboard";
import { RecentProject, addRecent, loadRecent, saveRecent } from "./shell/recentProjects";
import { StartScreen } from "./screens/start";
import { PlanScreen } from "./screens/plan";
import { CodeScreen } from "./screens/code";
import { ProjectScreen } from "./screens/project";
import { CloseScreen } from "./screens/close";
import { MapScreen } from "./screens/map";
import { rememberSuggestion } from "./modules/code_map";
import { SetupCheckSection, SetupCheckView, isFirstLaunch, markSetupSeen } from "./modules/setup_check";
import type { CodeRequest, Project, ScreenProps } from "./screens/types";

/** Token limit for a line of code from ghost text. */
const COMPLETION_TOKENS = 64;
/** Options for ghost-text hints: one short line, never any thinking (it must be quick). */
const HINT_OPTIONS = { maxTokens: 60, temperature: 0.2, reasoningEffort: "none" };

/** Where the Setup check draws its part of the header. */
const SETUP_HEADER_SLOTS = { center: HEADER_CENTER_SLOT, right: HEADER_CODE_SLOT };

/** The folder name at the end of a path. */
function folderName(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed.slice(trimmed.lastIndexOf("/") + 1);
}

/**
 * Loads a project's plan. A plan file that can't be read is moved aside under a dated name, and
 * the person is told, before the project opens without a plan. Without this the Plan screen
 * would start fresh and its first save would replace the damaged file, and with it the plan.
 * Rejects (so the project does not open) when the damaged file can't be moved aside.
 * Side effects: may rename a file in the project and show a dialog.
 */
async function loadPlanSafely(root: string): Promise<Plan | null> {
  try {
    return await loadPlan(root);
  } catch (error) {
    if (!(error instanceof PlanUnreadableError)) throw error;
    const keptAs = await setBrokenPlanAside(root, new Date());
    await message(`project.plan.json could not be read, so Huginn kept it as ${keptAs} and you can plan again.`, {
      title: "The plan file is damaged",
      kind: "warning",
    }).catch(() => undefined);
    return null;
  }
}

export default function App() {
  const { mode, setMode, theme } = useAppearance();
  // No room for the window buttons in full screen, where macOS hides them.
  useFullscreen();
  const models = useModelSettings();
  // Font size, tab size, word wrap, zoom and format on save, shared by Settings and the Code screen.
  const editorSettings = useEditorSettings();
  const updateEditorSettings = editorSettings.update;
  const setZoom = useCallback((zoom: number) => updateEditorSettings({ zoom }), [updateEditorSettings]);
  useZoom(editorSettings.settings.zoom, setZoom);
  // The Code screen's shortcut keys, changed on Settings ▸ Keyboard shortcuts.
  const shortcuts = useShortcuts();
  // The very first launch opens the Setup check; after that the app starts on Start.
  const [screen, setScreen] = useState<Screen>(() => (isFirstLaunch(localStorage) ? "setup" : "start"));
  // Where Settings returns to when closed.
  const [beforeSettings, setBeforeSettings] = useState<Screen>("start");
  const [project, setProject] = useState<Project | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [recent, setRecent] = useState<RecentProject[]>(loadRecent);
  const [startChoice, setStartChoice] = useState<"new" | "open" | null>(null);
  const [quickOpenSignal, setQuickOpenSignal] = useState(0);
  // What another screen last asked the Code screen to show (a commit, a failing test, the Mentor).
  const [codeRequest, setCodeRequest] = useState<{ request: CodeRequest; id: number } | null>(null);
  const checks = useChecks(project?.root ?? null);
  // Logs work time while a project is open (Project page "Time", Close page "sessions").
  useWorkSession(project?.root ?? null);
  // Writes the chats' and tabs' waiting saves before the app quits.
  useSaveBeforeQuit();

  // Ghost text reads the newest model settings and plan through these refs (it is registered once).
  const modelsRef = useRef(models);
  modelsRef.current = models;
  const planRef = useRef(plan);
  planRef.current = plan;
  const projectRef = useRef(project);
  projectRef.current = project;
  useEffect(() => {
    const completions = () => {
      const choice = modelsRef.current.choiceFor("completions");
      if (!choice) throw new Error("No Completions model chosen");
      return choice;
    };
    const registration = registerGhostText(monaco, {
      // Learn mode (on the plan) turns "Full line" into "Hint": the person writes the code.
      getLevel: () => effectiveLevel(modelsRef.current.settings.helpLevel, isLearning(planRef.current)),
      complete: async (prefix, suffix) => {
        const { endpoint, model } = completions();
        return (await completeCode(endpoint, model, prefix, suffix, COMPLETION_TOKENS)).text;
      },
      ask: async (messages) => {
        const { endpoint, model } = completions();
        return (await chat(endpoint, model, messages, HINT_OPTIONS)).text;
      },
      // Accepted suggestions are remembered per project, for the Map's "you vs suggested".
      onAccept: (path, fullLine, suggested) => {
        const root = projectRef.current?.root;
        if (root && path.startsWith(root + "/")) rememberSuggestion(localStorage, root, path.slice(root.length + 1), fullLine, suggested);
      },
    });
    return () => registration.dispose();
  }, []);

  /** Shows a screen. Settings remembers where to come back to. */
  const navigate = useCallback(
    (next: Screen) => {
      // Settings and the Setup check both return where they were opened from.
      const isPage = (name: Screen) => name === "settings" || name === "setup";
      if (isPage(next) && !isPage(screen)) setBeforeSettings(screen);
      setScreen(next);
    },
    [screen],
  );

  /** Shows the Code screen and hands it `request` (see CodeRequest in screens/types.ts). */
  const openInCode = useCallback(
    (request: CodeRequest) => {
      setCodeRequest({ request, id: Date.now() });
      navigate("code");
    },
    [navigate],
  );

  // Counts project openings. Opening waits on git and the disk, so a slow first choice could
  // finish after a quicker second one and open the project the person moved away from.
  const openingCount = useRef(0);

  /**
   * Makes `root` the open project and loads its plan. Remembers it in Recent. If another project
   * is opened before this one has finished loading, this one gives way.
   */
  const openProject = useCallback(async (root: string, then?: Screen) => {
    const opening = ++openingCount.current;
    // The open project's waiting saves (chat, tabs) are written before another one opens.
    await flushStateSaves();
    // Every project uses git (commits are checkpoints; markers, gutter and Commit page need it).
    // Starts it for a folder that has none; a failure only means fewer git features, so it's logged.
    await gitEnsureRepo(root)
      .then((result) => result.note && console.info(result.note))
      .catch((error) => console.warn("Could not start git:", error));
    let loaded: Plan | null;
    try {
      loaded = await loadPlanSafely(root);
    } catch (error) {
      // Opening anyway could save a new plan over the damaged one, so the project stays closed.
      void message(`Huginn could not open this project's plan: ${error}`, { title: "That didn't work", kind: "error" });
      return;
    }
    if (opening !== openingCount.current) return; // The person chose another project meanwhile.
    setProject({ root, name: folderName(root) });
    planRef.current = loaded; // So a plan change right away applies to this project's plan.
    setPlan(loaded);
    setRecent((list) => {
      const updated = addRecent(list, root, Date.now());
      saveRecent(updated);
      return updated;
    });
    setScreen(then ?? (loaded ? "code" : "plan"));
  }, []);

  /**
   * Changes the plan (a whole plan, or a function of the latest one) and saves it into the
   * project folder. `planRef` is updated at once, so two changes in a row both apply even before
   * React has drawn the first one.
   */
  const changePlan = useCallback(
    (change: PlanChange) => {
      const next = applyPlanChange(planRef.current, change);
      if (!next) return;
      planRef.current = next;
      setPlan(next);
      if (project) savePlan(project.root, next).catch((error) => console.error("Could not save the plan:", error));
    },
    [project],
  );

  // Global keys. Capture phase, so they work even while Monaco has the keyboard.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Settings is recording a new shortcut: the key is for it, not for us.
      if (!(event.metaKey || event.ctrlKey) || isRecordingShortcut()) return;
      const key = event.key.toLowerCase();
      const handled = (() => {
        if (key === "m" && project) return navigate(screen === "project" ? "code" : "project"), true;
        if (key === "n" || key === "o") {
          // Clear first, then set on the next frame, so pressing the same key again still
          // reaches the Start screen as a change and reopens the panel.
          setStartChoice(null);
          requestAnimationFrame(() => setStartChoice(key === "n" ? "new" : "open"));
          navigate("start");
          return true;
        }
        if (key === "p" && project) return navigate("code"), setQuickOpenSignal((n) => n + 1), true;
        return false;
      })();
      if (handled) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [project, screen, beforeSettings, navigate]);

  /** Opens Settings, or closes it when it is already showing (⌘, again). */
  const toggleSettings = useCallback(() => navigate(screen === "settings" ? beforeSettings : "settings"), [navigate, screen, beforeSettings]);

  // The Mac menu's Settings… item (⌘,), from src-tauri/src/app_menu.rs. Outside Tauri: nothing.
  useEffect(() => {
    const stop = listen("open-settings", toggleSettings);
    return () => {
      stop.then((unlisten) => unlisten()).catch(() => undefined);
    };
  }, [toggleSettings]);

  const milestones = useMemo(() => plan?.milestones.map(milestoneProgress) ?? [], [plan]);
  const shared: Omit<ScreenProps, "active"> = { theme, project, plan, onPlanChange: changePlan, models, checks, navigate, openInCode };

  return (
    <div className="win" id="win">
      <Header
        screen={screen}
        projectName={project?.name ?? ""}
        milestones={milestones}
        currentMilestone={plan ? currentMilestoneIndex(plan) + 1 : 0}
        currentTask={(plan && nextTask(plan)?.title) ?? ""}
        hasPlan={!!plan && plan.milestones.length > 0}
        onNavigate={navigate}
        onSwitchProject={() => navigate("start")}
        onOpenSettings={toggleSettings}
        onQuickOpen={() => {
          navigate("code");
          setQuickOpenSignal((n) => n + 1);
        }}
      />
      <main className="stage">
        <StartScreen
          {...shared}
          active={screen === "start"}
          recent={recent}
          initialChoice={startChoice}
          onOpenProject={(root) => openProject(root)}
          onProjectCreated={(root) => openProject(root, "plan")}
        />
        <PlanScreen {...shared} active={screen === "plan"} />
        <CodeScreen {...shared} active={screen === "code"} quickOpenSignal={quickOpenSignal} codeRequest={codeRequest} editorSettings={editorSettings.settings} shortcuts={shortcuts.bindings} />
        <MapScreen {...shared} active={screen === "map"} />
        <ProjectScreen {...shared} active={screen === "project"} />
        <CloseScreen
          {...shared}
          active={screen === "close"}
          onCloseProject={() => {
            void flushStateSaves();
            setProject(null);
            setPlan(null);
            navigate("start");
          }}
        />
        {screen === "setup" && (
          <section className="view on" id="v-setup">
            <SetupCheckView
              projectRoot={project?.root ?? null}
              models={models}
              active
              theme={theme}
              headerSlots={SETUP_HEADER_SLOTS}
              onDone={() => {
                markSetupSeen(localStorage);
                navigate(beforeSettings);
              }}
            />
          </section>
        )}
        {screen === "settings" && (
          <section className="view on" id="v-settings">
            <SettingsPage
              onDone={() => navigate(beforeSettings)}
              parts={[
                { id: "appearance", label: "Appearance", about: "Light, dark or automatic", content: <AppearanceSection mode={mode} onMode={setMode} /> },
                { id: "editor", label: "Editor", about: "Font, tabs, wrap, zoom", content: <EditorSettingsSection handle={editorSettings} /> },
                { id: "keys", label: "Keyboard shortcuts", about: "See and change the keys", content: <ShortcutsSection handle={shortcuts} /> },
                { id: "models", label: "Models", about: "Servers, roles, ghost text", content: <ModelsView handle={models} /> },
                { id: "setup", label: "Setup check", about: "Python, tools and models", content: <SetupCheckSection onOpen={() => navigate("setup")} /> },
              ]}
            />
          </section>
        )}
      </main>
    </div>
  );
}
