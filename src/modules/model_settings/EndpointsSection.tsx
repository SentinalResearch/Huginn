/**
 * `model_settings` module: the "Model servers" part of the Models settings view.
 *
 * Lists each local endpoint (OpenRouter is in CloudSection.tsx) (a model server such as Ollama or LM Studio) with its status, and lets the
 * person add (with common local servers filled in on a click), edit, re-check or remove one. An online endpoint can show its models, each with
 * Load / Unload and a progress line while it works. All changes go through the settings handle
 * (useModelSettings.ts), which saves them and talks to the servers.
 */
import { useState } from "react";
import type { ServerModel } from "./api";
import { isCloud, isCloudAddress } from "./cloud";
import { Endpoint, ROLES, SERVER_PRESETS, formatSize, formatTokens, newEndpointId, offlineHint, presetsToOffer } from "./settings";
import { EndpointStatus, ModelSettingsHandle, jobKey } from "./useModelSettings";
import { ROLE_INFO, SetProgress, useClock } from "./viewParts";

/** The fields of an endpoint the person can type. */
type EndpointDraft = { name: string; baseUrl: string; apiKey: string };

/** An empty draft, for the "add a server" row. */
const EMPTY_DRAFT: EndpointDraft = { name: "", baseUrl: "", apiKey: "" };

/** One-line status for an endpoint. */
function statusText(endpoint: Endpoint, status: EndpointStatus | undefined): string {
  if (!status || status.state === "checking") return `${endpoint.baseUrl} · checking…`;
  if (status.state === "offline") return `${endpoint.baseUrl} · ${status.error}`;
  const loaded = status.info.models.filter((m) => m.loaded).length;
  const kind = { lmstudio: "LM Studio", ollama: "Ollama", openai: "OpenAI-compatible" }[status.info.kind];
  return `${endpoint.baseUrl} · ${kind} · ${status.info.models.length} models, ${loaded} loaded`;
}

/** The status dot: green when online ("ready"), breathing blue while checking, grey offline. */
function dotClass(status: EndpointStatus | undefined): string {
  if (!status || status.state === "checking") return "set-dot checking";
  return status.state === "online" ? "set-dot on" : "set-dot";
}

/** Props for EndpointsSection. */
export interface EndpointsSectionProps {
  handle: ModelSettingsHandle;
}

