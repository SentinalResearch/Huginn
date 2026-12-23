/**
 * Tests for usePlanner.ts: `historyOf` (which messages the Planner sees) and `requestDraft`
 * (asking for the plan as JSON). The model is replaced by a fake `streamChat` whose answers the
 * test decides, and which remembers what it was asked.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage, ModelReply, RoleCall } from "../../modules/model_settings";

/** What the fake model answers, one per call; a call with no answer left waits until stopped. */
let answers: string[] = [];
let calls = 0;
/** The messages of the newest call. */
let asked: ChatMessage[] = [];

vi.mock("../../modules/model_settings", () => ({
  streamChat: (_endpoint: unknown, _model: string, messages: ChatMessage[]) => {
    calls++;
    asked = messages;
    const answer = answers.shift();
    let stop: () => void = () => undefined;
    const done = new Promise<ModelReply>((resolve) => {
      if (answer !== undefined) resolve({ text: answer, reasoning: "", millis: 1, finish: "stop" });
      stop = () => resolve({ text: "", reasoning: "", millis: 1, finish: "cancelled" });
    });
    return { done, stop: () => stop() };
  },
  useStreamedAnswer: () => undefined,
}));

import { type ThreadItem, historyOf, requestDraft } from "./usePlanner";

const call = { endpoint: { id: "e", name: "e", baseUrl: "http://x", apiKey: "" }, model: "m", options: { maxTokens: 100, temperature: 0.4, reasoningEffort: null } } as unknown as RoleCall;
const history = [{ role: "user" as const, content: "A habit tracker" }];
const planJson = JSON.stringify({ title: "Habits", milestones: [{ name: "Add", learn: "**lists**", files: [], tasks: [{ title: "Add a habit" }] }], layout: [] });

beforeEach(() => {
  answers = [];
  calls = 0;
  asked = [];
});

/** A thread like the screen's: the opening line, the idea, then `exchanges` replies and answers. */
function thread(exchanges: number): ThreadItem[] {
  const items: ThreadItem[] = [
    { id: 1, kind: "m", text: "What do you want to build?" },
    { id: 2, kind: "u", text: "A habit tracker for my sister" },
  ];
  for (let n = 1; n <= exchanges; n++) {
    items.push({ id: items.length + 1, kind: "m", text: `reply ${n}` });
    items.push({ id: items.length + 1, kind: "note", text: "Plan updated" });
    items.push({ id: items.length + 1, kind: "u", text: `change ${n}` });
  }
  return items;
}

describe("historyOf", () => {
  it("sends a short thread whole, without the note chips", () => {
    expect(historyOf(thread(1)).map((m) => m.content)).toEqual(["What do you want to build?", "A habit tracker for my sister", "reply 1", "change 1"]);
  });

  it("keeps the idea first in a long thread, then the latest messages, within the limit", () => {
    const history = historyOf(thread(20));
    expect(history).toHaveLength(12);
    expect(history[0]).toEqual({ role: "user", content: "A habit tracker for my sister" });
    expect(history[1].content).toBe("change 15");
    expect(history[11]).toEqual({ role: "user", content: "change 20" });
  });

  it("doesn't repeat the idea while it is still among the latest messages", () => {
    const ideas = historyOf(thread(5)).filter((m) => m.content.startsWith("A habit tracker"));
    expect(ideas).toHaveLength(1);
  });
});

describe("requestDraft", () => {
  it("reads the plan, asking once more when the first answer was prose", async () => {
    answers = ["Sure! Here is a plan.", planJson];
    const draft = await requestDraft(call, history, null);
    expect(draft?.title).toBe("Habits");
    expect(calls).toBe(2);
  });

  it("tells the model the idea, however long the conversation got", async () => {
    answers = [planJson];
    await requestDraft(call, historyOf(thread(20)), null);
    expect(asked[1].content).toContain("Student: A habit tracker for my sister");
  });

  it("can be stopped while the model works, and then doesn't ask again", async () => {
    const running = new Set<() => void>();
    const pending = requestDraft(call, history, null, running);
    await Promise.resolve();
    expect(running.size).toBe(1);
    running.forEach((stop) => stop());
    expect(await pending).toBeNull();
    expect(calls).toBe(1);
    expect(running.size).toBe(0);
  });
});
