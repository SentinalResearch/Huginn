/**
 * `model_settings` module: a React hook that holds the settings and each endpoint's status.
 *
 * On start it loads the saved settings, then checks every endpoint (asks what kind of server
 * it is and which models it has loaded). If a role has no model yet, it suggests one from the
 * first endpoint that answers, preferring loaded models, so ghost text works without visiting
 * the Models screen. Every change is saved right away.
 *
 * It also loads and unloads models (with the context length found for each, if any), finds the
 * longest context a model fits with ("Find what fits"), and tracks which ones are busy.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ServerInfo, fitContext, loadModel, loadSettingsText, saveSettingsText, serverInfo, unloadModel, deleteCloudKey, saveCloudKey } from "./api";
import { isCloud, mayUse, withCloud, withoutCloud } from "./cloud";
import { ChatOptions, DEFAULT_CONTEXT_TOKENS, DEFAULT_SETTINGS, Endpoint, ModelSettings, ROLES, Role, RoleChoice, chatOptionsFor, parseSettings, suggestModel } from "./settings";

/** What we know about an endpoint right now. */
export type EndpointStatus =
  | { state: "checking" }
  | { state: "online"; info: ServerInfo; /** Chat and code models, loaded ones first. */ models: string[] }
  | { state: "offline"; error: string };

/** A model being loaded or unloaded, with when it started (for the elapsed time). */
export interface ModelJob {
  action: "loading" | "unloading" | "fitting";
  startedAt: number;
  error?: string;
}

/** What a role needs to make a call. */
export interface RoleCall {
  endpoint: Endpoint;
  model: string;
  choice: RoleChoice;
  options: ChatOptions;
  /** The model's context window (question and answer together), in tokens. See DEFAULT_CONTEXT_TOKENS. */
  contextTokens: number;
}

/** What the hook returns. */
export interface ModelSettingsHandle {
  settings: ModelSettings;
  /** Status by endpoint id. */
  statuses: Record<string, EndpointStatus>;
  /** Load or unload jobs, by "endpointId|model". */
  jobs: Record<string, ModelJob>;
  /** Replaces the settings and saves them. */
  update: (next: ModelSettings) => void;
  /** Changes some of one role's choices and saves. */
  updateRole: (role: Role, changes: Partial<RoleChoice>) => void;
  /** Checks one endpoint again (for example after its address changed). */
  recheck: (endpoint: Endpoint) => void;
  /** Loads (with its saved context length) or unloads a model, then re-checks the endpoint. */
  setLoaded: (endpoint: Endpoint, model: string, load: boolean) => Promise<void>;
  /** Finds the longest context the model loads with (LM Studio), saves it, and leaves it loaded. */
  findContext: (endpoint: Endpoint, model: string) => Promise<void>;
  /** Everything needed to call a role's model, or null if not set or the endpoint is gone. */
  choiceFor: (role: Role) => RoleCall | null;
  /**
   * Like choiceFor, for work nobody asked for (an idea after a save, a drafted commit message):
   * also null when the model is in the cloud, so nothing leaves this Mac without a click.
   */
  automaticChoiceFor: (role: Role) => RoleCall | null;
  /** Checks and saves the OpenRouter key and adds its free models. Rejects with a readable reason. */
  turnCloudOn: (key: string) => Promise<void>;
  /** Deletes the key and takes OpenRouter, and every role's use of it, out of the settings. */
  turnCloudOff: () => Promise<void>;
  /** True when the role's model is known to be loaded (or the server can't tell). */
  isLoaded: (role: Role) => boolean;
}

/** Key for the jobs map. */
export const jobKey = (endpointId: string, model: string) => `${endpointId}|${model}`;

