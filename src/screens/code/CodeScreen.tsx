/**
 * Screen: Code, where people spend most of their time (mockup `#v-code` in
 * docs/design/mentor-editor.html). A full-width editor with panels docked around it:
 *
 *   ┌ header: project ▾ ⎇ main ·3 | Plan Code … [ habits.py › streak ⌘P ] task | ▶ Run 4/5 | panels ┐
 *   ├────────┬──────────────────────────────────────────────┬──────────────┤
 *   │ Files  │ file tabs ………………………  Ln, Col  Python  ‹ ›  │ Mentor       │
 *   │ ⌘B     │ code (Monaco, ghost text)              (nudge)│ ⌘J           │
 *   │        ├──────────────────────────────────────────────┤              │
 *   │        │ Terminal ⌘`                                   │              │
 *   └────────┴──────────────────────────────────────────────┴──────────────┘
 *
 * The header (HeaderControls) holds what you reach for while coding; the footer (StatusFooter)
 * holds the panel buttons and the quiet facts.
 *
 * This file only wires the parts together; each part has its own file in this folder:
 * usePanels (room for panels), useOpenFiles (tabs, editor groups, save, apply), useNavigation
 * (Back and Forward), useFormatting (Ruff format), useProjectStatus (git and Python),
 * usePythonSmarts (basedpyright, from the language_server module), useMentorNote (pip, note,
 * nudge), useCodeKeys (shortcuts), CodeArea (editor groups, tabs, editor, nudge),
 * HeaderControls, StatusFooter, FilesPanel, useCodeRequest (links from other screens). The
 * Terminal, Mentor, Commit, quick open and Find in files panels come from their modules.
 *
 * The screen stays mounted when another screen shows (`active` false), so open panels, tabs,
 * the shell and the chat all survive. Panels and sheets are drawn next to the view, inside the
 * stage, because the view itself moves to make room for them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CodeScreenProps, Project } from "../types";
import { enclosingSymbol, languageFor, modelText } from "../../modules/editor";
import { ask } from "@tauri-apps/plugin-dialog";
import { DirEntry, FindInFiles, QuickCommand, QuickOpen, baseName, listAllFiles, readFile, relativePath } from "../../modules/files";
import { CommitSheet, gitHeadText, markerFor } from "../../modules/git";
import { TerminalCommand, TerminalSheet, shellQuote } from "../../modules/terminal";
import { FeedStorage, MentorSheet } from "../../modules/mentor_chat";
import { recentOutput } from "../../modules/run_records";
import { usePythonSmarts } from "../../modules/language_server";
import { useRuffMarkers } from "../../modules/checks";
import { CodeAction, formatCombo } from "../../modules/keyboard";
import { ValuesPanel, useDebugger, useStops } from "../../modules/debugger";
import { useFormatting } from "./useFormatting";
import { STATE_KEYS, loadState, saveStateSoon } from "../../modules/sessions";
import type { CodeContext } from "../../modules/prompts";
import { TERMINAL_HEIGHT, usePanels } from "./usePanels";
import { useOpenFiles } from "./useOpenFiles";
import { useProjectStatus } from "./useProjectStatus";
import { useMentorNote } from "./useMentorNote";
import { useCodeKeys } from "./useCodeKeys";
import { useNavigation } from "./useNavigation";
import { useSavedTabs } from "./useSavedTabs";
import { useTreeActions } from "./useTreeActions";
import { useCodeRequest } from "./useCodeRequest";
import { laterMilestoneOf } from "./milestoneGroups";
import { runFileCommand } from "./runCommand";
import { CodeArea } from "./CodeArea";
import { HeaderControls } from "./HeaderControls";
import { ProblemNote, StatusFooter } from "./StatusFooter";
import { FilesPanel } from "./FilesPanel";
import { NoProject } from "./EmptyStates";
import "./codeScreen.css";

/** Names shown for Monaco language ids, for the Mentor's context. */
const LANGUAGE_NAMES: Record<string, string> = { python: "Python", markdown: "Markdown", json: "JSON", plaintext: "Plain text" };

/** The Code screen. Props: see `CodeScreenProps` in src/screens/types.ts. */
export function CodeScreen(props: CodeScreenProps) {
  const { active, project } = props;
  if (!project) {
    return (
      <section className={`view${active ? " on" : ""}`} id="v-code" aria-hidden={!active}>
        <NoProject onStart={() => props.navigate("start")} />
      </section>
    );
  }
  // Keyed by folder: a new project starts with fresh tabs, panels, shell and chat.
  return <ProjectCode key={project.root} {...props} project={project} />;
}