/** The servers, their models, and the add row. */
export function EndpointsSection({ handle }: EndpointsSectionProps) {
  const { settings, statuses, update, recheck } = handle;
  const [draft, setDraft] = useState<EndpointDraft>(EMPTY_DRAFT);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // The endpoint being edited, and its fields while editing.
  const [editing, setEditing] = useState<{ id: string; fields: EndpointDraft } | null>(null);

  // Shown while the add row holds a server that always needs a key.
  const keyHint = SERVER_PRESETS.find((preset) => preset.baseUrl === draft.baseUrl)?.keyHint;

  /** Saves the edited fields and checks the endpoint again at its (maybe new) address. */
  function saveEdit() {
    if (!editing || !editing.fields.baseUrl.trim() || isCloudAddress(editing.fields.baseUrl)) return;
    const endpoints = settings.endpoints.map((e) =>
      e.id === editing.id ? { ...e, name: editing.fields.name.trim() || e.name, baseUrl: editing.fields.baseUrl.trim(), apiKey: editing.fields.apiKey } : e,
    );
    update({ ...settings, endpoints });
    const changed = endpoints.find((e) => e.id === editing.id);
    if (changed) recheck(changed);
    setEditing(null);
  }

  /** Adds the draft as a new endpoint and checks it. An address is required; the name defaults to it. */
  function addEndpoint() {
    if (!draft.baseUrl.trim() || isCloudAddress(draft.baseUrl)) return;
    const name = draft.name.trim() || draft.baseUrl.trim();
    const endpoint: Endpoint = { id: newEndpointId(name, settings.endpoints), name, baseUrl: draft.baseUrl.trim(), apiKey: draft.apiKey };
    update({ ...settings, endpoints: [...settings.endpoints, endpoint] });
    recheck(endpoint);
    setDraft(EMPTY_DRAFT);
  }

  return (
    <section className="sets rise" style={{ "--i": 5 } as React.CSSProperties}>
      <p className="over">Model servers</p>
      {settings.endpoints.filter((e) => !isCloud(e)).map((endpoint) => {
        const status = statuses[endpoint.id];
        if (editing?.id === endpoint.id) {
          const set = (changes: Partial<EndpointDraft>) => setEditing({ ...editing, fields: { ...editing.fields, ...changes } });
          return (
            <FieldsRow key={endpoint.id} dot={dotClass(status)} fields={editing.fields} onChange={set}>
              <button className="btn pri set-sm" onClick={saveEdit}>Save</button>
              <button className="btn ghost set-sm" onClick={() => setEditing(null)}>Cancel</button>
            </FieldsRow>
          );
        }
        const isOpen = open[endpoint.id] ?? status?.state === "online";
        return (
          <div key={endpoint.id}>
            <div className="setrow">
              <span className={dotClass(status)} />
              <div className="grow">
                <b>{endpoint.name}</b>
                <small className="set-mono">{statusText(endpoint, status)}</small>
                {status?.state === "offline" && <small className="set-hint">{offlineHint(endpoint.baseUrl)}</small>}
              </div>
              {status?.state === "online" && (
                <button className="btn ghost set-sm" aria-expanded={isOpen} onClick={() => setOpen({ ...open, [endpoint.id]: !isOpen })}>
                  {isOpen ? "Hide models" : "Models"}
                </button>
              )}
              <button className="btn ghost set-sm" onClick={() => setEditing({ id: endpoint.id, fields: { name: endpoint.name, baseUrl: endpoint.baseUrl, apiKey: endpoint.apiKey } })}>Edit</button>
              <button className="btn ghost set-sm" onClick={() => recheck(endpoint)}>Check</button>
              <button className="btn ghost set-sm" onClick={() => update({ ...settings, endpoints: settings.endpoints.filter((e) => e.id !== endpoint.id) })}>Remove</button>
            </div>
            {status?.state === "online" && isOpen && <ServerModels handle={handle} endpoint={endpoint} status={status} />}
          </div>
        );
      })}
      <FieldsRow dot="set-dot" fields={draft} onChange={(changes) => setDraft({ ...draft, ...changes })} placeholders>
        <button className="btn set-sm" onClick={addEndpoint}>Add</button>
      </FieldsRow>
      {/* A key typed here is saved in a plain file, so OpenRouter has its own part of the page. */}
      {isCloudAddress(editing?.fields.baseUrl ?? draft.baseUrl) && <p className="set-hint set-keyhint">OpenRouter has its own place below, under Cloud models. It keeps your key in the macOS Keychain.</p>}
      {keyHint && !draft.apiKey && <p className="set-hint set-keyhint">{keyHint}</p>}
      <div className="set-presets">
        <span>Fill in for</span>
        {presetsToOffer(settings.endpoints).map(({ name, baseUrl }) => (
          <button key={name} className="btn ghost set-sm" onClick={() => setDraft({ name: `${name} · this Mac`, baseUrl, apiKey: "" })}>{name}</button>
        ))}
      </div>
    </section>
  );
}

/** A row of three fields (name, address, key) with buttons after them. */
function FieldsRow({ dot, fields, onChange, placeholders = false, children }: { dot: string; fields: EndpointDraft; onChange: (changes: Partial<EndpointDraft>) => void; placeholders?: boolean; children: React.ReactNode }) {
  return (
    <div className="setrow set-fields">
      <span className={dot} />
      <input className="set-in" aria-label="Name" placeholder={placeholders ? "Name, e.g. LM Studio · PC" : "Name"} value={fields.name} onChange={(e) => onChange({ name: e.target.value })} />
      <input className="set-in set-mono" aria-label="Address" placeholder="http://192.168.50.1:1234/v1" value={fields.baseUrl} onChange={(e) => onChange({ baseUrl: e.target.value })} />
      <input className="set-in" aria-label="API key" placeholder="API key (optional)" value={fields.apiKey} onChange={(e) => onChange({ apiKey: e.target.value })} />
      {children}
    </div>
  );
}

