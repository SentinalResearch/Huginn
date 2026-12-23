/**
 * Plan screen: a React hook for the planning conversation and its two model calls.
 *
 * For each message the person sends, it asks the Planner model (models.choiceFor("planner"))
 * two things, one after the other:
 *   1. a short reply for the chat, streamed into the thread with `useStreamedAnswer`. While the
 *      model thinks, or before the first word, the thread shows the typing dots. It uses the
 *      Planner's own thinking setting;
 *   2. the plan as JSON, read with `parsePlanReply`. A usable draft goes to `onDraft`; otherwise
 *      a calm line says the plan could not be drawn. It is fetched with `streamChat` (the pieces
 *      are not shown) only so it can be stopped: `reset` (a new project, a cleared thread) stops
 *      it, instead of leaving the local model busy with a plan nobody will see, while the
 *      person's next message waits behind it.
 * The JSON call comes second on purpose: it sees the reply just spoken, so the drawn plan
 * agrees with what the chat said ("leave streaks for later" means no streaks milestone). When
 * they ran side by side, the two often disagreed.
 *
 * The JSON call always runs with thinking off. With thinking on ("low" on Gemma 4), a revision
 * spent all 12,000 tokens thinking and never wrote the JSON, twice, after about 2.5 minutes;
 * with thinking off the same revision took 18 s (tested 2026-11-28). It also uses JSON mode
 * (PLAN_SCHEMA), so the answer is held to the plan's shape. If the first answer still can't be
 * read, it asks once more with a firmer "JSON only" line before giving up.
 * The conversation lives in memory only, so it survives switching screens but not a restart.
 *
 * Side effects: model calls through the model_settings module.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatMessage, ModelSettingsHandle, RoleCall, streamChat, useStreamedAnswer } from "../../modules/model_settings";
import { Plan, PlanDraft, parsePlanReply, planForRevision, planSummary } from "../../modules/project_space";
import { PLAN_CHANGE_SCHEMA, PLAN_SCHEMA, estimateTokens, planChangeSystemPrompt, planChatSystemPrompt, planJsonSystemPrompt, planJsonUserMessage, questionRoom } from "../../modules/prompts";
import { visibleAnswer } from "./text";

/** One item in the thread: a mentor message, the person's message, a note chip, or typing dots. */
export interface ThreadItem {
  id: number;
  kind: "m" | "u" | "note" | "typing";
  text: string;
}

/** What the hook returns. */
export interface Planner {
  items: ThreadItem[];
  /** The mentor answer streaming now, shown after `items`; text "" shows typing dots. */
  pending: { id: number; text: string } | null;
  /** True while either model call is running. */
  busy: boolean;
  /** Sends the person's message and asks the planner. Ignored while busy or when blank. */
  send: (text: string) => void;
  /** Adds a mentor line the way the mockup does: typing dots after 200 ms, the words 900 ms later. */
  say: (text: string) => void;
  /** Adds a note chip ("Plan drawn · …"). */
  note: (text: string) => void;
  /** Stops any answer and clears the thread. */
  reset: () => void;
  /** Replaces the thread with saved items (a conversation from an earlier launch). */
  restore: (saved: ThreadItem[]) => void;
}

/** What the hook needs from the screen. */
export interface PlannerInput {
  models: ModelSettingsHandle;
  /** The plan as drawn now, or null; read at send time so revisions see the latest plan. */
  currentPlan: () => Plan | null;
  /** Called with each usable draft the planner writes. */
  onDraft: (draft: PlanDraft) => void;
}

/** Mentor lines, in the design's calm voice. Exported so the screen uses the same words. */
export const LINES = {
  opening:
    "Your folder is ready. Below, pick **Build** to work at full speed with answers from your own code, or **Learn** to be guided step by step. Then tell me **what you want to build**: who is it for, and what should it do on day one?",
  revisit:
    "Here is your plan. Tell me what changed, for example \"we're tokenizing characters, not words\", and I'll update the milestones and tasks. Finished work stays finished.",
  noModel: "To plan together I need a Planner model. Pick one in **Models** (⌘,), then send your message again.",
  /** `why` is the server's own message, so a wrong model or a full context window is not mistaken for a server that is off. */
  noAnswer: (why: string) =>
    `The Planner model didn't answer${why ? `: ${why}` : "."}\n\nCheck it in **Models** (⌘,) and try again, or press **Skip planning** in the header to start coding without a plan.`,
  onlyThought: "The Planner model used its whole answer for thinking. In **Models** (⌘,), choose less **Thinking** or a longer **Max length** for the Planner, then try again.",
  noPlan: "I couldn't turn that into a plan this time. Try saying it another way, or add a little more detail.",
};

