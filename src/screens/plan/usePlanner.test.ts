/**
 * Tests for usePlanner.ts's `requestDraft`: asking the Planner for the plan as JSON. The model
 * is replaced by a fake `streamChat` whose answers the test decides.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelReply, RoleCall } from "../../modules/model_settings";

/** What the fake model answers, one per call; a call with no answer left waits until stopped. */
let answers: string[] = [];
let calls = 0;

vi.mock("../../modules/model_settings", () => ({
  streamChat: () => {
    calls++;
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

import { requestDraft } from "./usePlanner";

const call = { endpoint: { id: "e", name: "e", baseUrl: "http://x", apiKey: "" }, model: "m", options: { maxTokens: 100, temperature: 0.4, reasoningEffort: null } } as unknown as RoleCall;
const history = [{ role: "user" as const, content: "A habit tracker" }];
const planJson = JSON.stringify({ title: "Habits", milestones: [{ name: "Add", learn: "**lists**", files: [], tasks: [{ title: "Add a habit" }] }], layout: [] });

beforeEach(() => {
  answers = [];
  calls = 0;
});

describe("requestDraft", () => {
  it("reads the plan, asking once more when the first answer was prose", async () => {
    answers = ["Sure! Here is a plan.", planJson];
    const draft = await requestDraft(call, history, null);
    expect(draft?.title).toBe("Habits");
    expect(calls).toBe(2);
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