/** Loads, checks and saves the model settings. Use once, in App.tsx. */
export function useModelSettings(): ModelSettingsHandle {
  const [settings, setSettings] = useState<ModelSettings>(DEFAULT_SETTINGS);
  const [statuses, setStatuses] = useState<Record<string, EndpointStatus>>({});
  const [jobs, setJobs] = useState<Record<string, ModelJob>>({});
  // The latest settings, for async code that finishes after a newer render.
  const latest = useRef(settings);
  latest.current = settings;

  const update = useCallback((next: ModelSettings) => {
    latest.current = next;
    setSettings(next);
    saveSettingsText(JSON.stringify(next, null, 2)).catch((error) => console.error(error));
  }, []);

  const updateRole = useCallback(
    (role: Role, changes: Partial<RoleChoice>) => {
      const current = latest.current;
      update({ ...current, roles: { ...current.roles, [role]: { ...current.roles[role], ...changes } } });
    },
    [update],
  );

  /** Asks an endpoint what it has, records its status, and fills in any role with no model. */
  const recheck = useCallback(
    (endpoint: Endpoint) => {
      setStatuses((s) => ({ ...s, [endpoint.id]: s[endpoint.id]?.state === "online" ? s[endpoint.id] : { state: "checking" } }));
      serverInfo(endpoint)
        .then((info) => {
          const chatModels = info.models.filter((m) => m.kind === "llm");
          // Loaded models first: they are the best suggestions and answer right away.
          const models = [...chatModels.filter((m) => m.loaded), ...chatModels.filter((m) => !m.loaded)].map((m) => m.id);
          setStatuses((s) => ({ ...s, [endpoint.id]: { state: "online", info, models } }));
          // A cloud model is only ever chosen by the person.
          if (isCloud(endpoint)) return;
          const filled = fillEmptyRoles(latest.current, endpoint.id, models);
          if (filled !== latest.current) update(filled);
        })
        .catch((error) => setStatuses((s) => ({ ...s, [endpoint.id]: { state: "offline", error: String(error) } })));
    },
    [update],
  );

  const setLoaded = useCallback(
    async (endpoint: Endpoint, model: string, load: boolean) => {
      const status = statuses[endpoint.id];
      if (status?.state !== "online") return;
      const key = jobKey(endpoint.id, model);
      setJobs((j) => ({ ...j, [key]: { action: load ? "loading" : "unloading", startedAt: Date.now() } }));
      try {
        if (load) await loadModel(endpoint, status.info.kind, model, latest.current.contextLengths[key]);
        else await unloadModel(endpoint, status.info.kind, model);
        setJobs(({ [key]: _finished, ...rest }) => rest);
      } catch (error) {
        setJobs((j) => ({ ...j, [key]: { ...j[key], error: String(error) } }));
      }
      recheck(endpoint);
    },
    [statuses, recheck],
  );

  const findContext = useCallback(
    async (endpoint: Endpoint, model: string) => {
      const key = jobKey(endpoint.id, model);
      setJobs((j) => ({ ...j, [key]: { action: "fitting", startedAt: Date.now() } }));
      try {
        const fit = await fitContext(endpoint, model);
        update({ ...latest.current, contextLengths: { ...latest.current.contextLengths, [key]: fit.tokens } });
        setJobs(({ [key]: _finished, ...rest }) => rest);
      } catch (error) {
        setJobs((j) => ({ ...j, [key]: { ...j[key], error: String(error) } }));
      }
      recheck(endpoint);
    },
    [update, recheck],
  );

  const turnCloudOn = useCallback(
    async (key: string) => {
      await saveCloudKey(key);
      update(withCloud(latest.current));
      latest.current.endpoints.filter(isCloud).forEach(recheck);
    },
    [update, recheck],
  );

  const turnCloudOff = useCallback(async () => {
    // Settings first: even if the Keychain refuses, nothing in the app uses OpenRouter any more.
    update(withoutCloud(latest.current));
    latest.current.endpoints.forEach(recheck); // Suggests a local model for roles left without one.
    await deleteCloudKey();
  }, [update, recheck]);

  // On start: load the saved settings, then check every endpoint.
  useEffect(() => {
    loadSettingsText()
      .then((text) => parseSettings(text))
      .catch(() => DEFAULT_SETTINGS)
      .then((loaded) => {
        latest.current = loaded;
        setSettings(loaded);
        loaded.endpoints.forEach(recheck);
      });
  }, [recheck]);

  // When the window comes back into focus, check offline endpoints again: the person may have
  // started the server, or allowed Local Network access in System Settings, in the meantime.
  useEffect(() => {
    const onFocus = () => {
      for (const endpoint of latest.current.endpoints) {
        if (statuses[endpoint.id]?.state === "offline") recheck(endpoint);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [statuses, recheck]);

  const choiceFor = useCallback(
    (role: Role): RoleCall | null => {
      const choice = settings.roles[role];
      const endpoint = settings.endpoints.find((e) => e.id === choice.endpointId);
      return endpoint && choice.model && mayUse(role, endpoint) ? { endpoint, model: choice.model, choice, options: chatOptionsFor(choice), contextTokens: contextTokensOf(statuses[endpoint.id], choice.model) } : null;
    },
    [settings, statuses],
  );

  const automaticChoiceFor = useCallback(
    (role: Role) => {
      const call = choiceFor(role);
      return call && !isCloud(call.endpoint) ? call : null;
    },
    [choiceFor],
  );

  const isLoaded = useCallback(
    (role: Role) => {
      const call = choiceFor(role);
      const status = call && statuses[call.endpoint.id];
      if (!call || status?.state !== "online") return false;
      if (status.info.kind === "openai") return true; // Such servers can't tell us; assume ready.
      return status.info.models.some((m) => m.id === call.model && m.loaded);
    },
    [choiceFor, statuses],
  );

  return { settings, statuses, jobs, update, updateRole, recheck, setLoaded, findContext, choiceFor, automaticChoiceFor, turnCloudOn, turnCloudOff, isLoaded };
}

/** The context window of `model` as its server reported it, or the safe default. */
function contextTokensOf(status: EndpointStatus | undefined, model: string): number {
  if (status?.state !== "online") return DEFAULT_CONTEXT_TOKENS;
  return status.info.models.find((m) => m.id === model)?.loadedContext ?? DEFAULT_CONTEXT_TOKENS;
}

/** Returns settings where every role without a model gets a suggestion from this endpoint. */
function fillEmptyRoles(settings: ModelSettings, endpointId: string, models: string[]): ModelSettings {
  let changed = false;
  const roles = { ...settings.roles };
  for (const role of ROLES) {
    if (roles[role].model) continue;
    const model = suggestModel(role, models);
    if (model) {
      roles[role] = { ...roles[role], endpointId, model };
      changed = true;
    }
  }
  return changed ? { ...settings, roles } : settings;
}
