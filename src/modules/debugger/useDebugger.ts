/**
 * `debugger` module: stepping through a file, as one React hook for the Code screen.
 *
 * It asks Rust to get ready, has the caller type the command into the Terminal (so `print` and
 * `input()` work as always, and the person sees what runs), connects, and keeps the state the
 * step bar and the Values panel draw. Installing debugpy goes through the setup_check module's
 * fixed plans, only on a click.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setupInstall } from "../setup_check";
import { shellQuote } from "../terminal";
import { ExplainedLine, Preparation, close, connect, explain, onExit, onMessage, prepare, send } from "./api";
import { Pause, Session, Step, startSession } from "./session";
import type { Stops } from "./stops";
import type { Value } from "./values";

/** Where stepping is. */
export type DebuggerPhase =
  | { name: "off" }
  /** debugpy isn't there yet: offers to install it. */
  | { name: "needs-debugpy" }
  | { name: "installing"; line: string }
  | { name: "starting" }
  | { name: "paused" }
  /** Going on after a step; long when the program works or waits for `input()`. */
  | { name: "running" }
  /** The program is over; the last values stay to be read. `failed` when an error ended it. */
  | { name: "ended"; failed: boolean }
  /** It could not start; `text` is a sentence for the person. */
  | { name: "problem"; text: string };

/** What the caller provides. */
export interface DebuggerInput {
  /** The project's folder. */
  root: string;
  /** The dots, "stop here"; changes reach a program that is already running. */
  stops: Stops;
  /** Types a command into the project's Terminal and shows it. */
  runInTerminal: (command: string) => void;
  /** Shows a file; called at every pause, with the file the program is in. */
  showFile: (path: string) => void;
}

/** What the step bar, the Values panel and the editor read, and what the buttons call. */
export interface DebuggerHandle {
  phase: DebuggerPhase;
  /** The latest pause; stays while running and after the end, so the values don't flicker away. */
  pause: Pause | null;
  /** The line about to run, in plain words; null while unknown. */
  nextLine: ExplainedLine | null;
  /** Starts stepping through the file at `path` (absolute), which must be saved: to the first dot, or from the first line. */
  start: (path: string) => void;
  /** Starts the same file again from its first line, whatever the dots. */
  startAtTop: () => void;
  /** Goes on from a pause. Does nothing while the program runs. */
  step: (step: Step) => void;
  /** Ends the program. */
  stop: () => void;
  /** Installs debugpy, then starts the file that asked for it. */
  install: () => void;
  /** Puts everything away after the end, a problem, or "Not now". */
  dismiss: () => void;
  /** What is inside a value; see Session.open. */
  open: Session["open"];
}

/** Nothing to open: the program is over. */
const NOTHING: { values: Value[]; more: boolean } = { values: [], more: false };

/** The command that runs `path` under debugpy, as it appears in the Terminal. */
export function debugCommand(ready: Preparation & { starter: string }, root: string, path: string): string {
  // Files of the project are named from its folder, where the Terminal is, so the command stays short.
  const short = (full: string) => shellQuote(full.startsWith(`${root}/`) ? full.slice(root.length + 1) : full);
  return `${short(ready.python)} ${shellQuote(ready.starter)} ${ready.port} ${short(path)}`;
}

