/**
 * `model_settings` module: the Models screen.
 *
 * 1. Endpoints: each model server, its models, and Load / Unload buttons with progress.
 * 2. Roles: a model for Completions, Mentor and Planner, each with its own options:
 *    thinking level, longest answer, and temperature. Test checks a role's speed.
 * 3. Try a model: send your own prompt to a role and watch the answer stream in.
 */
import { useEffect, useState } from "react";
import { ProgressBar } from "../ui_kit";
import { ChatMessage, ModelReply, completeCode, chat } from "./api";
import { Endpoint, ROLES, Role, THINKING_LEVELS, Thinking, formatSize, newEndpointId, offlineHint } from "./settings";
import { describeProgress, isActive, progressOf } from "./streamProgress";
import { useStreamedAnswer } from "./useStreamedAnswer";
import { EndpointStatus, ModelSettingsHandle, RoleCall, jobKey } from "./useModelSettings";

/** Text shown for each role. */
const ROLE_INFO: Record<Role, { title: string; about: string }> = {
  completions: { title: "Completions", about: "Ghost text as you type. Needs to be fast; a small coder model." },
  mentor: { title: "Mentor", about: "Chat, reviews and hints. Thinking off keeps it quick." },
  planner: { title: "Planner", about: "Plans and project decisions. Thinking makes it slower but more careful." },
};

/** Labels for the thinking levels. */
const THINKING_LABEL: Record<Thinking, string> = { off: "Off", low: "Low", medium: "Medium", high: "High", auto: "Auto" };

/** Choices for "Max length". Tokens are about ¾ of a word. */
const LENGTH_CHOICES = [64, 256, 800, 1500, 3000, 6000, 12000];

/** The code the Completions test asks the model to finish, and the question the others get. */
const CODE_TEST = { prefix: "def add(a, b):\n    ", suffix: "\n\n\nprint(add(2, 3))\n" };
const CHAT_TEST: ChatMessage[] = [{ role: "user", content: "In one sentence, what is a Python dictionary?" }];

/** Refreshes `now` every half second while `on`, for elapsed-time labels. */
function useClock(on: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}

export function ModelsView({ handle, onDone }: { handle: ModelSettingsHandle; onDone: () => void }) {
  return (
    <div className="page">
      <h2 className="st rule">Models</h2>
      <p className="muted st" style={{ "--i": 1 } as React.CSSProperties}>
        Load the models you want, pick one for each role, and tune how they answer. Everything stays on your machines.
      </p>
      <EndpointsSection handle={handle} />
      <RolesSection handle={handle} />
      <TrySection handle={handle} />
      <div className="row end">
        <button className="btn pri" onClick={onDone}>Done</button>
      </div>
    </div>
  );
}

/** One-line status for an endpoint. */
function statusText(endpoint: Endpoint, status: EndpointStatus | undefined): string {
  if (!status || status.state === "checking") return `${endpoint.baseUrl} · checking…`;
  if (status.state === "offline") return `${endpoint.baseUrl} · ${status.error}`;
  const loaded = status.info.models.filter((m) => m.loaded).length;
  const kind = { lmstudio: "LM Studio", ollama: "Ollama", openai: "OpenAI-compatible" }[status.info.kind];
  return `${endpoint.baseUrl} · ${kind} · ${status.info.models.length} models, ${loaded} loaded`;
}

/** The status dot: sage online, clay breathing while checking, grey offline. */
function dotClass(status: EndpointStatus | undefined): string {
  if (!status || status.state === "checking") return "dot think";
  return status.state === "online" ? "dot" : "dot idle";
}

/** The fields of an endpoint the person can type. */
type EndpointDraft = { name: string; baseUrl: string; apiKey: string };

