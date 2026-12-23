/**
 * `setup_check` module: a React hook for "Get models": download models into Ollama, choose
 * them for their roles (Completions, Mentor), and run the speed test.
 *
 * Steps, one after another, all started by one click:
 * 1. Pull each model asked for, in order (`pullModel`, Ollama's /api/pull), each
 *    with its own progress. A model Ollama already has is skipped.
 * 2. Set the roles in the model settings and check the server again (so its model list is new).
 * 3. Run the speed test (`runRoleTest`, the same one as Settings ▸ Models ▸ Test) on both.
 * Stop ends the download running now; Ollama keeps what it has, so Get models resumes.
 */
import { useCallback, useRef, useState } from "react";
import { EMPTY_PULL, ModelPull, ModelSettingsHandle, PullState, Role, addPullEvent, DEFAULT_CONTEXT_TOKENS, chatOptionsFor, pullModel, runRoleTest } from "../model_settings";
import type { Endpoint } from "../model_settings";

/** One model's part of the job. */
export interface ModelStep {
  role: Role;
  model: string;
  /** "waiting", "pulling", "have" (already there or done), "failed" or "stopped". */
  state: "waiting" | "pulling" | "have" | "failed" | "stopped";
  pull: PullState;
  error?: string;
  /** The speed test's time in ms, once it ran. */
  millis?: number;
}

/** A model to get, and the role to choose it for. */
export interface WantedModel {
  role: Role;
  model: string;
}

/** What the hook returns. */
export interface GetModelsHandle {
  /** The steps asked for, or empty before the first click. */
  steps: ModelStep[];
  running: boolean;
  /** Downloads `wanted` (role and model, in order) on the Ollama `endpoint`. Other roles keep their model. Ignored while running. */
  start: (endpoint: Endpoint, wanted: WantedModel[]) => void;
  /** Stops the download running now. */
  stop: () => void;
}

/** Runs "Get models" with the model settings `handle`. */
export function useGetModels(handle: ModelSettingsHandle): GetModelsHandle {
  const [steps, setSteps] = useState<ModelStep[]>([]);
  const [running, setRunning] = useState(false);
  const current = useRef<ModelPull | null>(null);
  const stopped = useRef(false);

  /** Changes one step (by role) in place. */
  const change = useCallback((role: Role, changes: Partial<ModelStep>) => {
    setSteps((list) => list.map((step) => (step.role === role ? { ...step, ...changes } : step)));
  }, []);

  /** Downloads one model unless the server has it. Resolves true when the model is there. */
  const getOne = useCallback(
    async (endpoint: Endpoint, step: ModelStep, have: string[]): Promise<boolean> => {
      if (have.includes(step.model)) return change(step.role, { state: "have" }), true;
      change(step.role, { state: "pulling" });
      let pull = EMPTY_PULL;
      current.current = pullModel(endpoint.baseUrl, step.model, (event) => {
        pull = addPullEvent(pull, event);
        change(step.role, { pull });
      });
      try {
        const finish = await current.current.done;
        change(step.role, { state: finish === "success" ? "have" : "stopped" });
        return finish === "success";
      } catch (error) {
        change(step.role, { state: "failed", error: String(error) });
        return false;
      }
    },
    [change],
  );

  /** Chooses the downloaded models for their roles, then times one call to each. */
  const chooseAndTest = useCallback(
    async (endpoint: Endpoint, list: ModelStep[]) => {
      for (const step of list) handle.updateRole(step.role, { endpointId: endpoint.id, model: step.model });
      handle.recheck(endpoint);
      for (const step of list) {
        const choice = { ...handle.settings.roles[step.role], endpointId: endpoint.id, model: step.model };
        const reply = await runRoleTest(step.role, { endpoint, model: step.model, choice, options: chatOptionsFor(choice), contextTokens: DEFAULT_CONTEXT_TOKENS }).catch(() => null);
        if (reply) change(step.role, { millis: reply.millis });
      }
    },
    [handle, change],
  );

  const start = useCallback(
    (endpoint: Endpoint, wanted: WantedModel[]) => {
      if (running) return;
      const list = wanted.map(({ role, model }): ModelStep => ({ role, model, state: "waiting", pull: EMPTY_PULL }));
      const status = handle.statuses[endpoint.id];
      const have = status?.state === "online" ? status.models : [];
      setSteps(list);
      setRunning(true);
      stopped.current = false;
      (async () => {
        for (const step of list) {
          if (stopped.current || !(await getOne(endpoint, step, have))) return;
        }
        await chooseAndTest(endpoint, list);
      })().finally(() => {
        current.current = null;
        setRunning(false);
      });
    },
    [running, handle.statuses, getOne, chooseAndTest],
  );

  const stop = useCallback(() => {
    stopped.current = true;
    current.current?.stop();
  }, []);

  return { steps, running, start, stop };
}
