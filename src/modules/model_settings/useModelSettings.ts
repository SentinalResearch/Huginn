/**
 * `model_settings` module: a React hook that holds the settings and each endpoint's status.
 *
 * On start it loads the saved settings, then checks every endpoint (lists its models). If a
 * role has no model yet, it suggests one from the first endpoint that answers, so ghost text
 * works without visiting the Models screen. Every change is saved right away.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { listModels, loadSettingsText, saveSettingsText } from "./api";
import { DEFAULT_SETTINGS, Endpoint, ModelSettings, ROLES, Role, parseSettings, suggestModel } from "./settings";

/** What we know about an endpoint right now. */
export type EndpointStatus =
  | { state: "checking" }
  | { state: "online"; models: string[] }
  | { state: "offline"; error: string };

/** What the hook returns. */
export interface ModelSettingsHandle {
  settings: ModelSettings;
  /** Status by endpoint id. */
  statuses: Record<string, EndpointStatus>;
  /** Replaces the settings and saves them. */
  update: (next: ModelSettings) => void;
  /** Checks one endpoint again (for example after its address changed). */
  recheck: (endpoint: Endpoint) => void;
  /** The endpoint and model chosen for a role, or null if not set or the endpoint is gone. */
  choiceFor: (role: Role) => { endpoint: Endpoint; model: string } | null;
}

/** Loads, checks and saves the model settings. Use once, in App.tsx. */
export function useModelSettings(): ModelSettingsHandle {
  const [settings, setSettings] = useState<ModelSettings>(DEFAULT_SETTINGS);
  const [statuses, setStatuses] = useState<Record<string, EndpointStatus>>({});
  // The latest settings, for async code that finishes after a newer render.
  const latest = useRef(settings);
  latest.current = settings;

  const update = useCallback((next: ModelSettings) => {
    setSettings(next);
    saveSettingsText(JSON.stringify(next, null, 2)).catch((error) => console.error(error));
  }, []);

  /** Lists an endpoint's models, records its status, and fills in any role that has no model. */
  const recheck = useCallback(
    (endpoint: Endpoint) => {
      setStatuses((s) => ({ ...s, [endpoint.id]: { state: "checking" } }));
      listModels(endpoint)
        .then((models) => {
          setStatuses((s) => ({ ...s, [endpoint.id]: { state: "online", models } }));
          const filled = fillEmptyRoles(latest.current, endpoint.id, models);
          if (filled !== latest.current) update(filled);
        })
        .catch((error) => setStatuses((s) => ({ ...s, [endpoint.id]: { state: "offline", error: String(error) } })));
    },
    [update],
  );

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

  const choiceFor = useCallback(
    (role: Role) => {
      const choice = settings.roles[role];
      const endpoint = settings.endpoints.find((e) => e.id === choice.endpointId);
      return endpoint && choice.model ? { endpoint, model: choice.model } : null;
    },
    [settings],
  );

  return { settings, statuses, update, recheck, choiceFor };
}

/** Returns settings where every role without a model gets a suggestion from this endpoint. */
function fillEmptyRoles(settings: ModelSettings, endpointId: string, models: string[]): ModelSettings {
  let changed = false;
  const roles = { ...settings.roles };
  for (const role of ROLES) {
    if (roles[role].model) continue;
    const model = suggestModel(role, models);
    if (model) {
      roles[role] = { endpointId, model };
      changed = true;
    }
  }
  return changed ? { ...settings, roles } : settings;
}