/** Lists endpoints with their models, and lets the person add, edit or remove endpoints. */
function EndpointsSection({ handle }: { handle: ModelSettingsHandle }) {
  const { settings, statuses, update, recheck } = handle;
  const [draft, setDraft] = useState<EndpointDraft>({ name: "", baseUrl: "", apiKey: "" });
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // The endpoint being edited, and its fields while editing.
  const [editing, setEditing] = useState<{ id: string; fields: EndpointDraft } | null>(null);

  /** Saves the edited fields and checks the endpoint again at its (maybe new) address. */
  function saveEdit() {
    if (!editing || !editing.fields.baseUrl.trim()) return;
    const endpoints = settings.endpoints.map((e) =>
      e.id === editing.id ? { ...e, name: editing.fields.name.trim() || e.name, baseUrl: editing.fields.baseUrl.trim(), apiKey: editing.fields.apiKey } : e,
    );
    update({ ...settings, endpoints });
    const changed = endpoints.find((e) => e.id === editing.id);
    if (changed) recheck(changed);
    setEditing(null);
  }

  function addEndpoint() {
    if (!draft.baseUrl.trim()) return;
    const name = draft.name.trim() || draft.baseUrl.trim();
    const endpoint: Endpoint = { id: newEndpointId(name, settings.endpoints), name, baseUrl: draft.baseUrl.trim(), apiKey: draft.apiKey };
    update({ ...settings, endpoints: [...settings.endpoints, endpoint] });
    recheck(endpoint);
    setDraft({ name: "", baseUrl: "", apiKey: "" });
  }

  return (
    <section className="st" style={{ "--i": 2 } as React.CSSProperties}>
      <p className="lab">Endpoints</p>
      <div className="list-box">
        {settings.endpoints.map((endpoint) => {
          const status = statuses[endpoint.id];
          const isOpen = open[endpoint.id] ?? status?.state === "online";
          if (editing?.id === endpoint.id) {
            const set = (changes: Partial<EndpointDraft>) => setEditing({ ...editing, fields: { ...editing.fields, ...changes } });
            return (
              <div className="list-row add-row" key={endpoint.id}>
                <span className={dotClass(status)} />
                <input aria-label="Name" value={editing.fields.name} onChange={(e) => set({ name: e.target.value })} />
                <input aria-label="Address" value={editing.fields.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} />
                <input aria-label="API key" placeholder="API key (optional)" value={editing.fields.apiKey} onChange={(e) => set({ apiKey: e.target.value })} />
                <button className="btn sm pri" onClick={saveEdit}>Save</button>
                <button className="btn sm" onClick={() => setEditing(null)}>Cancel</button>
              </div>
            );
          }
          return (
            <div key={endpoint.id}>
              <div className="list-row">
                <span className={dotClass(status)} />
                <div className="grow">
                  <b>{endpoint.name}</b>
                  <small>{statusText(endpoint, status)}</small>
                  {status?.state === "offline" && <small className="hint">{offlineHint(endpoint.baseUrl)}</small>}
                </div>
                {status?.state === "online" && (
                  <button className="btn sm" onClick={() => setOpen({ ...open, [endpoint.id]: !isOpen })}>
                    {isOpen ? "Hide models" : "Models"}
                  </button>
                )}
                <button className="btn sm" onClick={() => setEditing({ id: endpoint.id, fields: { name: endpoint.name, baseUrl: endpoint.baseUrl, apiKey: endpoint.apiKey } })}>
                  Edit
                </button>
                <button className="btn sm" onClick={() => recheck(endpoint)}>Check</button>
                <button className="btn sm" onClick={() => update({ ...settings, endpoints: settings.endpoints.filter((e) => e.id !== endpoint.id) })}>
                  Remove
                </button>
              </div>
              {status?.state === "online" && isOpen && <ServerModels handle={handle} endpoint={endpoint} status={status} />}
            </div>
          );
        })}
        <div className="list-row add-row">
          <span className="dot idle" />
          <input placeholder="Name, e.g. LM Studio · PC" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <input placeholder="http://192.168.50.1:1234/v1" value={draft.baseUrl} onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} />
          <input placeholder="API key (optional)" value={draft.apiKey} onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })} />
          <button className="btn sm" onClick={addEndpoint}>Add</button>
        </div>
      </div>
    </section>
  );
}

