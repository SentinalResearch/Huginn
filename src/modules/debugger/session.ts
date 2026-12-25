/**
 * `debugger` module: one run of a program, stepped through. Starts it paused on its first line,
 * steps it, and reads the values at every pause. Knows the order debugpy wants things in; the
 * messages themselves are protocol.ts. No Tauri and no React, so session.test.ts can run it
 * against a stand-in. Used by useDebugger.ts.
 */
import { Protocol, StackFrame, Variable, createProtocol } from "./protocol";
import { MODULE_FRAME, Memory, Value, ValueGroup, groupKey, remember, returnedIn, toValues } from "./values";
import { whatHappened } from "./words";

/** Where the program is paused, and what it holds. */
export interface Pause {
  /** Absolute path of the file. */
  path: string;
  /** The line about to run (1-based), or the line that failed. */
  line: number;
  /** "streak()", or "" outside any function. */
  functionName: string;
  /** The function's values first, then the program's. */
  groups: ValueGroup[];
  /** The error's name and message when the program failed here, else null. */
  error: string | null;
  /** What the last step did, in plain words; "" at the first pause. */
  just: string;
  /**
   * True when a function has just come back to the middle of the line that called it: the rest of
   * the line (storing the result, say) still has to run, but the function does not run again.
   */
  midLine: boolean;
  /** The line the last step ran, with what it changed ("count = 1"), or null. Shown beside that line. */
  ran: { path: string; line: number; text: string } | null;
}

/** The ways to go on from a pause, by debugpy's own names. */
export type Step = "next" | "stepIn" | "stepOut" | "continue";

/** What the session tells its owner. */
export interface SessionEvents {
  onPause: (pause: Pause) => void;
  /** The program ended, by itself or stopped. Comes once. */
  onEnd: () => void;
}

/** A run being stepped through. */
export interface Session {
  /** Goes on from the pause. After an error every step lets the program end. */
  step: (step: Step) => void;
  /** Ends the program. */
  stop: () => void;
  /** What is inside a value (`Value.inside`): the first MAX_INSIDE items, and whether there are more. */
  open: (inside: number) => Promise<{ values: Value[]; more: boolean }>;
  /** Give it each message from the connection. */
  receive: (json: string) => void;
  /** The connection ended. */
  end: () => void;
}

/** Items shown when a value is opened. A list can hold millions. */
export const MAX_INSIDE = 100;
/** Calls read from the stack; deeper ones don't matter for the values shown. */
const MAX_FRAMES = 50;

/**
 * Starts stepping through the program debugpy is holding for us.
 *
 * @param send Sends one message (JSON text) to debugpy.
 * @param start The file and the line to pause on first.
 */
