/** Tests for streamProgress.ts: the life of one streaming answer. */
import { describe, expect, it } from "vitest";
import { IDLE, describeProgress, isActive, progressOf, streamReducer, StreamState } from "./streamProgress";

/** Helper: run a list of actions from idle. */
function run(...actions: Parameters<typeof streamReducer>[1][]): StreamState {
  return actions.reduce(streamReducer, IDLE);
}

describe("streamReducer", () => {
  it("waits, thinks, writes, then finishes", () => {
    let state = run({ type: "started", now: 0 });
    expect(state.phase).toBe("waiting");
    state = streamReducer(state, { type: "piece", kind: "reasoning", text: "hmm", now: 1000 });
    expect(state.phase).toBe("thinking");
    state = streamReducer(state, { type: "piece", kind: "text", text: "Hi", now: 2000 });
    expect(state).toMatchObject({ phase: "writing", text: "Hi", reasoning: "hmm", firstPieceAt: 1000 });
    state = streamReducer(state, { type: "finished", reply: { text: "Hi", reasoning: "hmm", millis: 3000, finish: "stop" }, now: 3000 });
    expect(state.phase).toBe("done");
    expect(isActive(state)).toBe(false);
  });

  it("a cancelled reply means stopped", () => {
    const state = run({ type: "started", now: 0 }, { type: "finished", reply: { text: "", reasoning: "", millis: 1, finish: "cancelled" }, now: 1 });
    expect(state.phase).toBe("stopped");
  });

  it("keeps the error when it fails", () => {
    const state = run({ type: "started", now: 0 }, { type: "failed", error: "Cannot reach the model server.", now: 5 });
    expect(describeProgress(state, 5)).toBe("Cannot reach the model server.");
  });
});

describe("progress", () => {
  it("is unknown while waiting, then grows with the answer, and is full when done", () => {
    let state = run({ type: "started", now: 0 });
    expect(progressOf(state, 100)).toBeNull();
    state = streamReducer(state, { type: "piece", kind: "text", text: "x".repeat(200), now: 1 });
    expect(progressOf(state, 100)).toBeCloseTo(0.5);
    state = streamReducer(state, { type: "finished", reply: { text: "", reasoning: "", millis: 2, finish: "stop" }, now: 2 });
    expect(progressOf(state, 100)).toBe(1);
  });

  it("explains the length limit when the answer was cut off", () => {
    const state = run({ type: "started", now: 0 }, { type: "finished", reply: { text: "a", reasoning: "", millis: 1, finish: "length" }, now: 1000 });
    expect(describeProgress(state, 1000)).toContain("length limit");
  });
});