/** The Code screen's props once a project is open. */
type ProjectCodeProps = CodeScreenProps & { project: Project };

/** Everything the screen draws once a project is open. */
function ProjectCode(props: ProjectCodeProps) {
  const { active, project, plan, checks, theme, models } = props;
  const root = project.root;
  const panelsHandle = usePanels(active);
  const { panels, toggle, set } = panelsHandle;
  const status = useProjectStatus(root);
  const kindOf = useCallback(
    (path: string) => (status.statuses ? (status.statuses.find((s) => s.path === path)?.status ?? null) : undefined),
    [status.statuses],
  );
  const headText = useCallback((path: string) => gitHeadText(root, path), [root]);
  // For the Mentor's "@" mentions: every project file as a relative path, and reading one.
  const listMentionFiles = useCallback(
    async () => (await listAllFiles(root)).filter((entry) => !entry.isDir).map((entry) => relativePath(entry.path, root)),
    [root],
  );
  // The Mentor conversation is remembered per project in the session store.
  const feedStorage = useMemo<FeedStorage>(
    () => ({ load: () => loadState(root, STATE_KEYS.mentor), save: (items) => saveStateSoon(root, STATE_KEYS.mentor, items) }),
    [root],
  );
  const readMentionFile = useCallback((relative: string) => readFile(`${root.replace(/\/+$/, "")}/${relative}`), [root]);
  // Ruff formatting: on save, ⇧⌥F, and quick open's "Format document".
  const formatting = useFormatting(root, props.editorSettings.formatOnSave);
  const files = useOpenFiles(kindOf, headText, formatting.prepareSave);
  // Each refresh (files changed on disk, window focus, a save) also catches open tabs up.
  const { syncWithDisk } = files;
  useEffect(() => void syncWithDisk(), [status.treeSignal, syncWithDisk]);
  // Hover, completions, go to definition, rename, type errors: basedpyright (language_server).
  const smarts = usePythonSmarts(root, {
    openLocation: (path, line) => void files.revealLine(path, line),
    editOtherFile: async (path, change) => {
      await files.replaceInFiles([path], change);
      void status.refresh();
    },
  });
  // Ruff's problems as squiggles in the editor; checked again after every save (see `afterSave`).
  useRuffMarkers(root, checks.problems);
  // Reopen the tabs and panels as they were left (session store).
  useSavedTabs(root, files, panelsHandle);
  const navigation = useNavigation(files);
  const note = useMentorNote(panels.mentor);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [quickOpen, setQuickOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [commitOpen, setCommitOpen] = useState(false);
  const [command, setCommand] = useState<TerminalCommand | null>(null);
  const [mentorFocus, setMentorFocus] = useState(0);
  // A question another screen wrote for the Mentor's box (a ticket's "Ask the mentor").
  const [mentorDraft, setMentorDraft] = useState<{ text: string; id: number } | undefined>();
  // A new value opens the Files panel's New file box.
  const [newFileSignal, setNewFileSignal] = useState(0);
  const [mentorActivity, setMentorActivity] = useState<string | null>(null);
  // A new id asks the Terminal panel to show that tab (the header's tests button uses it).
  const [terminalTab, setTerminalTab] = useState<{ tab: "terminal" | "tests" | "problems"; id: number } | undefined>();

  const current = files.current;
  const runText = current ? runFileCommand(current.path, root, status.python.interpreter, shellQuote) : null;
  const later = useMemo(() => (plan ? laterMilestoneOf(plan) : new Map<string, number>()), [plan]);
  const relative = (path: string) => relativePath(path, root);
  // The function or class around the cursor, for the header.
  const symbol = current?.path.endsWith(".py") ? enclosingSymbol(current.text, cursor.line) : null;

  // ⌘P in App and the header's search box bump this signal (its first value is not a request).
  const firstSignal = useRef(props.quickOpenSignal);
  useEffect(() => {
    if (props.quickOpenSignal !== firstSignal.current) setQuickOpen(true);
  }, [props.quickOpenSignal]);

  /** Opens the Mentor (if needed) and puts the cursor in its question box. */
  const askMentor = useCallback(() => {
    set("mentor", true);
    setMentorFocus((n) => n + 1);
  }, [set]);
  /**
   * Like askMentor, with `question` waiting in the box. A separate function on purpose:
   * askMentor is used straight as an onClick, which would pass the click event as a question.
   */
  const askMentorAbout = (question?: string) => {
    if (question) setMentorDraft({ text: question, id: Date.now() });
    askMentor();
  };
  const toggleMentor = () => (panels.mentor ? set("mentor", false) : askMentor());
  const showShell = () => {
    set("terminal", true);
    setTerminalTab({ tab: "terminal", id: Date.now() });
  };
  const showTests = () => {
    set("terminal", true);
    setTerminalTab({ tab: "tests", id: Date.now() });
  };

  // "Commit…", a failing test or "Ask the mentor" pressed on another screen lands here.
  const showInCode = useCodeRequest(props.codeRequest, {
    root,
    openCommit: () => setCommitOpen(true),
    openFile: (path, line) => (line ? files.revealLine(path, line) : files.openFile(path).then(() => undefined)),
    readFile,
    showTests,
    askMentor: askMentorAbout,
  });

  /** Types a command into the shell and shows it, even if Tests was the tab in front. */
  const runInTerminal = (text: string) => {
    showShell();
    setCommand({ id: Date.now(), text });
  };
  /** Saves the file in front when it has changes. False when that failed: then nothing should run. */
  const saveBeforeRunning = async (file: NonNullable<typeof current>) => {
    const text = modelText(file.path) ?? file.text;
    if (text === file.savedText) return true;
    if (!(await files.saveFile(file.path, text))) return false;
    afterSave();
    return true;
  };
  /** Saves the file in front, then runs it in the terminal. */
  const runFile = async () => {
    if (current && runText && (await saveBeforeRunning(current))) runInTerminal(runText);
  };
  const stops = useStops(root);
  const stepper = useDebugger({ root, stops: stops.stops, runInTerminal, showFile: (path) => void files.openFile(path) });
  const stepping = stepper.phase.name !== "off" && stepper.phase.name !== "needs-debugpy" && stepper.phase.name !== "problem";
  // Values take the Files panel's place while stepping; it opens for them, and closes again after.
  const filesWereOpen = useRef<boolean | null>(null); // null until something was stepped through.
  useEffect(() => {
    if (stepping) {
      filesWereOpen.current = panels.files;
      set("files", true);
    } else if (filesWereOpen.current !== null) set("files", filesWereOpen.current);
    // Only when stepping starts or ends: in between, the person may close the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepping]);
  /** Saves the file in front, then steps through it. */
  const stepThrough = async () => {
    if (current && runText && (await saveBeforeRunning(current))) stepper.start(current.path);
  };
  const runTests = () => void checks.runTests();

  const startNewFile = () => {
    set("files", true);
    setNewFileSignal((n) => n + 1);
  };
  // The file tree's name field and right-click menu (new, rename, trash, reveal, terminal).
  const treeActions = useTreeActions({
    refresh: status.refresh,
    files,
    openInTerminal: (folder) => {
      showShell();
      setCommand({ id: Date.now(), text: `cd ${shellQuote(folder)}` });
    },
  });
  /** After any save: git markers and the tree catch up, and Ruff checks the saved code again. */
  const afterSave = () => {
    void status.refresh();
    void checks.refreshProblems();
  };
  const save = async () => {
    if (await files.saveCurrent()) afterSave();
  };
  const closeSheets = () => {
    const wasOpen = quickOpen || commitOpen || findOpen;
    setQuickOpen(false);
    setFindOpen(false);
    setCommitOpen(false);
    return wasOpen;
  };

  /** The cursor moved in a group's editor: the status and Back follow the focused group only. */
  const onCursor = (groupId: string, path: string, line: number, column: number) => {
    if (groupId !== files.groups.focusedId) return;
    setCursor({ line, column });
    navigation.record({ path, line, column, groupId });
  };
  /** The person clicked into a group's editor: it becomes the focused group. */
  const onFocusEditor = (groupId: string, path: string, line: number, column: number) => {
    files.focusGroup(groupId);
    setCursor({ line, column });
    navigation.record({ path, line, column, groupId });
  };

  useCodeKeys(active, {
    splitEditor: () => files.splitGroup("right"),
    goBack: navigation.goBack,
    goForward: navigation.goForward,
    toggleFiles: () => toggle("files"),
    toggleTerminal: () => toggle("terminal"),
    toggleMentor,
    toggleFocus: panelsHandle.toggleFocus,
    openQuickOpen: () => setQuickOpen(true),
    findInFiles: () => setFindOpen(true),
    runFile: () => void runFile(),
    stepThrough: () => void stepThrough(),
    runTests,
    save: () => void save(),
    closeSheets,
  }, props.shortcuts);
  // The keys shown in quick open follow the person's shortcuts.
  const keysOf = (action: CodeAction) => formatCombo(props.shortcuts[action]);

  const commands: QuickCommand[] = [
    { label: "New file…", keys: "", run: startNewFile },
    { label: "Change the plan", keys: "", run: () => props.navigate("plan") },
    // The Close page: offered on the Project page once every milestone is done, and here at any time.
    { label: "Wrap up the project", keys: "", run: () => props.navigate("close") },
    { label: "Find in files", keys: keysOf("findInFiles"), run: () => setFindOpen(true) },
    { label: "Format document", keys: "⌥⇧F", run: () => void (current && formatting.formatCurrent(current, files.replaceInFiles)) },
    { label: "Run tests", keys: keysOf("runTests"), run: runTests },
    { label: "Models and settings", keys: "⌘,", run: () => props.navigate("settings") },
    { label: "Keyboard shortcuts", keys: "", run: () => props.navigate("settings") },
    { label: "Run file", keys: keysOf("runFile"), run: () => void runFile() },
    { label: "Step through file, line by line", keys: keysOf("stepThrough"), run: () => void stepThrough() },
    { label: "Remove all dots (stop here)", keys: "", run: stops.clear },
    { label: "Split editor right", keys: "⌘\\", run: () => files.splitGroup("right") },
    { label: "Split editor down", keys: "", run: () => files.splitGroup("bottom") },
    { label: "Go back", keys: "⌃-", run: navigation.goBack },
    { label: "Go forward", keys: "⌃⇧-", run: navigation.goForward },
    { label: "Toggle terminal", keys: keysOf("toggleTerminal"), run: () => toggle("terminal") },
    { label: "Toggle files", keys: keysOf("toggleFiles"), run: () => toggle("files") },
    { label: "Just the code", keys: keysOf("toggleFocus"), run: panelsHandle.toggleFocus },
    { label: "Ask the mentor", keys: keysOf("toggleMentor"), run: askMentor },
  ];

  // What the shell shows, read when the Mentor is asked (run_records), so tracebacks reach it.
  const terminalReader = useRef<(() => string[]) | null>(null);
  const setTerminalReader = useCallback((read: (() => string[]) | null) => (terminalReader.current = read), []);
  const terminalOutput = useCallback(() => recentOutput(terminalReader.current?.() ?? []), []);

  // The Mentor reads the open file through a ref, so each question gets the newest text.
  const contextRef = useRef<CodeContext | null>(null);
  contextRef.current = current ? mentorContext(current.path, modelText(current.path) ?? current.text, cursor.line) : null;

  const failuresOf = (path: string) => checks.tests?.tests.filter((t) => !t.passed && t.file === relative(path)).length ?? 0;
  const statusOf = (entry: DirEntry) => markerFor(entry.path, entry.isDir, status.statuses ?? []);
  const laterOf = (path: string) => (later.has(relative(path)) ? "later" : "");
  const labelFor = (path: string) => {
    if (path === current?.path) return "editing";
    const milestone = later.get(relative(path));
    return milestone ? `milestone ${milestone}` : "";
  };
  const afterCommit = async () => {
    const next = await status.refresh();
    files.rebase((path) => next.find((s) => s.path === path)?.status ?? null);
  };

  return (
    <>
      <CodeArea
        active={active}
        theme={theme}
        files={files}
        failuresOf={failuresOf}
        onCursor={onCursor}
        onFocusEditor={onFocusEditor}
        onSaved={afterSave}
        note={note}
        onOpenMentor={askMentor}
        navigation={navigation}
        debugger={stepper}
        stops={stops}
        onAskAbout={askMentorAbout}
        editorSettings={props.editorSettings}
      />
      <FilesPanel
        open={active && panels.files && !stepping}
        root={root}
        plan={plan}
        activePath={files.tabs.activePath}
        onOpenFile={(path, planned) => void files.openFile(path, planned)}
        statusOf={statusOf}
        laterOf={laterOf}
        treeSignal={status.treeSignal}
        onOpenCommit={() => setCommitOpen(true)}
        actions={treeActions}
        newFileSignal={newFileSignal}
      />
      <ValuesPanel open={active && panels.files && stepping} debugger={stepper} />
      <TerminalSheet
        cwd={root}
        startCommand={status.python.activate}
        theme={theme}
        open={active && panels.terminal}
        onClose={() => set("terminal", false)}
        command={command}
        checks={checks}
        models={models}
        onRunFile={runText ? () => void runFile() : undefined}
        tabSignal={terminalTab}
        onAskMentor={askMentor}
        onOpenTest={(file, name) => showInCode({ kind: "test", file, name })}
        onOpenProblem={(file, line) => showInCode({ kind: "file", path: file, line })}
        height={panelsHandle.terminalHeight}
        onResize={panelsHandle.setTerminalHeight}
        onResetHeight={() => panelsHandle.setTerminalHeight(TERMINAL_HEIGHT)}
        onReader={setTerminalReader}
        onRunCommand={(text) => setCommand({ id: Date.now(), text })}
      />
      <MentorSheet
        open={active && panels.mentor}
        onClose={() => set("mentor", false)}
        models={models}
        getContext={() => contextRef.current}
        focusSignal={mentorFocus}
        draftSignal={mentorDraft}
        onActivity={setMentorActivity}
        onNote={note.onNote}
        checks={checks}
        getTerminalOutput={terminalOutput}
        plan={plan}
        lastSaved={files.lastSaved}
        onReveal={(path, line) => void files.revealLine(path, line)}
        onApply={files.applyEdit}
        listFiles={listMentionFiles}
        feedStorage={feedStorage}
        readProjectFile={readMentionFile}
      />
      {active && <ProblemNote text={files.error ?? formatting.note} />}
      <div className={`scrim${active && (quickOpen || commitOpen || findOpen) ? " on" : ""}`} id="scrim" onClick={closeSheets} />
      <QuickOpen
        open={active && quickOpen}
        root={root}
        onClose={() => setQuickOpen(false)}
        onOpenFile={(path) => void files.openFile(path)}
        commands={commands}
        labelFor={labelFor}
        preferred={files.tabs.files.map((f) => f.path)}
      />
      <FindInFiles
        open={active && findOpen}
        root={root}
        onClose={() => setFindOpen(false)}
        textOf={(path) => (files.tabs.files.some((f) => f.path === path) ? (modelText(path) ?? null) : null)}
        onOpenMatch={(path, line) => void files.revealLine(path, line)}
        onReplaceAll={async (paths, change) => {
          await files.replaceInFiles(paths, change);
          void status.refresh();
        }}
        confirm={(message) => ask(message, { title: "Replace in files", kind: "warning", okLabel: "Replace", cancelLabel: "Cancel" })}
      />
      <CommitSheet
        root={root}
        open={active && commitOpen}
        onClose={() => setCommitOpen(false)}
        models={models}
        checks={checks}
        onCommitted={() => void afterCommit()}
      />
      <StatusFooter
        active={active}
        panels={panels}
        onTogglePanel={toggle}
        onToggleFocus={panelsHandle.toggleFocus}
        failed={checks.tests?.failed ?? 0}
        branch={status.branch}
        changed={status.statuses?.length ?? 0}
        ahead={status.ahead}
        onCommit={() => setCommitOpen(true)}
        plan={plan}
        onOpenProject={() => props.navigate("project")}
        cursor={current ? cursor : null}
        python={status.python}
        smartsNote={smarts.state === "off" ? smarts.note : null}
      />
      <HeaderControls
        active={active}
        runName={runText && current ? baseName(current.path) : null}
        onRun={() => void runFile()}
        onStep={() => void stepThrough()}
        tests={checks.tests}
        testsRunning={checks.running}
        onShowTests={showTests}
        place={current ? { file: relative(current.path), symbol } : null}
        mentorOpen={panels.mentor}
        onToggleMentor={toggleMentor}
        mentorActivity={mentorActivity}
        note={note}
      />
    </>
  );
}

/** What the Mentor sees of the file in front: its name, language, text and the cursor line. */
function mentorContext(path: string, text: string, cursorLine: number): CodeContext {
  const language = languageFor(path);
  return { fileName: baseName(path), language: LANGUAGE_NAMES[language] ?? language, code: text, cursorLine };
}