/** A server's models with Load / Unload, and a progress bar while one loads. */
function ServerModels({ handle, endpoint, status }: { handle: ModelSettingsHandle; endpoint: Endpoint; status: Extract<EndpointStatus, { state: "online" }> }) {
  const canManage = status.info.kind !== "openai";
  const anyBusy = Object.keys(handle.jobs).some((k) => k.startsWith(endpoint.id + "|") && !handle.jobs[k].error);
  const now = useClock(anyBusy);
  // Which roles use each model, so the person sees why a model matters.
  const usedBy = (model: string) =>
    ROLES.filter((r) => handle.settings.roles[r].endpointId === endpoint.id && handle.settings.roles[r].model === model).map((r) => ROLE_INFO[r].title);

  return (
    <div className="server-models">
      {status.info.models.map((m) => {
        const job = handle.jobs[jobKey(endpoint.id, m.id)];
        const working = job && !job.error;
        const roles = usedBy(m.id);
        return (
          <div className="model-row" key={m.id}>
            <span className={m.loaded ? "chip sage" : "chip"}>{m.loaded ? "Loaded" : "Not loaded"}</span>
            <div className="grow">
              <span className="model-name">{m.id}</span>
              <small>
                {[formatSize(m.sizeBytes), m.kind === "embedding" ? "search model, can't chat" : "", roles.length ? `used by ${roles.join(", ")}` : ""]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              {working && (
                <ProgressBar value={null} label={`${job.action === "loading" ? "Loading into memory" : "Unloading"}… ${Math.round((now - job.startedAt) / 1000)} s`} />
              )}
              {job?.error && <small className="bad">{job.error}</small>}
            </div>
            {canManage && (
              <button className="btn sm" disabled={working} onClick={() => handle.setLoaded(endpoint, m.id, !m.loaded)}>
                {m.loaded ? "Unload" : "Load"}
              </button>
            )}
          </div>
        );
      })}
      {!canManage && <small className="muted">This server can't load or unload models from the editor. Use its own app for that.</small>}
    </div>
  );
}

/** Every chat model from every online endpoint, as "endpointId|model" options. Loaded ones are marked. */
function modelOptions(handle: ModelSettingsHandle): { value: string; label: string }[] {
  return handle.settings.endpoints.flatMap((endpoint) => {
    const status = handle.statuses[endpoint.id];
    if (status?.state !== "online") return [];
    return status.models.map((model) => {
      const loaded = status.info.models.find((m) => m.id === model)?.loaded;
      return { value: `${endpoint.id}|${model}`, label: `${model} · ${endpoint.name}${loaded ? " · loaded" : ""}` };
    });
  });
}

/** Runs a short test of a role's model, using the role's own options. */
function runRoleTest(role: Role, call: RoleCall): Promise<ModelReply> {
  return role === "completions"
    ? completeCode(call.endpoint, call.model, CODE_TEST.prefix, CODE_TEST.suffix, 48)
    : chat(call.endpoint, call.model, CHAT_TEST, call.options);
}

type TestResult = { state: "running" } | { state: "done"; reply: ModelReply } | { state: "failed"; error: string };

/** One block per role: model, options, and a Test button. */
function RolesSection({ handle }: { handle: ModelSettingsHandle }) {
  const { settings, updateRole, choiceFor } = handle;
  const [tests, setTests] = useState<Partial<Record<Role, TestResult>>>({});
  const options = modelOptions(handle);

  function choose(role: Role, value: string) {
    // Endpoint ids never contain "|" (newEndpointId keeps them to [a-z0-9-]).
    const [endpointId, ...rest] = value.split("|");
    updateRole(role, { endpointId, model: rest.join("|") });
  }

  function test(role: Role) {
    const call = choiceFor(role);
    if (!call) return;
    setTests((t) => ({ ...t, [role]: { state: "running" } }));
    runRoleTest(role, call)
      .then((reply) => setTests((t) => ({ ...t, [role]: { state: "done", reply } })))
      .catch((error) => setTests((t) => ({ ...t, [role]: { state: "failed", error: String(error) } })));
  }

  return (
    <section className="st" style={{ "--i": 3 } as React.CSSProperties}>
      <p className="lab">Roles</p>
      <div className="list-box">
        {ROLES.map((role) => {
          const choice = settings.roles[role];
          const value = choice.model ? `${choice.endpointId}|${choice.model}` : "";
          const result = tests[role];
          return (
            <div className="list-row role-row" key={role}>
              <div className="grow">
                <b>{ROLE_INFO[role].title}</b>
                <small>{ROLE_INFO[role].about}</small>
              </div>
              <select value={value} onChange={(e) => choose(role, e.target.value)}>
                {!value && <option value="">Choose a model…</option>}
                {value && !options.some((o) => o.value === value) && <option value={value}>{choice.model} · offline</option>}
                {options.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <button className="btn sm" disabled={!value || result?.state === "running"} onClick={() => test(role)}>Test</button>
              <TestResultView result={result} />

              {role !== "completions" && (
                <div className="role-options">
                  <label>
                    <span>Thinking</span>
                    <div className="seg">
                      {THINKING_LEVELS.map((level) => (
                        <button key={level} className={choice.thinking === level ? "on" : ""} onClick={() => updateRole(role, { thinking: level })}>
                          {THINKING_LABEL[level]}
                        </button>
                      ))}
                    </div>
                  </label>
                  <label>
                    <span>Max length</span>
                    <select value={choice.maxTokens} onChange={(e) => updateRole(role, { maxTokens: Number(e.target.value) })}>
                      {LENGTH_CHOICES.map((n) => (
                        <option key={n} value={n}>{n} tokens</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Temperature {choice.temperature.toFixed(1)}</span>
                    <input type="range" min={0} max={1} step={0.1} value={choice.temperature} onChange={(e) => updateRole(role, { temperature: Number(e.target.value) })} />
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="muted small">
        Thinking makes a model reason before it answers: better for planning, but often several times slower. "Auto" lets the model decide.
      </p>
    </section>
  );
}

/** How fast the model was and the start of what it said. */
function TestResultView({ result }: { result: TestResult | undefined }) {
  if (!result) return <span className="lat" />;
  if (result.state === "running") return <span className="lat">testing…</span>;
  if (result.state === "failed") return <span className="lat bad" title={result.error}>failed</span>;
  const { millis, text, reasoning } = result.reply;
  const time = millis < 1000 ? `${millis} ms` : `${(millis / 1000).toFixed(1)} s`;
  return (
    <>
      <span className="lat ok">{time}</span>
      <code className="test-answer">
        {(text.trim() || "(only thinking, no answer)").slice(0, 160)}
        {reasoning && `\n— thought for ${Math.round(reasoning.length / 4)} tokens first`}
      </code>
    </>
  );
}

/** Free-form test: send any prompt to a role's model and watch it stream. */
function TrySection({ handle }: { handle: ModelSettingsHandle }) {
  const [role, setRole] = useState<Role>("planner");
  const [prompt, setPrompt] = useState("Plan a small Python command line habit tracker: 3 to 5 goals, each with a clear finish line.");
  const [codeResult, setCodeResult] = useState<string>("");
  const answer = useStreamedAnswer();
  const call = handle.choiceFor(role);
  const active = isActive(answer.state);

  function send() {
    if (!call || !prompt.trim()) return;
    if (role === "completions") {
      // Code completion does not stream; show the result when it comes.
      setCodeResult("…");
      completeCode(call.endpoint, call.model, prompt, "", 200)
        .then((r) => setCodeResult(r.text))
        .catch((e) => setCodeResult(String(e)));
      return;
    }
    answer.start(call.endpoint, call.model, [{ role: "user", content: prompt }], call.options);
  }

  const { state } = answer;
  return (
    <section className="st" style={{ "--i": 4 } as React.CSSProperties}>
      <p className="lab">Try a model</p>
      <div className="try-box">
        <div className="row">
          <div className="seg">
            {ROLES.map((r) => (
              <button key={r} className={r === role ? "on" : ""} onClick={() => setRole(r)}>{ROLE_INFO[r].title}</button>
            ))}
          </div>
          <span className="muted small">
            {call ? `${call.model} · thinking ${THINKING_LABEL[call.choice.thinking].toLowerCase()}` : "No model chosen for this role"}
          </span>
        </div>
        <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ask something…" />
        <div className="row end">
          {active && <button className="btn" onClick={answer.stop}>Stop</button>}
          <button className="btn pri" disabled={!call || active} onClick={send}>Send</button>
        </div>
        {role === "completions" && codeResult && <pre className="answer-code">{codeResult}</pre>}
        {role !== "completions" && state.phase !== "idle" && (
          <div className="answer">
            <ProgressBar value={call ? progressOf(state, call.choice.maxTokens) : null} label={describeProgress(state, answer.now)} tone={isActive(state) ? "clay" : "sage"} />
            {state.reasoning && (
              <details open={state.phase === "thinking"}>
                <summary className="muted small">Thinking ({Math.round(state.reasoning.length / 4)} tokens)</summary>
                <pre className="muted">{state.reasoning}</pre>
              </details>
            )}
            {state.text && <pre>{state.text}</pre>}
          </div>
        )}
      </div>
    </section>
  );
}