/** Stepping through the project's files, one program at a time. Side effects: runs the program in the Terminal. */
export function useDebugger({ root, stops, runInTerminal, showFile }: DebuggerInput): DebuggerHandle {
  const [phase, setPhase] = useState<DebuggerPhase>({ name: "off" });
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [pause, setPause] = useState<Pause | null>(null);
  // The run on screen, or null. `sessions` also has runs given up but still ending, by connection id.
  const run = useRef<Session | null>(null);
  const sessions = useRef(new Map<number, Session>());
  // What the lines of each file mean, by path; read once per file and run, since a file may change.
  const [explained, setExplained] = useState<Record<string, Record<string, ExplainedLine>>>({});
  const asked = useRef(new Set<string>());
  const explainFile = useCallback(
    (path: string) => {
      if (asked.current.has(path)) return;
      asked.current.add(path);
      // Without the words stepping still works, so a failure stays quiet.
      explain(root, path).then((lines) => setExplained((all) => ({ ...all, [path]: lines })), () => undefined);
    },
    [root],
  );
  const stopsRef = useRef(stops);
  stopsRef.current = stops;
  useEffect(() => run.current?.setStops(stops), [stops]);
  // Counts starts, so a slow start that was given up can't come back later.
  const attempt = useRef(0);
  const filePath = useRef("");
  const callbacks = useRef({ runInTerminal, showFile });
  callbacks.current = { runInTerminal, showFile };

  // Messages can arrive before `connect` has told us the id, so they wait here until then.
  const early = useRef<{ id: number; json: string }[]>([]);
  useEffect(() => {
    const listening = [
      onMessage((id, json) => {
        const session = sessions.current.get(id);
        if (session) session.receive(json);
        else early.current.push({ id, json });
      }),
      onExit((id) => sessions.current.get(id)?.end()),
    ];
    return () => {
      run.current?.stop(); // Leaving the project ends the program too.
      listening.forEach((stopListening) => void stopListening.then((stop) => stop()));
    };
  }, []);

  /** Connects to the program that is starting, and follows it until it ends. */
  const follow = useCallback(async (ready: Preparation & { starter: string }, mine: number, fromStops: Stops) => {
    early.current = [];
    const id = await connect(ready.port);
    // False once this run was given up ("Stop" while starting, or another start): then it only ends.
    const wanted = () => attempt.current === mine;
    let failed = false;
    const session = startSession((json) => void send(id, json).catch(() => session.end()), { path: filePath.current, line: ready.firstLine, starter: ready.starter, stops: fromStops }, {
      onPause: (next) => {
        if (!wanted()) return;
        failed = next.error !== null;
        setPause(next);
        setPhase({ name: "paused" });
        explainFile(next.path);
        callbacks.current.showFile(next.path);
      },
      onEnd: () => {
        sessions.current.delete(id);
        void close(id);
        if (!wanted()) return;
        run.current = null;
        setPhase({ name: "ended", failed });
      },
    });
    sessions.current.set(id, session);
    session.setStops(stopsRef.current); // Dots set while it was starting, or all of them after a start from the top.
    if (wanted()) run.current = session;
    else session.stop(); // The program was started and waits for us, so it must be told to end.
    early.current.filter((message) => message.id === id).forEach((message) => session.receive(message.json));
    early.current = [];
  }, [explainFile]);

  const start = useCallback(
    async (path: string, fromTop = false) => {
      run.current?.stop();
      run.current = null;
      const mine = ++attempt.current;
      filePath.current = path;
      setPause(null);
      setExplained({});
      asked.current.clear();
      setPhase({ name: "starting" });
      try {
        const ready = await prepare(root, path);
        if (attempt.current !== mine) return;
        const { starter } = ready;
        if (!starter) return setPhase({ name: "needs-debugpy" });
        callbacks.current.runInTerminal(debugCommand({ ...ready, starter }, root, path));
        await follow({ ...ready, starter }, mine, fromTop ? {} : stopsRef.current);
      } catch (error) {
        if (attempt.current === mine) setPhase({ name: "problem", text: String(error) });
      }
    },
    [root, follow],
  );

  const install = useCallback(async () => {
    const mine = attempt.current;
    setPhase({ name: "installing", line: "" });
    const result = await setupInstall(root, "installDebugpy", (line) => attempt.current === mine && setPhase({ name: "installing", line })).catch((error) => ({ ok: false, output: String(error) }));
    if (attempt.current !== mine) return;
    if (result.ok) void start(filePath.current);
    else setPhase({ name: "problem", text: `debugpy could not be installed. ${result.output.split("\n").pop()}` });
  }, [root, start]);

  const step = useCallback((kind: Step) => {
    if (!run.current || phaseRef.current.name !== "paused") return;
    phaseRef.current = { name: "running" }; // At once: a second key press must not step twice.
    setPhase(phaseRef.current);
    run.current.step(kind);
  }, []);

  const dismiss = useCallback(() => {
    attempt.current++;
    setPause(null);
    setPhase({ name: "off" });
  }, []);

  const stop = useCallback(() => {
    if (!run.current) return dismiss(); // Still starting: there is nothing to end yet.
    run.current.stop();
  }, [dismiss]);

  const open = useCallback(async (inside: number) => run.current?.open(inside).catch(() => NOTHING) ?? NOTHING, []);

  const nextLine = (pause && explained[pause.path]?.[pause.line]) ?? null;
  return useMemo(
    () => ({ phase, pause, nextLine, start: (path: string) => void start(path), startAtTop: () => void start(filePath.current, true), step, stop, install: () => void install(), dismiss, open }),
    [phase, pause, nextLine, start, step, stop, install, dismiss, open],
  );
}
