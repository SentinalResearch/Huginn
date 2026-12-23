/**
 * `setup_check` module: a React hook that looks for Ollama and LM Studio on this Mac.
 *
 * It asks each default address directly (`serverInfo`, the same call the Models settings use),
 * so a server is found even if the settings point elsewhere. A server that answers but is not in
 * the settings yet is added as an endpoint, and the model settings check it like any other.
 * Side effects: two local HTTP requests per look; may add an endpoint to the model settings.
 */
import { useCallback, useEffect, useState } from "react";
import { ModelSettingsHandle, serverInfo } from "../model_settings";
import { LOCAL_SERVERS, LocalServer, endpointFor, withEndpoint } from "./localServers";

/** Which local servers answered the last look; null while looking. */
export type LocalFound = Record<LocalServer["kind"], boolean> | null;

/** Looks for local servers while `active`, and again on `lookAgain()`. */
export function useLocalServers(handle: ModelSettingsHandle, active: boolean): { found: LocalFound; lookAgain: () => void } {
  const [found, setFound] = useState<LocalFound>(null);
  const { update, recheck } = handle;
  // Read through a function so a look started earlier still adds to the newest settings.
  const latestSettings = useLatest(handle.settings);

  const lookAgain = useCallback(() => {
    setFound(null);
    const servers = Object.values(LOCAL_SERVERS);
    Promise.all(servers.map((server) => serverInfo(server.endpoint).then(() => true, () => false))).then((answers) => {
      let settings = latestSettings();
      servers.forEach((server, index) => {
        if (answers[index]) settings = withEndpoint(settings, server);
      });
      if (settings !== latestSettings()) update(settings);
      // Check every local endpoint again, so the rows above change colour too.
      servers.forEach((server) => {
        const endpoint = endpointFor(settings, server);
        if (endpoint) recheck(endpoint);
      });
      setFound(Object.fromEntries(servers.map((server, index) => [server.kind, answers[index]])) as Record<LocalServer["kind"], boolean>);
    });
  }, [update, recheck, latestSettings]);

  useEffect(() => {
    if (active) lookAgain();
    // Look once each time the screen opens, not on every settings change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return { found, lookAgain };
}

/** A stable function that returns the newest `value`. Why: callbacks outlive renders. */
function useLatest<T>(value: T): () => T {
  const [box] = useState(() => ({ value }));
  box.value = value;
  return useCallback(() => box.value, [box]);
}
