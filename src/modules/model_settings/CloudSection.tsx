/**
 * `model_settings` module: the "Cloud models" part of the Models settings view.
 *
 * Off by default. Turning it on takes the person's own OpenRouter key, which Rust checks and
 * keeps in the macOS Keychain (src-tauri/src/cloud.rs). Turning it on adds OpenRouter's free
 * models to the Mentor and Planner pickers; it switches no role by itself. Turning it off deletes
 * the key and takes OpenRouter out of the settings.
 */
import { useState } from "react";
import { OPENROUTER_KEYS_PAGE, isCloud } from "./cloud";
import type { ModelSettingsHandle } from "./useModelSettings";

/** Props for CloudSection. */
export interface CloudSectionProps {
  handle: ModelSettingsHandle;
}

/** The switch for cloud models, with what it means for the person's code. */
export function CloudSection({ handle }: CloudSectionProps) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endpoint = handle.settings.endpoints.find(isCloud);
  const status = endpoint && handle.statuses[endpoint.id];

  /** Runs a change that can fail, showing what went wrong. */
  async function run(change: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await change();
      setKey("");
    } catch (reason) {
      setError(String(reason));
    }
    setBusy(false);
  }

  return (
    <section className="sets rise" style={{ "--i": 6 } as React.CSSProperties}>
      <p className="over">Cloud models</p>
      <div className="setrow">
        <span className={status?.state === "online" ? "set-dot on" : "set-dot"} />
        <div className="grow">
          <b>OpenRouter · {endpoint ? "on" : "off"}</b>
          <small>{endpoint ? onText(status) : "Free models on the internet, for when this Mac can't run a good one. Everything stays local while this is off."}</small>
          {status?.state === "offline" && <small className="set-hint">{status.error}</small>}
        </div>
        {status?.state === "offline" && endpoint && <button className="btn ghost set-sm" onClick={() => handle.recheck(endpoint)}>Check</button>}
        {endpoint && <button className="btn set-sm" disabled={busy} onClick={() => void run(handle.turnCloudOff)}>Turn off</button>}
      </div>
      {!endpoint && (
        <div className="setrow set-fields">
          <span className="set-dot-room" />
          <input className="set-in" type="password" autoComplete="off" aria-label="OpenRouter key" placeholder={`Your OpenRouter key, from ${OPENROUTER_KEYS_PAGE}`} value={key} onChange={(e) => setKey(e.target.value)} />
          <button className="btn set-sm" disabled={busy || !key.trim()} onClick={() => void run(() => handle.turnCloudOn(key))}>{busy ? "Checking…" : "Turn on"}</button>
        </div>
      )}
      {error && <p className="set-hint set-keyhint">{error}</p>}
      <ul className="set-cloud">
        <li>What you ask the Mentor or Planner is sent to OpenRouter, with the code or plan it is about.</li>
        <li>Only free models are used, and only providers that say they don't train on your code.</li>
        <li>Nothing is sent by itself: no ideas on save, no drafts. Ghost text always stays local.</li>
        <li>Without credits, OpenRouter allows about 50 free questions a day. A planning message uses two or more.</li>
      </ul>
    </section>
  );
}

/** What the row says while cloud models are on. */
function onText(status: ModelSettingsHandle["statuses"][string] | undefined): string {
  if (status?.state === "online") return `${status.models.length} free models. Choose one for the Mentor or Planner under Roles. Your key is in the macOS Keychain.`;
  return status?.state === "offline" ? "Can't get the list of free models." : "Getting the list of free models…";
}