/** The mockup's mentorSays() timings: dots appear, then the words replace them. */
const SAY_WAIT_MS = 200;
const SAY_TYPING_MS = 900;
/** The plan JSON is long; give it room even if the role's limit is small. */
const MIN_PLAN_TOKENS = 4096;
/** "none" switches thinking off (see chatOptionsFor in model_settings); see the header for why. */
const PLAN_JSON_THINKING = "none";
/** One first try and one retry when the answer held no readable plan. */
const PLAN_JSON_ATTEMPTS = 2;
/** Added to the request on the retry: small models often answer in prose the first time. */
const RETRY_NUDGE = "\n\nYour last answer was not a JSON object. Reply with the JSON object only, starting with {.";
/** JSON needs steady output more than variety. */
const PLAN_TEMPERATURE = 0.2;
/** Most messages sent to either call: small local models have small context windows. */
const MAX_HISTORY = 12;

/**
 * The thread as chat messages for the model, used by both the chat reply and the plan JSON.
 *
 * A long thread is cut to MAX_HISTORY messages: the person's first message, then the latest
 * ones. The first is always kept because it says what they want to build; without it the
 * Planner forgot the idea after about six exchanges and planned from the small talk that followed.
 *
 * @param items The thread, oldest first. Notes and typing dots are left out.
 * @returns At most MAX_HISTORY messages, oldest first.
 */
export function historyOf(items: ThreadItem[]): ChatMessage[] {
  const talk = items.filter((item) => item.kind === "m" || item.kind === "u");
  const latest = talk.slice(-MAX_HISTORY);
  const idea = talk.find((item) => item.kind === "u");
  // The idea takes the place of the oldest of the latest messages, so the size stays the same.
  const kept = idea && !latest.includes(idea) ? [idea, ...latest.slice(1)] : latest;
  return kept.map((item) => ({ role: item.kind === "u" ? "user" : "assistant", content: item.text }));
}

/** The thread as plain lines for the JSON prompt. */
function conversationText(history: ChatMessage[]): string {
  return history.map((m) => `${m.role === "user" ? "Student" : "Planner"}: ${m.content}`).join("\n");
}

/**
 * Room for the answer to a revision: the changes only, far less than a whole plan. Used to decide
 * how much of the plan fits in the question.
 */
const REVISION_ANSWER_TOKENS = 1200;

/**
 * The two messages of the plan JSON call: for a first plan, or for changes to `plan`. A plan too
 * long for the model's context window goes without what each task does.
 */
function planJsonMessages(call: RoleCall, history: ChatMessage[], plan: Plan | null): { system: string; request: string } {
  const conversation = conversationText(history);
  if (!plan) return { system: planJsonSystemPrompt(), request: planJsonUserMessage(conversation, null) };
  const system = planChangeSystemPrompt();
  const whole = planJsonUserMessage(conversation, planForRevision(plan, true));
  const fits = estimateTokens(system + whole) <= questionRoom(call.contextTokens, REVISION_ANSWER_TOKENS);
  return { system, request: fits ? whole : planJsonUserMessage(conversation, planForRevision(plan, false)) };
}

/**
 * Asks for the plan as JSON (thinking off) and reads it, retrying once when the answer holds no
 * readable plan. Resolves null when there is still nothing usable, at once when the model can't
 * be reached (a retry would only fail again), and at once when stopped.
 *
 * @param running While a call runs, its stop function is in this set; call it to end the call.
 * Side effect: up to two model calls.
 */
export async function requestDraft(call: RoleCall, history: ChatMessage[], plan: Plan | null, running = new Set<() => void>()): Promise<PlanDraft | null> {
  const { system, request } = planJsonMessages(call, history, plan);
  const revising = plan !== null;
  const options = {
    ...call.options,
    reasoningEffort: PLAN_JSON_THINKING,
    maxTokens: Math.max(call.options.maxTokens, MIN_PLAN_TOKENS),
    temperature: PLAN_TEMPERATURE,
    // JSON mode: the server holds the answer to the plan's shape, so prose and fences can't get in.
    jsonSchema: revising ? PLAN_CHANGE_SCHEMA : PLAN_SCHEMA,
  };
  for (let attempt = 1; attempt <= PLAN_JSON_ATTEMPTS; attempt++) {
    const messages: ChatMessage[] = [
      { role: "system", content: system },
      { role: "user", content: attempt === 1 ? request : request + RETRY_NUDGE },
    ];
    const stream = streamChat(call.endpoint, call.model, messages, options, () => undefined);
    running.add(stream.stop);
    const reply = await stream.done.catch(() => null).finally(() => running.delete(stream.stop));
    if (!reply || reply.finish === "cancelled") return null;
    // A model that thinks anyway may have left the JSON only in its thinking.
    const draft = parsePlanReply(reply.text, revising) ?? parsePlanReply(reply.reasoning, revising);
    if (draft) return draft;
  }
  return null;
}

