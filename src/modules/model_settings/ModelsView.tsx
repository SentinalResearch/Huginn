/**
 * `model_settings` module: the Models screen.
 *
 * Three sections, as in the Calm editor mockup:
 * 1. Endpoints: model servers, each with a live status, plus a form to add one.
 * 2. Roles: pick a model for Completions, Mentor and Planner, and test each one's speed.
 * 3. Try a model: send your own prompt to a role and read the answer.
 */
import { useState } from "react";
import { ChatMessage, ModelReply, chat, completeCode } from "./api";
import { Endpoint, ROLES, Role, newEndpointId } from "./settings";
import type { EndpointStatus, ModelSettingsHandle } from "./useModelSettings";

/** Text shown for each role. */
const ROLE_INFO: Record<Role, { title: string; about: string }> = {
  completions: { title: "Completions", about: "Ghost text as you type. Needs to be fast." },
  mentor: { title: "Mentor", about: "Reviews, hints, better-way suggestions." },
  planner: { title: "Planner", about: "Kickoff and project manager." },
};

/** The small piece of code the Completions test asks the model to finish. */
const CODE_TEST = { prefix: "def add(a, b):\n    ", suffix: "\n\n\nprint(add(2, 3))\n" };

/** The question the Mentor and Planner tests ask. Short, so the test is quick. */
const CHAT_TEST: ChatMessage[] = [{ role: "user", content: "In one sentence, what is a Python dictionary?" }];

/** Token limits. Chat gets room for thinking models, which think before they answer. */
const CODE_TOKENS = 48;
const CHAT_TOKENS = 1500;

/** Runs a short test of a role's model: code completion or a chat answer. */
function runRoleTest(role: Role, endpoint: Endpoint, model: string): Promise<ModelReply> {
  return role === "completions"
    ? completeCode(endpoint, model, CODE_TEST.prefix, CODE_TEST.suffix, CODE_TOKENS)
    : chat(endpoint, model, CHAT_TEST, CHAT_TOKENS);
}

/** Result of a test, shown beside the role. */
type TestResult = { state: "running" } | { state: "done"; reply: ModelReply } | { state: "failed"; error: string };