/** What each job is called in its progress line. */
const JOB_LABEL = { loading: "Loading into memory", unloading: "Unloading", fitting: "Finding the longest context that fits (a few loads)" };

/**
 * The context part of a model row: what it is loaded with, or what it will load with, out of
 * what it was trained for. "" when the server says nothing about context.
 */
function contextLine(model: ServerModel, chosen: number | undefined): string {
  // Ollama and vLLM only say what a model runs with, not the longest it could take.
  if (model.maxContext === null) return model.loadedContext === null ? "" : `context ${formatTokens(model.loadedContext)}`;
  const of = ` of ${formatTokens(model.maxContext)}`;
  if (model.loaded && model.loadedContext !== null) return `context ${formatTokens(model.loadedContext)}${of}`;
  return chosen ? `loads with ${formatTokens(chosen)} context${of}` : `loads with the server's default context${of}`;
}

/** A server's models with Load / Unload, and a progress line while one loads. */
function ServerModels({ handle, endpoint, status }: { handle: ModelSettingsHandle; endpoint: Endpoint; status: Extract<EndpointStatus, { state: "online" }> }) {
  const canManage = status.info.kind !== "openai";
  const anyBusy = Object.keys(handle.jobs).some((k) => k.startsWith(endpoint.id + "|") && !handle.jobs[k].error);
  const now = useClock(anyBusy);
  // Which roles use each model, so the person sees why a model matters.
  const usedBy = (model: string) =>
    ROLES.filter((r) => handle.settings.roles[r].endpointId === endpoint.id && handle.settings.roles[r].model === model).map((r) => ROLE_INFO[r].title);

  return (
    <ul className="set-models">
      {status.info.models.map((m) => {
        const job = handle.jobs[jobKey(endpoint.id, m.id)];
        const working = Boolean(job && !job.error);
        const roles = usedBy(m.id);
        const chosen = handle.settings.contextLengths[jobKey(endpoint.id, m.id)];
        const context = m.kind === "embedding" ? "" : contextLine(m, chosen);
        const details = [formatSize(m.sizeBytes), m.kind === "embedding" ? "search model, can't chat" : "", context, roles.length ? `used by ${roles.join(", ")}` : ""];
        // Only LM Studio takes a context length at load time and says when it does not fit.
        const canFit = status.info.kind === "lmstudio" && m.kind !== "embedding" && m.maxContext !== null;
        return (
          <li key={m.id}>
            <div className="grow">
              <span className="set-model">{m.id}</span>
              <small>{details.filter(Boolean).join(" · ")}</small>
              {working && job && <SetProgress value={null} label={`${JOB_LABEL[job.action]}… ${Math.round((now - job.startedAt) / 1000)} s`} />}
              {job?.error && <small className="errc">{job.error}</small>}
            </div>
            <em className={m.loaded ? "okc" : undefined}>{m.loaded ? "loaded" : "not loaded"}</em>
            {canFit && (
              <button className="btn ghost set-sm" disabled={working} title="Loads the model a few times to find the longest context that fits next to what is loaded now" onClick={() => void handle.findContext(endpoint, m.id)}>
                Find what fits
              </button>
            )}
            {canManage && (
              <button className="btn set-sm" disabled={working} onClick={() => handle.setLoaded(endpoint, m.id, !m.loaded)}>
                {m.loaded ? "Unload" : "Load"}
              </button>
            )}
          </li>
        );
      })}
      {!canManage && <li className="set-hint">This server can't load or unload models from the editor. Use its own app for that.</li>}
    </ul>
  );
}