export function startSession(send: (json: string) => void, start: { path: string; line: number }, events: SessionEvents): Session {
  let memory: Memory = new Map();
  let thread = 1;
  let failed = false;
  // The pause before this one, to say what changed since. Null at the first.
  let last: { pause: Pause; depth: number; callerLine: number | null } | null = null;
  let ended = false;
  // debugpy only listens to a stop once it says "initialized"; an earlier one waits until then.
  let ready = false;
  let stopWanted = false;
  const protocol: Protocol = createProtocol(send, (event, body) => {
    if (event === "initialized") {
      ready = true;
      if (stopWanted) disconnect();
      else configure();
    }
    if (event === "stopped") void pause(body);
    if (event === "terminated") finish();
  });
  /** Requests whose failure only means the program ended meanwhile, which `onEnd` reports. */
  const quietly = (request: Promise<unknown>) => void request.catch(() => undefined);

  /** Asks debugpy to end the program and hang up. */
  const disconnect = () => quietly(protocol.request("disconnect", { terminateDebuggee: true }));

  /** Tells the owner once that it is over. */
  function finish() {
    if (ended) return;
    ended = true;
    protocol.end();
    events.onEnd();
  }

  /** debugpy asks for the stops before it lets the program run its first line. */
  function configure() {
    const stopAt = (lines: number[]) => protocol.request("setBreakpoints", { source: { path: start.path }, breakpoints: lines.map((line) => ({ line })) });
    quietly(stopAt([start.line]));
    // Pause where the program fails, so the values behind the error can be seen.
    quietly(protocol.request("setExceptionBreakpoints", { filters: ["uncaught"] }));
    quietly(protocol.request("configurationDone"));
  }

  /** The program paused: finds out where, and reads the values. */
  async function pause(stopped: Record<string, unknown>) {
    try {
      thread = Number(stopped.threadId ?? thread);
      failed = stopped.reason === "exception";
      // The stop on the first line has done its work; without this a loop around it stops again.
      if (stopped.reason === "breakpoint") quietly(protocol.request("setBreakpoints", { source: { path: start.path }, breakpoints: [] }));
      const { stackFrames } = await protocol.request<{ stackFrames: StackFrame[] }>("stackTrace", { threadId: thread, levels: MAX_FRAMES });
      const frame = stackFrames[0];
      const { groups, returned } = await readGroups(stackFrames);
      const error = failed ? await readError() : null;
      const depth = stackFrames.length - 1;
      const functionName = frame.name === MODULE_FRAME ? "" : `${frame.name}()`;
      const values = groups[0]?.values ?? [];
      const just = last ? whatHappened({ depthBefore: last.depth, depth, functionBefore: last.pause.functionName, functionName, returned, values }) : "";
      const changes = values.filter((value) => value.changed).map((value) => `${value.name} = ${value.text}`).join("   ");
      // Only for a step within one function: after going in or out, the line that ran is elsewhere.
      const ran = last && last.depth === depth && changes ? { path: last.pause.path, line: last.pause.line, text: changes } : null;
      const midLine = last !== null && depth < last.depth && last.callerLine === frame.line;
      const next: Pause = { path: frame.source?.path ?? start.path, line: frame.line, functionName, groups, error, just, midLine, ran };
      last = { pause: next, depth, callerLine: stackFrames[1]?.line ?? null };
      events.onPause(next);
    } catch {
      // The program ended while we were reading; "terminated" or `end` says so.
    }
  }

  /** The values of the function on top and of the program, with what changed marked. */
  async function readGroups(frames: StackFrame[]) {
    const keys = frames.map((frame, i) => groupKey(frame, frames.length - 1 - i));
    const { scopes } = await protocol.request<{ scopes: { name: string; variablesReference: number }[] }>("scopes", { frameId: frames[0].id });
    const inFunction = frames[0].name !== MODULE_FRAME;
    // Outside a function Python's locals are its globals: one group, not the same one twice.
    const wanted = inFunction ? [{ scope: scopes[0], key: keys[0], title: `${frames[0].name}()` }, { scope: scopes[1], key: "program", title: "Program" }] : [{ scope: scopes[0], key: "program", title: "Program" }];
    const shown = new Map<string, Value[]>();
    const groups: ValueGroup[] = [];
    let returned: ReturnType<typeof returnedIn> = null;
    for (const { scope, key, title } of wanted) {
      if (!scope) continue;
      const variables = await readVariables(scope.variablesReference);
      returned ??= returnedIn(variables);
      const values = toValues(variables, memory.get(key));
      shown.set(key, values);
      groups.push({ title, values });
    }
    memory = remember(memory, shown, new Set([...keys, "program"]));
    return { groups, returned };
  }

  /** The variables behind a reference number. */
  async function readVariables(variablesReference: number): Promise<Variable[]> {
    return (await protocol.request<{ variables: Variable[] }>("variables", { variablesReference })).variables;
  }

  /** "IndexError: list index out of range". */
  async function readError(): Promise<string> {
    const info = await protocol.request<{ exceptionId?: string; description?: string }>("exceptionInfo", { threadId: thread });
    const name = info.exceptionId?.split(".").pop() ?? "Error";
    return info.description ? `${name}: ${info.description}` : name;
  }

  quietly(protocol.request("initialize", { adapterID: "huginn", pathFormat: "path", linesStartAt1: true, columnsStartAt1: true, supportsVariableType: true }).then(() => {
    // showReturnValue: also says what a finished function gave back. justMyCode: stepping goes into the person's own functions, never into a library's.
    quietly(protocol.request("attach", { justMyCode: true, showReturnValue: true }));
  }));

  return {
    step: (step) => quietly(protocol.request(failed ? "continue" : step, { threadId: thread })),
    stop: () => {
      stopWanted = true;
      if (ready) disconnect();
    },
    open: async (inside) => {
      const values = toValues(await readVariables(inside), undefined);
      return { values: values.slice(0, MAX_INSIDE), more: values.length > MAX_INSIDE };
    },
    receive: protocol.receive,
    end: finish,
  };
}