export function ModelsView({ handle, onDone }: { handle: ModelSettingsHandle; onDone: () => void }) {
  return (
    <div className="page">
      <h2 className="st">Models</h2>
      <p className="muted st" style={{ "--i": 1 } as React.CSSProperties}>
        Pick a model for each role from any connected endpoint. Everything stays on your machines.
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

/** One-line status text for an endpoint. */
function statusText(endpoint: Endpoint, status: EndpointStatus | undefined): string {
  if (!status || status.state === "checking") return `${endpoint.baseUrl} · checking…`;
  if (status.state === "online") return `${endpoint.baseUrl} · ${status.models.length} models`;
  return `${endpoint.baseUrl} · ${status.error}`;
}

/** The status dot's style: green online, clay "breathing" while checking, grey offline. */
function dotClass(status: EndpointStatus | undefined): string {
  if (!status || status.state === "checking") return "dot think";
  return status.state === "online" ? "dot" : "dot idle";
}

/** Lists endpoints, and lets the person add, remove or re-check them. */
function EndpointsSection({ handle }: { handle: ModelSettingsHandle }) {
  const { settings, statuses, update, recheck } = handle;
  const [draft, setDraft] = useState({ name: "", baseUrl: "", apiKey: "" });

  function addEndpoint() {
    if (!draft.baseUrl.trim()) return;
    const name = draft.name.trim() || draft.baseUrl.trim();
    const endpoint: Endpoint = { id: newEndpointId(name, settings.endpoints), name, baseUrl: draft.baseUrl.trim(), apiKey: draft.apiKey };
    update({ ...settings, endpoints: [...settings.endpoints, endpoint] });
    recheck(endpoint);
    setDraft({ name: "", baseUrl: "", apiKey: "" });
  }

  function removeEndpoint(id: string) {
    update({ ...settings, endpoints: settings.endpoints.filter((e) => e.id !== id) });
  }

  return (
    <section className="st" style={{ "--i": 2 } as React.CSSProperties}>
      <p className="lab">Endpoints</p>
      <div className="list-box">
        {settings.endpoints.map((endpoint) => (
          <div className="list-row" key={endpoint.id}>
            <span className={dotClass(statuses[endpoint.id])} />
            <div className="grow">
              <b>{endpoint.name}</b>
              <small>{statusText(endpoint, statuses[endpoint.id])}</small>
            </div>
            <button className="btn sm" onClick={() => recheck(endpoint)}>Check</button>
            <button className="btn sm" onClick={() => removeEndpoint(endpoint.id)}>Remove</button>
          </div>
        ))}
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

/** Every model from every online endpoint, as "endpointId|model" values for a select. */
function modelOptions(handle: ModelSettingsHandle): { value: string; label: string }[] {
  return handle.settings.endpoints.flatMap((endpoint) => {
    const status = handle.statuses[endpoint.id];
    const models = status?.state === "online" ? status.models : [];
    return models.map((model) => ({ value: `${endpoint.id}|${model}`, label: `${model} · ${endpoint.name}` }));
  });
}

/** One row per role: model picker, Test button, and the last test's result. */
function RolesSection({ handle }: { handle: ModelSettingsHandle }) {
  const { settings, update, choiceFor } = handle;
  const [tests, setTests] = useState<Partial<Record<Role, TestResult>>>({});
  const options = modelOptions(handle);

  function choose(role: Role, value: string) {
    // The separator "|" never appears in endpoint ids, which newEndpointId keeps to [a-z0-9-].
    const [endpointId, ...rest] = value.split("|");
    update({ ...settings, roles: { ...settings.roles, [role]: { endpointId, model: rest.join("|") } } });
  }

  function test(role: Role) {
    const choice = choiceFor(role);
    if (!choice) return;
    setTests((t) => ({ ...t, [role]: { state: "running" } }));
    runRoleTest(role, choice.endpoint, choice.model)
      .then((reply) => setTests((t) => ({ ...t, [role]: { state: "done", reply } })))
      .catch((error) => setTests((t) => ({ ...t, [role]: { state: "failed", error: String(error) } })));
  }

  return (
    <section className="st" style={{ "--i": 3 } as React.CSSProperties}>
      <p className="lab">Roles</p>
      <div className="list-box">
        {ROLES.map((role) => {
          const current = settings.roles[role];
          const value = current.model ? `${current.endpointId}|${current.model}` : "";
          const result = tests[role];
          return (
            <div className="list-row role-row" key={role}>
              <div className="grow">
                <b>{ROLE_INFO[role].title}</b>
                <small>{ROLE_INFO[role].about}</small>
              </div>
              <select value={value} onChange={(e) => choose(role, e.target.value)}>
                {!value && <option value="">Choose a model…</option>}
                {value && !options.some((o) => o.value === value) && <option value={value}>{current.model} · offline</option>}
                {options.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <button className="btn sm" disabled={!value || result?.state === "running"} onClick={() => test(role)}>
                Test
              </button>
              <TestResultView result={result} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Shows how fast the model was and the start of what it said. */
function TestResultView({ result }: { result: TestResult | undefined }) {
  if (!result) return <span className="lat" />;
  if (result.state === "running") return <span className="lat">testing…</span>;
  if (result.state === "failed") return <span className="lat bad" title={result.error}>failed</span>;
  const seconds = result.reply.millis / 1000;
  const answer = result.reply.text.trim() || "(only thinking, no answer)";
  return (
    <>
      <span className="lat ok">{seconds < 1 ? `${result.reply.millis} ms` : `${seconds.toFixed(1)} s`}</span>
      <code className="test-answer">{answer.slice(0, 160)}</code>
    </>
  );
}

/** Free-form test: send any prompt to a role's model and read the answer. */
function TrySection({ handle }: { handle: ModelSettingsHandle }) {
  const [role, setRole] = useState<Role>("planner");
  const [prompt, setPrompt] = useState("Plan a small Python command line habit tracker: 3 to 5 goals, each with a clear finish line.");
  const [result, setResult] = useState<TestResult | null>(null);
  const choice = handle.choiceFor(role);

  function send() {
    if (!choice || !prompt.trim()) return;
    setResult({ state: "running" });
    const run =
      role === "completions"
        ? completeCode(choice.endpoint, choice.model, prompt, "", 200)
        : chat(choice.endpoint, choice.model, [{ role: "user", content: prompt }], 3000);
    run
      .then((reply) => setResult({ state: "done", reply }))
      .catch((error) => setResult({ state: "failed", error: String(error) }));
  }

  return (
    <section className="st" style={{ "--i": 4 } as React.CSSProperties}>
      <p className="lab">Try a model</p>
      <div className="try-box">
        <div className="row">
          <div className="seg">
            {ROLES.map((r) => (
              <button key={r} className={r === role ? "on" : ""} onClick={() => setRole(r)}>
                {ROLE_INFO[r].title}
              </button>
            ))}
          </div>
          <span className="muted small">{choice ? choice.model : "No model chosen for this role"}</span>
        </div>
        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={role === "completions" ? "Start some code; the model continues it…" : "Ask something…"}
        />
        <div className="row end">
          <button className="btn pri" disabled={!choice || result?.state === "running"} onClick={send}>
            {result?.state === "running" ? "Waiting for the model…" : "Send"}
          </button>
        </div>
        {result?.state === "failed" && <p className="bad">{result.error}</p>}
        {result?.state === "done" && (
          <div className="answer">
            <small className="muted">{(result.reply.millis / 1000).toFixed(1)} s</small>
            <pre>{result.reply.text.trim() || "(The model only produced thinking. Try a higher token limit or another model.)"}</pre>
            {result.reply.reasoning && (
              <details>
                <summary className="muted small">How the model thought about it</summary>
                <pre className="muted">{result.reply.reasoning}</pre>
              </details>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