/** Holds the planning conversation. */
export function usePlanner({ models, currentPlan, onDraft }: PlannerInput): Planner {
  const { state: stream, start: startStream, stop: stopStream, lastError } = useStreamedAnswer();
  const [items, setItems] = useState<ThreadItem[]>([]);
  const [streamingId, setStreamingId] = useState<number | null>(null);
  const [drafting, setDrafting] = useState(false);
  const nextId = useRef(1);
  const request = useRef(0); // Bumped on every send and reset, so late answers are dropped.
  const timers = useRef<number[]>([]);
  const runningDrafts = useRef(new Set<() => void>()); // Stops for plan JSON calls still running.
  const latest = useRef({ items, onDraft, currentPlan });
  latest.current = { items, onDraft, currentPlan };

  // Adds an item, or replaces the one with the same id in place (typing dots becoming words).
  const add = useCallback((kind: ThreadItem["kind"], text: string, id = nextId.current++) => {
    const item = { id, kind, text };
    setItems((list) => (list.some((i) => i.id === id) ? list.map((i) => (i.id === id ? item : i)) : [...list, item]));
  }, []);

  const say = useCallback(
    (text: string) => {
      const id = nextId.current++;
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (calm) return add("m", text, id);
      timers.current.push(window.setTimeout(() => add("typing", "", id), SAY_WAIT_MS));
      timers.current.push(window.setTimeout(() => add("m", text, id), SAY_WAIT_MS + SAY_TYPING_MS));
    },
    [add],
  );

  const note = useCallback((text: string) => add("note", text), [add]);

  const reset = useCallback(() => {
    request.current++;
    stopStream();
    runningDrafts.current.forEach((stop) => stop());
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
    setItems([]);
    setStreamingId(null);
    setDrafting(false);
  }, [stopStream]);

  const restore = useCallback((saved: ThreadItem[]) => {
    // Typing dots are a moment in time, not something to bring back.
    const kept = saved.filter((item) => item.kind !== "typing");
    setItems(kept);
    // New items must not reuse a saved item's id.
    nextId.current = kept.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  }, []);

  const busy = streamingId !== null || drafting;

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || busy) return;
      add("u", text);
      const call = models.choiceFor("planner");
      if (!call) return say(LINES.noModel);
      const history = historyOf([...latest.current.items, { id: 0, kind: "u", text }]);
      const plan = latest.current.currentPlan();
      const id = ++request.current;
      const replyId = nextId.current++;
      setStreamingId(replyId);
      setDrafting(true);

      const system: ChatMessage = { role: "system", content: planChatSystemPrompt(planSummary(plan)) };
      void (async () => {
        // 1. The spoken reply.
        const reply = await startStream(call.endpoint, call.model, [system, ...history], call.options);
        if (id !== request.current) return;
        const words = visibleAnswer(reply?.text ?? "");
        const onlyThought = reply?.finish === "length" && !words;
        add("m", words || (onlyThought ? LINES.onlyThought : LINES.noAnswer(lastError())), replyId);
        setStreamingId(null);
        // The server loaded the model for this call, so it can now say how large its context window is.
        models.recheck(call.endpoint);
        // Without a reply the JSON call would most likely fail too, and the reason was just said.
        if (!words) return setDrafting(false);

        // 2. The plan, written after (and from) what was just said.
        const draft = await requestDraft(call, [...history, { role: "assistant", content: words }], plan, runningDrafts.current);
        if (id !== request.current) return;
        setDrafting(false);
        if (draft) latest.current.onDraft(draft);
        else say(LINES.noPlan);
      })();
    },
    [add, busy, lastError, models, say, startStream],
  );

  // Clear pending timers and stop plan calls when the screen goes away.
  useEffect(
    () => () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      runningDrafts.current.forEach((stop) => stop());
    },
    [],
  );

  const pending = streamingId === null ? null : { id: streamingId, text: visibleAnswer(stream.text) };
  return { items, pending, busy, send, say, note, reset, restore };
}
