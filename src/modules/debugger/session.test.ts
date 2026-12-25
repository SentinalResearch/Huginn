/** Tests for session.ts, against a stand-in that answers the way debugpy does. */
import { describe, expect, it } from "vitest";
import { Pause, startSession } from "./session";
import type { Stops } from "./stops";

/** Lets every waiting promise run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A stand-in debugpy holding one paused program, whose stack and variables the test sets. */
function standIn(stops: Stops = {}) {
  const asked: { command: string; arguments: Record<string, unknown> }[] = [];
  const pauses: Pause[] = [];
  let ends = 0;
  const program = { frames: [{ id: 1, name: "<module>", line: 2, source: { path: "/p/main.py" } }], variables: { 10: [] as object[], 20: [] as object[] } as Record<number, object[]> };
  const answers: Record<string, (args: Record<string, unknown>) => object> = {
    stackTrace: () => ({ stackFrames: program.frames }),
    scopes: () => ({ scopes: [{ name: "Locals", variablesReference: 10 }, { name: "Globals", variablesReference: 20 }] }),
    variables: (args) => ({ variables: program.variables[args.variablesReference as number] }),
    exceptionInfo: () => ({ exceptionId: "builtins.KeyError", description: "'walk'" }),
  };
  const say = (event: string, body: object = {}) => session.receive(JSON.stringify({ type: "event", event, body }));
  const session = startSession((json) => {
    const message = JSON.parse(json);
    asked.push(message);
    const body = answers[message.command]?.(message.arguments) ?? {};
    queueMicrotask(() => session.receive(JSON.stringify({ type: "response", request_seq: message.seq, success: true, body })));
  }, { path: "/p/main.py", line: 2, starter: "/h/start.py", stops }, { onPause: (pause) => pauses.push(pause), onEnd: () => ends++ });
  return { session, asked, pauses, program, say, ends: () => ends, commands: () => asked.map((a) => a.command) };
}
const variable = (name: string, value: string, variablesReference = 0) => ({ name, value, type: "int", variablesReference });

describe("a session", () => {
  it("asks to pause on the first line and on errors, before the program runs", async () => {
    const { asked, commands, say } = standIn();
    await settle();
    say("initialized");
    await settle();
    expect(commands()).toEqual(["initialize", "attach", "setBreakpoints", "setExceptionBreakpoints", "configurationDone"]);
    expect(asked[2].arguments.breakpoints).toEqual([{ line: 2 }]);
    expect(asked[3].arguments.filters).toEqual(["uncaught"]);
  });

  it("shows the function's values, then the program's, and marks what a step changed", async () => {
    const { session, asked, pauses, program, say } = standIn();
    program.variables = { 10: [variable("total", "0")], 20: [] };
    say("stopped", { reason: "breakpoint", threadId: 7 });
    await settle();
    expect(pauses[0]).toMatchObject({ path: "/p/main.py", line: 2, functionName: "", error: null });
    expect(pauses[0].groups.map((g) => g.title)).toEqual(["Program"]);

    session.step("stepIn");
    expect(asked[asked.length - 1]).toMatchObject({ command: "stepIn", arguments: { threadId: 7 } });
    program.frames = [{ id: 2, name: "streak", line: 6, source: { path: "/p/habits.py" } }, ...program.frames];
    program.variables = { 10: [variable("count", "0")], 20: [variable("total", "0")] };
    say("stopped", { reason: "step", threadId: 7 });
    await settle();
    program.variables = { 10: [variable("count", "1")], 20: [variable("total", "0")] };
    say("stopped", { reason: "step", threadId: 7 });
    await settle();
    expect(pauses.map((pause) => pause.just)).toEqual(["", "Went into `streak()`, with `count` = `0`.", "`count` went from `0` to `1`."]);
    expect(pauses[2].ran).toEqual({ path: "/p/habits.py", line: 6, text: "count = 1" });
    expect(pauses[2].functionName).toBe("streak()");
    expect(pauses[2].groups.map((g) => [g.title, g.values.map((v) => [v.name, v.changed])])).toEqual([["streak()", [["count", true]]], ["Program", [["total", false]]]]);
  });

  it("knows a line that is half done, after its function came back", async () => {
    const { pauses, program, say } = standIn();
    const caller = program.frames[0];
    program.frames = [{ id: 2, name: "streak", line: 6, source: { path: "/p/habits.py" } }, caller];
    say("stopped", { reason: "step" });
    await settle();
    program.frames = [caller];
    say("stopped", { reason: "step" });
    await settle();
    expect(pauses.map((pause) => pause.midLine)).toEqual([false, true]);
    program.frames = [{ ...caller, line: 3 }];
    say("stopped", { reason: "step" });
    await settle();
    expect(pauses[2].midLine).toBe(false);
  });

  it("names the error where the program fails, and then only lets it end", async () => {
    const { session, pauses, commands, say } = standIn();
    say("stopped", { reason: "exception", threadId: 1 });
    await settle();
    expect(pauses[0].error).toBe("KeyError: 'walk'");
    session.step("next");
    expect(commands().pop()).toBe("continue");
  });

  it("opens a long list up to a limit", async () => {
    const { session, program } = standIn();
    program.variables[30] = Array.from({ length: 150 }, (_, i) => variable(String(i), "x"));
    expect(await session.open(30)).toMatchObject({ more: true, values: { length: 100 } });
  });

  it("runs to the first dot instead of the first line, and hears of new ones on the way", async () => {
    const { session, asked, pauses, program, say } = standIn({ "/p/habits.py": [6] });
    const stopsAsked = () => asked.filter((a) => a.command === "setBreakpoints").map((a) => [(a.arguments.source as { path: string }).path, a.arguments.breakpoints]);
    say("initialized");
    expect(stopsAsked()).toEqual([["/p/habits.py", [{ line: 6 }]]]);
    program.frames = [{ id: 2, name: "streak", line: 6, source: { path: "/p/habits.py" } }, ...program.frames];
    say("stopped", { reason: "breakpoint" });
    await settle();
    expect(pauses[0].just).toBe("Ran to your dot. The marked line is next.");
    expect(stopsAsked()).toHaveLength(1); // The dot stays, for the next time round.
    session.setStops({ "/p/main.py": [4] });
    expect(stopsAsked().slice(1)).toEqual([["/p/habits.py", []], ["/p/main.py", [{ line: 4 }]]]);
  });

  it("can start at the first line although there are dots", async () => {
    const { session, asked, say } = standIn();
    session.setStops({ "/p/main.py": [9] });
    const linesAsked = () => asked.filter((a) => a.command === "setBreakpoints").map((a) => (a.arguments.breakpoints as { line: number }[]).map((b) => b.line));
    say("initialized");
    expect(linesAsked()).toEqual([[2, 9]]);
    say("stopped", { reason: "breakpoint" });
    await settle();
    expect(linesAsked()).toEqual([[2, 9], [9]]); // Its own stop is gone, the dot is not.
  });

  it("holds a stop back until debugpy can hear it", async () => {
    const { session, commands, say } = standIn();
    session.stop();
    await settle();
    expect(commands()).not.toContain("disconnect");
    say("initialized");
    expect(commands().slice(2)).toEqual(["disconnect"]); // And nothing that would let it run.
  });

  it("says once that the program ended", async () => {
    const { session, say, ends } = standIn();
    say("terminated");
    session.end();
    expect(ends()).toBe(1);
  });
});
